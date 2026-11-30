using System.Globalization;
using System.Text;
using System.Text.RegularExpressions;
using NovaPc.Api.Models;

namespace NovaPc.Api.Services;

internal sealed class BuildPreferences
{
    private sealed record Rule(string Slot, string Label, Func<Product, CatalogDetails, bool> Matches);
    private readonly Dictionary<string, Rule> rules = new();
    internal readonly Dictionary<string, bool> SlotSelection = new();
    public IEnumerable<string> Labels => rules.Values.Select(rule => rule.Label);
    public IEnumerable<string> Slots => rules.Values.Select(rule => rule.Slot);
    public bool Matches(string slot, Product product, CatalogDetails details) =>
        rules.Values.Where(rule => rule.Slot == slot).All(rule => rule.Matches(product, details));

    internal static string Fold(string text) => string.Concat(text.ToLowerInvariant().Replace('đ', 'd')
        .Normalize(NormalizationForm.FormD).Where(c => CharUnicodeInfo.GetUnicodeCategory(c) != UnicodeCategory.NonSpacingMark));

    public void Add(CatalogFilter filter)
    {
        var ids = filter.Ids.ToHashSet(StringComparer.OrdinalIgnoreCase);
        rules["catalog:" + filter.Slot + ":" + filter.Label] = new(filter.Slot, filter.Label, (p, _) => ids.Contains(p.Slug));
    }

    private const string Brands = "asus|msi|gigabyte|asrock|corsair|kingston|samsung|crucial|g[.]?skill|cooler master|deepcool|seasonic";

    public void Apply(string input)
    {
        var text = Fold(input);
        const string neg = @"(?:khong(?:\s+(?:muon|dung|chon|lay|can))?|tranh|bo|tru)\s+(?:(?:cpu|gpu|vga|card)\s+)?$";
        foreach (Match m in Regex.Matches(text, @"\b(?:intel(?!\s+arc)|ryzen|amd|nvidia|geforce|radeon|rtx|gtx|cuda|intel arc)\b"))
        {
            var before = text[..m.Index];
            var gpu = m.Value is "nvidia" or "geforce" or "radeon" or "rtx" or "gtx" or "cuda" or "intel arc"
                || (m.Value == "amd" && Regex.IsMatch(before, @"(?:gpu|vga|card(?: do hoa)?)\s*$"));
            var slot = gpu ? "VGA" : "CPU";
            var brand = m.Value switch { "amd" or "ryzen" or "radeon" => "AMD", "intel" or "intel arc" => "Intel", _ => "NVIDIA" };
            var exclude = Regex.IsMatch(before, neg);
            var pattern = (brand, gpu) switch
            {
                ("Intel", false) => @"\b(intel|core i[3579]|core ultra)\b",
                ("AMD", false) => @"\b(amd|ryzen)\b",
                ("AMD", true) => @"\b(amd|radeon|rx)\b",
                ("Intel", true) => @"\barc\b",
                _ => @"\b(nvidia|geforce|rtx|gtx)\b"
            };
            if (!exclude && rules.TryGetValue(slot + "brand", out var previous) && previous.Label != $"{slot} {brand}")
                rules.Remove(slot + "model");
            rules[slot + (exclude ? "exclude" + brand : "brand")] = new(slot, $"{slot} {(exclude ? "trừ " : "")}{brand}",
                (p, _) => Regex.IsMatch(Fold($"{p.Name} {p.Brand} {p.Cpu?.Brand} {p.Gpu?.ChipsetBrand}"), pattern) != exclude);
            if (!exclude) rules.Remove(slot + "exclude" + brand);
            else if (rules.TryGetValue(slot + "brand", out var required) && required.Label == $"{slot} {brand}")
                rules.Remove(slot + "brand");
        }
        foreach (Match m in Regex.Matches(text, @"\b(?:i[3579](?:[- ]?\d{4,5}[a-z]{0,3})?|ryzen\s+[3579](?:\s+\d{4}[a-z0-9]*)?|(?:rtx|gtx|rx)\s*\d{4}(?:\s*(?:ti super|ti|super|xtx|xt))?)\b"))
        {
            var slot = Regex.IsMatch(m.Value, "^(rtx|gtx|rx)") ? "VGA" : "CPU";
            if (slot == "CPU" && rules.TryGetValue("CPUbrand", out var requiredBrand)
                && requiredBrand.Label != (m.Value.StartsWith("i") ? "CPU Intel" : "CPU AMD"))
                rules.Remove("CPUbrand");
            var model = @"\b" + Regex.Replace(m.Value, @"[ -]+", @"[ -]*") + @"\b";
            rules[slot + "model"] = new(slot, m.Value.ToUpperInvariant(), (p, _) => Regex.IsMatch(Fold(p.Name), model));
        }
        foreach (Match m in Regex.Matches(text, @"\bddr[345]\b"))
            rules["ddr"] = new("RAM", m.Value.ToUpperInvariant(), (p, d) => Fold($"{p.Name} {d.RamType} {p.Ram?.RamType}").Contains(m.Value));
        foreach (var (slot, keyword, unit) in new[] { ("RAM", "ram", "gb|g"), ("VGA", "vram", "gb|g"), ("SSD", "ssd", "gb|tb"), ("PSU", "(?:nguon|psu)", "w") })
        {
            var amount = $@"(?<n>\d+)\s*(?<u>{unit})\b";
            var mod = $@"\s*(?:(?:{Brands}|toi thieu|it nhat|tu|>=|ddr[345])\s*)*";
            var pattern = $@"\b{keyword}\b{mod}{amount}|{amount}\s+{keyword}\b";
            var m = Regex.Match(text, pattern);
            if (!m.Success || !int.TryParse(m.Groups["n"].Value, out var n)) continue;
            var value = (long)n * (m.Groups["u"].Value == "tb" ? 1000 : 1);
            rules[slot + "capacity"] = new(slot, $"{keyword switch { "vram" => "VRAM", "(?:nguon|psu)" => "PSU", _ => slot }} ≥ {value}{(slot == "PSU" ? "W" : "GB")}",
                (p, d) => Capacity(slot, p, d) >= value);
        }
        if (Regex.IsMatch(text, @"\bwi[ -]?fi\b"))
            rules["wifi"] = new("Mainboard", "Mainboard Wi-Fi", (p, d) => p.Mainboard?.HasWifi == true || Regex.IsMatch(Fold(p.Name + " " + string.Join(" ", d.Specs)), @"\bwi[ -]?fi\b"));
        // Keep brand and feature requirements attached to the component they describe.
        var aliases = new Dictionary<string, string>
        {
            ["CPU"] = "cpu",
            ["Mainboard"] = "mainboard|main|bo mach chu",
            ["RAM"] = "ram",
            ["VGA"] = "gpu|vga|card do hoa",
            ["SSD"] = "ssd",
            ["PSU"] = "psu|nguon",
            ["Case"] = "case|vo may",
            ["Cooling"] = "tan nhiet",
            ["Monitor"] = "man hinh"
        };
        foreach (var (slot, alias) in aliases)
        {
            var m = Regex.Match(text, $@"\b(?:{alias})\s+(?:cua |hang )?(?<brand>{Brands})\b|\b(?<brand>{Brands})\s+(?:{alias})\b");
            if (m.Success)
            {
                var brand = m.Groups["brand"].Value;
                rules[slot + "manufacturer"] = new(slot, $"{slot} {brand}", (p, _) => Fold($"{p.Brand} {p.Name}").Contains(brand));
            }
        }
        var color = Regex.Match(text, @"\b(?:case|vo may)\s+(?:mau )?(trang|den|white|black)\b");
        if (color.Success)
        {
            var white = color.Groups[1].Value is "trang" or "white";
            rules["caseColor"] = new("Case", white ? "Case trắng" : "Case đen", (p, d) =>
                Regex.IsMatch(Fold(p.Name + " " + string.Join(" ", d.Specs)), white ? @"\b(trang|white)\b" : @"\b(den|black)\b"));
        }
        if (Regex.IsMatch(text, @"\b(?:igpu|do hoa tich hop|khong (?:can|dung|lay) (?:vga|gpu|card roi))\b"))
            rules["integrated"] = new("CPU", "CPU có đồ họa tích hợp", (p, d) =>
            {
                var graphics = Fold(p.Cpu?.IntegratedGraphics ?? "");
                if (graphics.Length > 0) return !Regex.IsMatch(graphics, @"^(?:none|no|n/a|khong|false|-)\b");
                return Regex.IsMatch(Fold(p.Name + " " + string.Join(" ", d.Specs)), @"intel uhd|radeon graphics|iris xe");
            });
        if (Regex.IsMatch(text, @"\b(?:them|dung|lay) (?:vga|gpu|card roi)\b") && !text.Contains("khong"))
            rules.Remove("integrated");
        foreach (var (slot, alias) in aliases)
        {
            if (Regex.IsMatch(text, $@"\b(?:da co|bo qua|khong (?:can|lay|mua))\s+(?:{alias})\b"))
                SlotSelection[slot] = false;
        }
        var componentText = text.Replace("card man hinh", "vga");
        foreach (var (slot, alias) in new[] { ("Monitor", "man hinh|monitor"), ("Cooling", "tan nhiet|tan cpu"), ("VGA", "vga|gpu|card roi") })
        {
            var m = Regex.Match(componentText, $@"(?:(?<skip>khong (?:can|lay|dung)|bo qua|da co)\s+)?\b(?:{alias})\b");
            if (m.Success) SlotSelection[slot] = !m.Groups["skip"].Success;
        }
    }

    internal static string? UnverifiedDetail(string input)
    {
        var text = Fold(input);
        // These qualifiers change the meaning of a match and require evidence beyond the local filters.
        var detail = Regex.Match(text, @"\b(?:im lang|yen tinh|em ai|khong rgb|rgb|itx|micro atx|atx 3|80 plus|vang|gold|bronze|liquid|tan nuoc|tan khi|thunderbolt|bluetooth|ecc|khong day|may ao|\d+\s*(?:hz|mhz|fps|nhan|luong|mm|inch)|(?:toi da|duoi)\s+\d+\s*(?:gb|tb|w))\b");
        if (detail.Success) return detail.Value;
        foreach (var clause in Regex.Split(text, @"[,;\n]|\s+va\s+"))
        {
            // A custom hardware condition with no local matcher should get a clarification.
            if (!Regex.IsMatch(clause, @"\b(cpu|ram|vram|ssd|gpu|vga|psu|case|mainboard|nguon)\b")) continue;
            var parsed = new BuildPreferences();
            parsed.Apply(clause);
            if (!parsed.Labels.Any() && parsed.SlotSelection.Count==0
                && !Regex.IsMatch(clause,@"^\s*(cpu|ram|ssd|psu|case|mainboard|nguon)\s*$"))
                return clause.Trim();
        }
        return null;
    }

    internal static long Capacity(string slot, Product p, CatalogDetails d)
    {
        int? known = slot switch { "RAM" => p.Ram?.TotalCapacityGb, "VGA" => p.Gpu?.VramGb, "SSD" => p.Ssd?.CapacityGb, "PSU" => d.Wattage, _ => null };
        if (known > 0) return known.Value;
        var m = Regex.Match(Fold(p.Name + " " + string.Join(" ", d.Specs)), slot == "PSU" ? @"(\d{2,4})\s*(w)\b" : @"(\d{1,5})\s*(gb|tb|g)\b");
        return m.Success ? long.Parse(m.Groups[1].Value) * (m.Groups[2].Value == "tb" ? 1000 : 1) : 0;
    }
}
