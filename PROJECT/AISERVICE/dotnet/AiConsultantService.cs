using System.Text.RegularExpressions;
using NovaPc.Api.Contracts;
using NovaPc.Api.Models;

namespace NovaPc.Api.Services;

public sealed record AiConsultOutcome(
    string Reply,
    string? BuildTitle,
    string? Analysis,
    bool IsCompatible,
    string? CompatibilitySummary,
    long TotalPrice,
    int TotalTdp,
    int RecommendedPsuWatt,
    IReadOnlyList<Product> SelectedProducts);

public static class AiConsultantService
{
    private static readonly Regex RangeMillionRegex = new(@"(\d+(?:[.,]\d+)?)\s*(?:-|–|đến|tới)\s*(\d+(?:[.,]\d+)?)\s*(?:triệu|tr\b|m\b)", RegexOptions.IgnoreCase | RegexOptions.Compiled);
    private static readonly Regex SingleMillionRegex = new(@"(\d+(?:[.,]\d+)?)\s*(?:triệu|tr\b|m\b)", RegexOptions.IgnoreCase | RegexOptions.Compiled);
    private static readonly string[] DefaultBuildSlots = ["CPU", "Mainboard", "RAM", "VGA", "SSD", "PSU", "Case"];
    private sealed record Candidate(Product Product, BuildPartInput Part, double Score);
    public sealed record Recommendation(IReadOnlyList<Product> Products, FourLayerCompatibilityReport? Report, string Explanation)
    {
        public Dictionary<string, string[]> Alternatives { get; init; } = new();
        public Dictionary<string,string> Reasons { get; init; } = new();
        public string[] Required { get; init; } = [];
        public string[] Preferred { get; init; } = [];
    }

    internal static (string Required, string Preferred) SplitRequirements(string input)
    {
        var required = new List<string>();
        var preferred = new List<string>();
        foreach (var clause in Regex.Split(input, @"[,;\n]|\s+(?:và|va)\s+|(?=\b(?:ưu tiên|uu tien|bắt buộc|bat buoc)\b)", RegexOptions.IgnoreCase))
        {
            var text = clause.Trim();
            if (text.Length == 0) continue;
            (BuildPreferences.Fold(text).StartsWith("uu tien") ? preferred : required).Add(text);
        }
        return (string.Join(", ", required), string.Join(", ", preferred));
    }

    internal static Recommendation SuggestBuild(string purpose, long budget, List<Product> available,
        bool includeMonitor = false, IReadOnlyList<string>? selectedSlots = null, string? requirements = null, CatalogFilter[]? filters = null, Dictionary<string,string>? locked = null, string? preferred = null, bool economy = false)
    {
        var prefs = new BuildPreferences();
        if (filters is null && BuildPreferences.UnverifiedDetail(requirements ?? "") is { } detail)
            return new([], null, $"Chế độ cục bộ chưa kiểm chứng được điều kiện “{detail}”. Hãy điều chỉnh điều kiện hoặc bật Gemini để tra theo danh mục.");
        prefs.Apply(requirements ?? "");
        if (filters is null && !string.IsNullOrWhiteSpace(requirements) && !prefs.Labels.Any() && prefs.SlotSelection.Count == 0 && BuilderBudget(long.MaxValue, requirements) == long.MaxValue)
            return new([], null, "Chưa xác định được điều kiện linh kiện trong yêu cầu. Bạn có thể ghi tên hãng, dòng CPU/GPU, dung lượng RAM/SSD hoặc công suất nguồn.");
        foreach (var filter in filters ?? []) prefs.Add(filter);
        var soft = new BuildPreferences();
        soft.Apply(preferred ?? "");
        return Optimize(purpose, budget, available, selectedSlots ?? DefaultBuildSlots, prefs, includeMonitor,
            soft: soft, locked: locked, alternatives: true, economy: economy);
    }

    private static Recommendation Optimize(string purpose, long budget, List<Product> available,
        IReadOnlyList<string> slots, BuildPreferences prefs, bool includeMonitor, IReadOnlyList<Guid>? relevant = null, BuildPreferences? soft = null, Dictionary<string,string>? locked = null, bool alternatives = false, bool economy = false)
    {
        var requested = slots.Select(NormalizeRequestedSlot).ToHashSet();
        if (requested.Contains(null)) return new([], null, "Nhóm linh kiện chưa được hỗ trợ.");
        if (includeMonitor) requested.Add("Monitor");
        requested.UnionWith(prefs.Slots);
        foreach (var (slot, include) in prefs.SlotSelection)
            if (include) requested.Add(slot); else requested.Remove(slot);
        if (requested.Count == 0) return new([], null, "Hãy chọn nhóm linh kiện cần mua.");
        var relevance = (relevant ?? []).Distinct().Select((id, index) => (id, score: 1d / (index + 1)))
            .ToDictionary(entry => entry.id, entry => entry.score);
        var weights = new Dictionary<string, double>
        {
            ["CPU"] = purpose == "gaming" ? 22 : 30,
            ["Mainboard"] = 13,
            ["RAM"] = purpose == "creator" ? 14 : 9,
            ["VGA"] = purpose == "gaming" ? 40 : purpose == "creator" ? 32 : 12,
            ["SSD"] = 8,
            ["PSU"] = 6,
            ["Case"] = 5,
            ["Cooling"] = 6,
            ["Monitor"] = 18
        };
        var weightSum = requested.Sum(slot => weights[slot!]);
        var groups = new List<Candidate[]>();
        var labels = string.Join(", ", prefs.Labels);
        foreach (var slot in weights.Keys.Where(requested.Contains))
        {
            var target = budget * weights[slot] / weightSum;
            var choices = new List<Candidate>();
            foreach (var p in available.Where(p => p.IsAvailable() && NormalizeSlot(p) == slot))
            {
                var d = CatalogMapper.Read(p);
                if (!prefs.Matches(slot, p, d)) continue;
                var part = new BuildPartInput(slot, p.Slug, p.Sku, p.Name, CatalogMapper.DecimalToLong(p.Price),
                    Socket: p.Cpu?.Socket ?? p.Mainboard?.Socket ?? d.Socket,
                    RamType: p.Ram?.RamType ?? p.Mainboard?.RamType ?? d.RamType,
                    Wattage: p.Cpu?.TdpWatts ?? p.Gpu?.TdpWatts ?? d.Wattage, Specs: d.Specs);
                var fit = 1 / (1 + Math.Abs((double)p.Price - target) / target);
                var capability = slot switch
                {
                    "CPU" => Math.Min(1, (p.Cpu?.TotalCores ?? ReadCount(p.Name, @"(\d+)\s*nhân")) / (purpose == "creator" ? 20d : 10d)),
                    "VGA" => 0.35 * Math.Min(1, BuildPreferences.Capacity(slot, p, d) / 16d)
                        + 0.65 * Compatibility4LayerEngine.EstimateVgaTier(p.Name) / 4d,
                    "RAM" => Math.Min(1, BuildPreferences.Capacity(slot, p, d) / (purpose == "creator" ? 64d : 32d)),
                    "SSD" => Math.Min(1, BuildPreferences.Capacity(slot, p, d) / 1000d),
                    _ => 0
                };
                var bonus = soft?.Slots.Contains(slot) == true && soft.Matches(slot, p, d) ? weights[slot] : 0;
                var score = economy ? -(double)p.Price : bonus + weights[slot] * (fit + 0.45 * capability) + 0.1 * relevance.GetValueOrDefault(p.Id);
                choices.Add(new(p, part, score));
            }
            if (choices.Count == 0) return new([], null, $"Kho hiện chưa có {slot} phù hợp. Điều kiện đã nhận: {labels}.");
            groups.Add(choices.OrderByDescending(c => c.Score).ThenBy(c => c.Product.Price).ThenBy(c => c.Product.Slug).ToArray());
        }
        var pools = groups.ToArray();
        if (locked != null)
        {
            foreach (var (slot, slug) in locked)
            {
                var index = groups.FindIndex(group => group[0].Part.Slot == slot);
                if (index < 0 || !groups[index].Any(c => c.Product.Slug == slug))
                    return new([], null, $"Linh kiện đã chọn cho {slot} không còn đáp ứng điều kiện.");
                groups[index] = groups[index].Where(c => c.Product.Slug == slug).ToArray();
            }
        }
        var minimum = new decimal[groups.Count + 1];
        var upper = new double[groups.Count + 1];
        for (var i = groups.Count - 1; i >= 0; i--)
        {
            minimum[i] = minimum[i + 1] + groups[i].Min(c => c.Product.Price);
            upper[i] = upper[i + 1] + groups[i][0].Score;
        }
        var path = new List<Candidate>();
        Candidate[] best = [];
        FourLayerCompatibilityReport? report = null;
        var bestScore = double.NegativeInfinity;
        var visited = 0;
        void Search(int depth, decimal cost, double score)
        {
            if (++visited > 150000 || cost + minimum[depth] > budget || score + upper[depth] <= bestScore) return;
            if (depth == groups.Count)
            {
                var check = Compatibility4LayerEngine.Evaluate(path.Select(c => c.Part).ToList());
                if (check.OverallStatus == "ERROR") return;
                var adjusted = score - check.Layers.Sum(l => l.Findings.Count(f => f.Severity == "WARNING")) * 2;
                if (adjusted <= bestScore) return;
                bestScore = adjusted;
                best = path.ToArray();
                report = check;
                return;
            }
            foreach (var c in groups[depth])
            {
                if (visited >= 150000 || score + c.Score + upper[depth + 1] <= bestScore) break;
                var part = c.Part;
                var other = part.Slot switch
                {
                    "Mainboard" => path.FirstOrDefault(x => x.Part.Slot == "CPU")?.Part.Socket,
                    "RAM" => path.FirstOrDefault(x => x.Part.Slot == "Mainboard")?.Part.RamType,
                    _ => null
                };
                var value = part.Slot == "Mainboard" ? part.Socket : part.RamType;
                if (other != null && value != null && !other.Equals(value, StringComparison.OrdinalIgnoreCase)) continue;
                path.Add(c);
                Search(depth + 1, cost + c.Product.Price, score + c.Score);
                path.RemoveAt(depth);
            }
        }
        Search(0, 0, 0);
        var explanation = best.Length > 0 ? "Đã so sánh các tổ hợp theo nhu cầu, ngân sách và tương thích."
            : minimum[0] > budget ? $"Riêng các linh kiện rẻ nhất đạt điều kiện đã có tổng giá {minimum[0]:N0} ₫, vượt ngân sách."
            : "Chưa tìm được tổ hợp tương thích trong ngân sách này.";
        if (best.Length > 0 && soft != null)
        {
            foreach (var slot in soft.Slots.Distinct())
            {
                var match = best.FirstOrDefault(c => c.Part.Slot == slot);
                if (match == null || !soft.Matches(slot, match.Product, CatalogMapper.Read(match.Product)))
                    explanation += $" Phương án này chưa đạt ưu tiên về {slot}.";
            }
        }
        if (labels.Length > 0) explanation += $" Điều kiện đã áp dụng: {labels}.";
        var options = new Dictionary<string,string[]>();
        var reasons = new Dictionary<string,string>();
        if (alternatives && best.Length > 0)
        {
            var total = best.Sum(c => c.Product.Price);
            for (var i = 0; i < best.Length; i++)
            {
                var current = best[i];
                var slot = current.Part.Slot;
                var relevantSpecs = slot switch {
                    "Mainboard" => string.Join(" · ", new[] {current.Part.Socket, current.Part.RamType}.Where(v => !string.IsNullOrWhiteSpace(v))),
                    "CPU" => current.Product.Cpu?.TotalCores is > 0 and var cores ? $"{cores} nhân" : current.Part.Socket,
                    "VGA" or "RAM" or "SSD" => BuildPreferences.Capacity(slot, current.Product, CatalogMapper.Read(current.Product)) is > 0 and var gb ? $"{gb} GB" : null,
                    _ => null
                };
                var purposeReason = (slot, purpose) switch {
                    ("VGA", "gaming") => "Đồ họa game được ưu tiên phần ngân sách lớn nhất. ",
                    ("CPU", "creator") => "Số nhân là một tiêu chí ưu tiên cho tác vụ render đa luồng. ",
                    ("RAM", "creator") => "Bộ chọn ưu tiên dung lượng RAM cho dự án nhiều dữ liệu. ",
                    ("Mainboard", _) => "Bộ chọn đối chiếu socket CPU và chuẩn RAM của bo mạch. ",
                    ("PSU", _) => $"Cấu hình có mức nguồn khuyến nghị {report!.RecommendedPsuWatt} W. ",
                    _ => ""
                };
                var priceRank = pools[i].Count(c => c.Product.Price < current.Product.Price);
                reasons[slot] = purposeReason + (string.IsNullOrEmpty(relevantSpecs) ? "" : relevantSpecs + ". ")
                    + (priceRank == 0 ? "Mức giá thấp nhất trong nhóm đạt điều kiện." :
                    $"Chiếm {current.Product.Price / Math.Max(1, total):P0} tổng giá. Bộ chọn cân đối giá và thông số theo nhu cầu sử dụng.");
                options[current.Part.Slot] = pools[i].Where(c => c != current &&
                    total - current.Product.Price + c.Product.Price <= budget &&
                    Compatibility4LayerEngine.Evaluate(best.Select((b, j) => j == i ? c.Part : b.Part).ToList()).OverallStatus != "ERROR")
                    .Select(c => c.Product.Slug).ToArray();
                if (options[slot].FirstOrDefault() is { } alternative)
                {
                    var other = pools[i].First(c => c.Product.Slug == alternative);
                    var delta = other.Product.Price - current.Product.Price;
                    var difference = delta == 0 ? "cùng giá" : $"{(delta > 0 ? "cao hơn" : "thấp hơn")} {Math.Abs(delta):N0} ₫";
                    reasons[slot] += $" Có thể thay bằng {other.Product.Name}, {difference}, vẫn trong ngân sách và vượt qua kiểm tra tương thích.";
                }
            }
        }
        return new(best.Select(c => c.Product).ToList(), report, explanation)
        {
            Alternatives = options, Reasons = reasons, Required = prefs.Labels.Distinct().ToArray(), Preferred = soft?.Labels.Distinct().ToArray() ?? []
        };
    }

    private static int ReadCount(string text, string pattern) =>
        int.TryParse(Regex.Match(text, pattern, RegexOptions.IgnoreCase).Groups[1].Value, out var n) ? n : 0;

    private static bool IsConstraintTurn(string message) =>
        Regex.IsMatch(BuildPreferences.Fold(message), @"^(?:toi |minh )?(?:bat buoc|uu tien|yeu cau|chi dung|chi lay|phai dung|toi thieu|toi da)\b");

    internal static bool IsBuildTurn(string message, IReadOnlyList<string> recent) =>
        IsBuildRequest(message) || (IsConstraintTurn(message) && recent.Any(IsBuildRequest));

    internal static bool IsBuildRequest(string message)
    {
        var text = BuildPreferences.Fold(message);
        if (Regex.IsMatch(text, @"\b(lam sao|phai lam gi|hoat dong|nghia la|nam nao|khi nao|o dau|la ai|de lam gi|khac nhau|co phai|co can|nhu nao|co nghia|nen mua|choi duoc|chay duoc|khong len|khong chay|bi loi)\b|\bkhong[?.! ]*$")) return false;
        if (Regex.IsMatch(text, @"^(?:xin |hoi |cho (?:minh|toi) (?:hoi |biet |xem )?)?(?:gia|thong so|thong tin|chi tiet|xem|tim|review|danh gia|co ban)\b")) return false;
        if (Regex.IsMatch(text, @"\b(la gi|tai sao|vi sao|khac (gi|nhau)|so sanh|bao nhieu|tong gia|thuoc loai|la mau nao|dang dung gi|khac biet|hay hon|tot hon|phi ship|van chuyen|voucher|bao hanh|giao hang|khuyen mai|con hang|la sao|vi ly do|ly do|giai thich|so voi|vs|la the nao|dung de lam gi|co nen|co tot|nhu the nao|nen chon|nen dung|thong tin|chi tiet)\b")) return false;
        // Require explicit PC build / budget / upgrade intent (not bare single component names like "RTX 3060")
        return Regex.IsMatch(text, @"\b(build|lap may|dung pc|dung may|cau hinh|bo pc|tu van pc|pc gaming|pc van phong|pc do hoa|pc render|doi sang|nang len|nang cap|ngan sach|trieu)\b|\d+\s*tr\b");
    }

    internal static AiConsultOutcome Answer(string text) => new(text, null, null, false, null, 0, 0, 0, []);

    internal static AiConsultOutcome Consult(string prompt, List<Product> available, IReadOnlyList<string> recent, CatalogFilter[]? filters = null, IReadOnlyList<Guid>? relevant = null)
    {
        var prefs = new BuildPreferences();
        long budget = 20_000_000;
        var purpose = "gaming";
        var soft = new BuildPreferences();
        foreach (var turn in recent.Where(turn => IsBuildRequest(turn) || IsConstraintTurn(turn)).Append(prompt))
        {
            if (turn == prompt && filters is null && BuildPreferences.UnverifiedDetail(turn) is { } detail)
                return Answer($"Chế độ cục bộ chưa kiểm chứng được điều kiện “{detail}”. Bạn muốn thay đổi điều kiện này thế nào?");
            var clauses = SplitRequirements(turn);
            prefs.Apply(clauses.Required);
            soft.Apply(clauses.Preferred);
            var text = BuildPreferences.Fold(turn);
            if (Regex.IsMatch(text, @"\b(render|do hoa|blender|3d|premiere|ai|edit video)\b")) purpose = "creator";
            else if (Regex.IsMatch(text, @"\b(van phong|office|word|excel|hoc tap)\b")) purpose = "office";
            else if (Regex.IsMatch(text, @"\b(gaming|game|fps|valorant|cs2)\b")) purpose = "gaming";
            var amountText = text.Replace("trieu", "triệu").Replace(" den ", " đến ").Replace(" toi ", " tới ");
            if (HasExplicitBudget(amountText)) budget = (long)Math.Clamp(ParseBudgetVnd(amountText, false, false).Target, 1, 1_000_000_000);
            else if (Regex.Match(text, @"\b(\d{7,10}|\d{1,3}(?:[., ]\d{3}){2,3})\b") is { Success: true } match
                && long.TryParse(Regex.Replace(match.Value, @"\D", ""), out var vnd)) budget = vnd;
        }
        foreach (var filter in filters ?? []) prefs.Add(filter);
        var result = Optimize(purpose, budget, available, DefaultBuildSlots, prefs, false, relevant, soft, alternatives: true);
        if (result.Report is not { } report) return Answer(result.Explanation);
        var total = result.Products.Sum(p => CatalogMapper.DecimalToLong(p.Price));
        var warnings = report.Layers.SelectMany(l => l.Findings).Where(f => f.Severity == "WARNING").Select(f => f.Message);
        var rationale = string.Join("\n", result.Products.Select(p => $"{p.Name} — {result.Reasons[NormalizeSlot(p)]}"));
        var title = purpose == "gaming" ? "PC Gaming" : purpose == "creator" ? "PC đồ họa và render" : "PC văn phòng";
        return new($"{title} trong ngân sách {budget:N0} ₫. {result.Explanation}", title,
            $"Tổng {total:N0} ₫, còn {budget - total:N0} ₫.\n{rationale}", true, string.Join(" ", warnings),
            total, report.EstimatedWattage, report.RecommendedPsuWatt, result.Products);
    }
    internal static long BuilderBudget(long ceiling, string requirements)
    {
        var text = BuildPreferences.Fold(requirements).Replace("trieu", "triệu");
        return HasExplicitBudget(text) ? Math.Min(ceiling, (long)ParseBudgetVnd(text, false, false).Target) : ceiling;
    }

    private static (decimal Min, decimal Target) ParseBudgetVnd(string normalized, bool isRender, bool isOffice)
    {
        var range = RangeMillionRegex.Match(normalized);
        if (range.Success
            && decimal.TryParse(range.Groups[1].Value.Replace(',', '.'), System.Globalization.CultureInfo.InvariantCulture, out var low)
            && decimal.TryParse(range.Groups[2].Value.Replace(',', '.'), System.Globalization.CultureInfo.InvariantCulture, out var high))
        {
            return (low * 1_000_000m, high * 1_000_000m);
        }

        var single = SingleMillionRegex.Match(normalized);
        if (single.Success
            && decimal.TryParse(single.Groups[1].Value.Replace(',', '.'), System.Globalization.CultureInfo.InvariantCulture, out var amount))
        {
            return (amount * 1_000_000m, amount * 1_000_000m);
        }

        if (isRender) return (28_000_000m, 30_000_000m);
        if (isOffice) return (10_000_000m, 10_000_000m);
        return (18_000_000m, 20_000_000m);
    }

    private static bool HasExplicitBudget(string normalized) =>
        RangeMillionRegex.IsMatch(normalized) || SingleMillionRegex.IsMatch(normalized);

    internal static string NormalizeSlot(Product product)
    {
        var type = CatalogMapper.Read(product).Type;
        var cat = product.Category?.Name ?? "";
        var key = $"{type} {cat}";
        if (key.Contains("CPU", StringComparison.OrdinalIgnoreCase) && !key.Contains("Tản", StringComparison.OrdinalIgnoreCase)) return "CPU";
        if (key.Contains("Main", StringComparison.OrdinalIgnoreCase)) return "Mainboard";
        if (key.Contains("RAM", StringComparison.OrdinalIgnoreCase)) return "RAM";
        if (key.Contains("VGA", StringComparison.OrdinalIgnoreCase) || key.Contains("Card", StringComparison.OrdinalIgnoreCase)) return "VGA";
        if (key.Contains("SSD", StringComparison.OrdinalIgnoreCase)) return "SSD";
        if (key.Contains("PSU", StringComparison.OrdinalIgnoreCase) || key.Contains("Nguồn", StringComparison.OrdinalIgnoreCase)) return "PSU";
        if (key.Contains("Case", StringComparison.OrdinalIgnoreCase) || key.Contains("Vỏ", StringComparison.OrdinalIgnoreCase)) return "Case";
        if (key.Contains("Cool", StringComparison.OrdinalIgnoreCase) || key.Contains("Tản", StringComparison.OrdinalIgnoreCase)) return "Cooling";
        if (key.Contains("Màn hình", StringComparison.OrdinalIgnoreCase) || key.Contains("Monitor", StringComparison.OrdinalIgnoreCase)) return "Monitor";
        return key;
    }

    private static string? NormalizeRequestedSlot(string slot)
    {
        var normalized = slot.Trim().ToLowerInvariant();
        if (normalized.Contains("cpu")) return "CPU";
        if (normalized.Contains("main")) return "Mainboard";
        if (normalized.Contains("ram")) return "RAM";
        if (normalized.Contains("vga") || normalized.Contains("gpu") || normalized.Contains("card")) return "VGA";
        if (normalized.Contains("ssd") || normalized.Contains("hdd") || normalized.Contains("ổ cứng")) return "SSD";
        if (normalized.Contains("psu") || normalized.Contains("nguồn")) return "PSU";
        if (normalized.Contains("case") || normalized.Contains("vỏ")) return "Case";
        if (normalized.Contains("cool") || normalized.Contains("tản")) return "Cooling";
        if (normalized.Contains("monitor") || normalized.Contains("screen") || normalized.Contains("màn hình")) return "Monitor";
        return null;
    }

}
