using System.Text.RegularExpressions;

namespace NovaPc.Api.Services;

public sealed record BuildPartInput(
    string Slot,
    string? Id,
    string? Sku,
    string Name,
    long Price,
    int Quantity = 1,
    string? Warranty = null,
    string? Socket = null,
    string? RamType = null,
    int? Wattage = null,
    string[]? Specs = null);

public sealed record LayerFinding(string Severity, string Code, string Message, string? Suggestion = null);

public sealed record LayerReport(
    int Layer,
    string Name,
    string Status, // "PASS" | "WARNING" | "ERROR"
    IReadOnlyList<LayerFinding> Findings);

public sealed record FourLayerCompatibilityReport(
    string OverallStatus, // "PASS" | "WARNING" | "ERROR"
    int EstimatedWattage,
    int RecommendedPsuWatt,
    IReadOnlyList<string> MissingRequiredSlots,
    IReadOnlyList<LayerReport> Layers);

public static class Compatibility4LayerEngine
{
    private static readonly string[] RequiredSlots = ["CPU", "Mainboard", "RAM", "SSD", "PSU", "Case"];

    public static FourLayerCompatibilityReport Evaluate(IReadOnlyList<BuildPartInput> parts, string targetResolution = "1440p")
    {
        var bySlot = parts
            .Where(p => !string.IsNullOrWhiteSpace(p.Name))
            .GroupBy(p => NormalizeSlot(p.Slot), StringComparer.OrdinalIgnoreCase)
            .ToDictionary(g => g.Key, g => g.First(), StringComparer.OrdinalIgnoreCase);

        bySlot.TryGetValue("CPU", out var cpu);
        bySlot.TryGetValue("Mainboard", out var mb);
        bySlot.TryGetValue("RAM", out var ram);
        bySlot.TryGetValue("VGA", out var vga);
        bySlot.TryGetValue("SSD", out var ssd);
        bySlot.TryGetValue("PSU", out var psu);
        bySlot.TryGetValue("Case", out var pcCase);
        bySlot.TryGetValue("Cooling", out var cooler);

        var missing = RequiredSlots.Where(slot => !bySlot.ContainsKey(slot)).ToList();

        // ====================================================================
        // LAYER 1 — Physical & Interface Compatibility
        // ====================================================================
        var l1 = new List<LayerFinding>();
        if (cpu is not null && vga is null && Regex.IsMatch(cpu.Name, @"\b\d{3,5}K?F\b", RegexOptions.IgnoreCase))
        {
            missing.Add("VGA");
            l1.Add(new("ERROR", "GPU_REQUIRED", "CPU hậu tố F/KF cần card đồ họa rời để xuất hình. Hãy chọn VGA."));
        }
        var cpuSocket = ExtractSocket(cpu);
        var mbSocket = ExtractSocket(mb);
        if (cpu is not null && mb is not null)
        {
            if (!string.IsNullOrWhiteSpace(cpuSocket) && !string.IsNullOrWhiteSpace(mbSocket))
            {
                if (string.Equals(cpuSocket, mbSocket, StringComparison.OrdinalIgnoreCase))
                {
                    l1.Add(new("PASS", "SOCKET_MATCH", $"Socket CPU ({cpuSocket}) khớp hoàn toàn với Mainboard ({mbSocket})."));
                }
                else
                {
                    l1.Add(new("ERROR", "SOCKET_MISMATCH",
                        $"Xung đột Socket: CPU dùng {cpuSocket} nhưng Mainboard dùng {mbSocket}.",
                        $"Hãy đổi Mainboard sang socket {cpuSocket} hoặc chọn CPU {mbSocket}."));
                }
            }
            else
            {
                l1.Add(new("PASS", "SOCKET_CHECKED", "Đã kiểm tra cặp CPU & Mainboard."));
            }
        }

        var ramType = ExtractRamType(ram);
        var mbRamType = ExtractRamType(mb);
        if (ram is not null && mb is not null)
        {
            if (!string.IsNullOrWhiteSpace(ramType) && !string.IsNullOrWhiteSpace(mbRamType))
            {
                if (string.Equals(ramType, mbRamType, StringComparison.OrdinalIgnoreCase))
                {
                    l1.Add(new("PASS", "RAM_TYPE_MATCH", $"Chuẩn bộ nhớ RAM ({ramType}) tương thích với Mainboard."));
                }
                else
                {
                    l1.Add(new("ERROR", "RAM_TYPE_MISMATCH",
                        $"Xung đột chuẩn RAM: RAM là {ramType} nhưng Mainboard chỉ hỗ trợ {mbRamType}.",
                        $"Đổi sang kit RAM {mbRamType} hoặc Mainboard hỗ trợ {ramType}."));
                }
            }
            if (ram.Quantity > 4)
            {
                l1.Add(new("ERROR", "RAM_SLOTS_EXCEEDED", $"Số lượng RAM ({ram.Quantity}) vượt quá 4 khe cắm chuẩn của Mainboard."));
            }
        }

        if (ssd is not null && mb is not null)
        {
            var isGen5 = $"{ssd.Name} {string.Join(" ", ssd.Specs ?? [])}".Contains("Gen5", StringComparison.OrdinalIgnoreCase);
            var isEntryBoard = mb.Name.Contains("H610", StringComparison.OrdinalIgnoreCase) || mb.Name.Contains("A520", StringComparison.OrdinalIgnoreCase);
            if (isGen5 && isEntryBoard)
            {
                l1.Add(new("WARNING", "M2_GEN_THROTTLE",
                    "SSD M.2 PCIe Gen5 chạy trên Mainboard phổ thông sẽ bị giới hạn băng thông xuống PCIe Gen3/Gen4.",
                    "Cân nhắc SSD NVMe Gen4 để tiết kiệm chi phí."));
            }
            else
            {
                l1.Add(new("PASS", "STORAGE_INTERFACE_OK", "Khe cắm lưu trữ M.2 NVMe / SATA tương thích với Mainboard."));
            }
        }

        if (l1.Count == 0)
        {
            l1.Add(new("PASS", "L1_READY", "Chọn thêm CPU, Mainboard và RAM để kiểm tra kết nối vật lý."));
        }

        // ====================================================================
        // LAYER 2 — Clearance & Form Factor
        // ====================================================================
        var l2 = new List<LayerFinding>();
        var mbForm = ExtractFormFactor(mb);
        var caseMaxForm = ExtractCaseMaxFormFactor(pcCase);
        if (mb is not null && pcCase is not null)
        {
            var fitsForm = caseMaxForm switch
            {
                "ATX" or "E-ATX" => true,
                "mATX" => mbForm is "mATX" or "ITX",
                "ITX" => mbForm == "ITX",
                _ => true,
            };
            if (fitsForm)
            {
                l2.Add(new("PASS", "FORM_FACTOR_OK", $"Chuẩn Mainboard ({mbForm}) lắp vừa khít trong vỏ Case ({caseMaxForm})."));
            }
            else
            {
                l2.Add(new("ERROR", "FORM_FACTOR_MISMATCH",
                    $"Mainboard chuẩn {mbForm} lớn hơn không gian hỗ trợ tối đa ({caseMaxForm}) của Case {pcCase.Name}.",
                    "Chọn Case Mid-Tower hỗ trợ ATX hoặc đổi Mainboard sang mATX/ITX."));
            }
        }

        if (vga is not null && pcCase is not null)
        {
            var gpuLen = ExtractMillimeters(vga, @"(?:chiều dài|dài|length)");
            var caseMaxGpu = ExtractMillimeters(pcCase, @"(?:vga|gpu|card đồ họa)\s*(?:max|tối đa|dài)?");
            if (gpuLen == 0 || caseMaxGpu == 0)
                l2.Add(new("WARNING", "GPU_CLEARANCE_UNKNOWN", "Thiếu chiều dài VGA hoặc giới hạn khoang Case để xác nhận lắp vừa."));
            else if (gpuLen <= caseMaxGpu)
            {
                l2.Add(new("PASS", "GPU_CLEARANCE_OK", $"Chiều dài VGA (~{gpuLen}mm) nằm trong giới hạn của Case ({caseMaxGpu}mm)."));
            }
            else
            {
                l2.Add(new("ERROR", "GPU_TOO_LONG",
                    $"Chiều dài VGA (~{gpuLen}mm) vượt quá giới hạn tối đa ({caseMaxGpu}mm) của vỏ Case.",
                    "Đổi sang Case Mid-Tower / Full-Tower có khoang VGA ≥ 350mm."));
            }
        }

        if (cooler is not null && pcCase is not null)
        {
            var isAio360 = cooler.Name.Contains("360", StringComparison.OrdinalIgnoreCase);
            if (isAio360 && caseMaxForm is "ITX" or "mATX")
            {
                l2.Add(new("WARNING", "RADIATOR_TIGHT",
                    "Tản nhiệt nước AIO 360mm có thể cấn hoặc không lắp vừa trên Case nhỏ gọn.",
                    "Kiểm tra hỗ trợ Radiator 360mm hoặc đổi sang AIO 240mm / Case ATX."));
            }
            else
            {
                l2.Add(new("PASS", "COOLER_CLEARANCE_OK", "Kích thước tản nhiệt CPU phù hợp với không gian vỏ Case."));
            }
        }

        if (l2.Count == 0)
        {
            l2.Add(new("PASS", "L2_READY", "Chọn thêm Mainboard, VGA và Case để kiểm tra kích thước lắp đặt."));
        }

        // ====================================================================
        // LAYER 3 — Power & Thermal Balance
        // ====================================================================
        var l3 = new List<LayerFinding>();
        var cpuTdp = EstimateCpuTdp(cpu);
        var vgaTdp = EstimateVgaTdp(vga);
        var estimatedWattage = cpuTdp + vgaTdp + 95; // Main + RAM + SSD + Fans
        var recommendedPsu = Math.Max(450, (int)(Math.Ceiling(estimatedWattage * 1.25 / 50.0) * 50.0));

        if (psu is not null)
        {
            var psuWatt = psu.Wattage ?? ExtractWattage(psu.Name, 650);
            if (psuWatt >= recommendedPsu)
            {
                l3.Add(new("PASS", "PSU_HEADROOM_OK",
                    $"Nguồn {psuWatt}W đạt chuẩn an toàn (+25% headroom) cho mức tiêu thụ ước tính ~{estimatedWattage}W (khuyến nghị ≥ {recommendedPsu}W)."));
            }
            else if (psuWatt >= estimatedWattage)
            {
                l3.Add(new("ERROR", "PSU_TIGHT",
                    $"Nguồn {psuWatt}W sát ngưỡng tiêu thụ ~{estimatedWattage}W, headroom dưới 20%.",
                    $"Nên nâng lên nguồn tối thiểu {recommendedPsu}W 80 Plus Bronze/Gold."));
            }
            else
            {
                l3.Add(new("ERROR", "PSU_INSUFFICIENT",
                    $"Nguồn {psuWatt}W KHÔNG ĐỦ tải cho hệ thống (~{estimatedWattage}W, khuyến nghị ≥ {recommendedPsu}W).",
                    $"Bắt buộc nâng cấp PSU lên từ {recommendedPsu}W trở lên."));
            }

            if (vga is not null && (vga.Name.Contains("4070", StringComparison.OrdinalIgnoreCase)
                || vga.Name.Contains("4080", StringComparison.OrdinalIgnoreCase)
                || vga.Name.Contains("4090", StringComparison.OrdinalIgnoreCase))
                && psuWatt < 750)
            {
                l3.Add(new("WARNING", "GPU_12VHPWR_CHECK",
                    "VGA RTX 4070/4080/4090 ưu tiên nguồn ATX 3.0 có đầu cắm 12VHPWR chuẩn 750W+ để ổn định xung nhịp."));
            }
        }
        else
        {
            l3.Add(new("WARNING", "PSU_MISSING", $"Chưa chọn nguồn PSU. Hệ thống hiện ước tính ~{estimatedWattage}W (khuyến nghị nguồn ≥ {recommendedPsu}W)."));
        }

        if (cpu is not null && cpuTdp >= 125 && cooler is null)
        {
            l3.Add(new("WARNING", "THERMAL_COOLER_NEEDED",
                $"CPU {cpu.Name} có TDP cao (~{cpuTdp}W), cần bổ sung tản nhiệt khí tháp đôi hoặc AIO 240/360mm."));
        }
        if (cpu is not null && cpuTdp >= 125 && mb is not null && mb.Name.Contains("H610", StringComparison.OrdinalIgnoreCase))
        {
            l3.Add(new("WARNING", "VRM_ENTRY_BOARD",
                "CPU dòng hiệu năng cao lắp trên Mainboard H610 có thể bị giới hạn điện năng VRM khi full-load.",
                "Nên nâng lên Mainboard B760 hoặc Z790 có tản nhiệt VRM."));
        }

        // ====================================================================
        // LAYER 4 — Performance & Ecosystem Synergy
        // ====================================================================
        var l4 = new List<LayerFinding>();
        if (cpu is not null && vga is not null)
        {
            var cpuTier = EstimateCpuTier(cpu.Name);
            var vgaTier = EstimateVgaTier(vga.Name);
            var diff = Math.Abs(cpuTier - vgaTier);
            if (diff >= 2)
            {
                var side = cpuTier < vgaTier ? "CPU yếu hơn đáng kể so với VGA" : "VGA thấp phân khúc so với CPU";
                l4.Add(new("WARNING", "BOTTLENECK_RISK",
                    $"Cảnh báo mất cân đối cấu hình ({side}) ở độ phân giải {targetResolution}.",
                    cpuTier < vgaTier
                        ? "Nên nâng CPU lên Core i5/i7 hoặc Ryzen 5/7 đời mới để tránh nghẽn cổ chai."
                        : "Có thể cân đối lại ngân sách sang VGA mạnh hơn để tăng FPS / tốc độ Render."));
            }
            else
            {
                l4.Add(new("PASS", "SYNERGY_BALANCED",
                    $"Tỷ lệ hiệu năng CPU & VGA cân bằng tốt cho mục tiêu {targetResolution}, hạn chế nghẽn cổ chai."));
            }
        }

        if (cpu is not null && mb is not null && cpu.Name.Contains("14", StringComparison.OrdinalIgnoreCase) && mb.Name.Contains("610", StringComparison.OrdinalIgnoreCase))
        {
            l4.Add(new("WARNING", "BIOS_UPDATE_HINT",
                "CPU Intel Gen 14 lắp trên Mainboard chipset 600-series cần cập nhật BIOS mới nhất trước khi khởi động (PCSTORE hỗ trợ flash miễn phí)."));
        }

        if (ram is not null)
        {
            if (ram.Name.Contains("DDR5", StringComparison.OrdinalIgnoreCase))
            {
                l4.Add(new("PASS", "RAM_XMP_READY", "Bật XMP / EXPO trong BIOS để đạt tối đa tốc độ bus DDR5."));
            }
            else
            {
                l4.Add(new("PASS", "RAM_DUAL_CHANNEL", "Ưu tiên chạy Dual-Channel (2 thanh RAM) để tối ưu băng thông bộ nhớ."));
            }
        }

        if (l4.Count == 0)
        {
            l4.Add(new("PASS", "L4_READY", "Chọn đủ CPU và VGA để hệ thống phân tích cân bằng hiệu năng."));
        }

        var layers = new List<LayerReport>
        {
            BuildLayer(1, "Layer 1 — Kết nối vật lý & Giao tiếp (Socket / RAM / M.2)", l1),
            BuildLayer(2, "Layer 2 — Kích thước & Không gian lắp đặt (Form Factor / Clearance)", l2),
            BuildLayer(3, "Layer 3 — Công suất nguồn & Cân bằng nhiệt (PSU / TDP / VRM)", l3),
            BuildLayer(4, "Layer 4 — Hiệu năng & Hệ sinh thái (Bottleneck / BIOS / XMP)", l4),
        };

        var overall = layers.Any(l => l.Status == "ERROR")
            ? "ERROR"
            : layers.Any(l => l.Status == "WARNING")
                ? "WARNING"
                : "PASS";

        return new FourLayerCompatibilityReport(overall, estimatedWattage, recommendedPsu, missing, layers);
    }

    private static LayerReport BuildLayer(int num, string name, List<LayerFinding> findings)
    {
        var status = findings.Any(f => f.Severity == "ERROR")
            ? "ERROR"
            : findings.Any(f => f.Severity == "WARNING")
                ? "WARNING"
                : "PASS";
        return new LayerReport(num, name, status, findings);
    }

    private static string NormalizeSlot(string slot)
    {
        var s = slot.Trim().ToLowerInvariant();
        if (s.Contains("cpu") && !s.Contains("tản")) return "CPU";
        if (s.Contains("main")) return "Mainboard";
        if (s.Contains("ram")) return "RAM";
        if (s.Contains("vga") || s.Contains("gpu") || s.Contains("card")) return "VGA";
        if (s.Contains("ssd") || s.Contains("hdd")) return "SSD";
        if (s.Contains("psu") || s.Contains("nguồn")) return "PSU";
        if (s.Contains("case") || s.Contains("vỏ")) return "Case";
        if (s.Contains("cool") || s.Contains("tản")) return "Cooling";
        return slot;
    }

    private static string? ExtractSocket(BuildPartInput? part)
    {
        if (part is null) return null;
        if (!string.IsNullOrWhiteSpace(part.Socket)) return part.Socket.Trim().ToUpperInvariant();
        var blob = $"{part.Name} {string.Join(" ", part.Specs ?? [])}";
        var m = Regex.Match(blob, @"\b(LGA\s?1700|LGA\s?1851|LGA\s?1200|AM5|AM4)\b", RegexOptions.IgnoreCase);
        if (m.Success) return m.Groups[1].Value.Replace(" ", "").ToUpperInvariant();
        if (Regex.IsMatch(blob, @"i[3579]-1[234]\d{3}|H610|B660|B760|Z690|Z790", RegexOptions.IgnoreCase)) return "LGA1700";
        if (Regex.IsMatch(blob, @"Ryzen\s+[579]\s+[79]\d{3}|A620|B650|X670|X870", RegexOptions.IgnoreCase)) return "AM5";
        if (Regex.IsMatch(blob, @"Ryzen\s+[3579]\s+5\d{3}|A520|B550|X570", RegexOptions.IgnoreCase)) return "AM4";
        return null;
    }

    private static string? ExtractRamType(BuildPartInput? part)
    {
        if (part is null) return null;
        if (!string.IsNullOrWhiteSpace(part.RamType)) return part.RamType.Trim().ToUpperInvariant();
        var blob = $"{part.Name} {string.Join(" ", part.Specs ?? [])}";
        if (blob.Contains("DDR5", StringComparison.OrdinalIgnoreCase)) return "DDR5";
        if (blob.Contains("DDR4", StringComparison.OrdinalIgnoreCase)) return "DDR4";
        return null;
    }

    private static string ExtractFormFactor(BuildPartInput? mb)
    {
        if (mb is null) return "mATX";
        var blob = $"{mb.Name} {string.Join(" ", mb.Specs ?? [])}";
        if (Regex.IsMatch(blob, @"\bITX\b|Mini-ITX", RegexOptions.IgnoreCase)) return "ITX";
        if (Regex.IsMatch(blob, @"M-ATX|mATX|Micro-ATX|\b[BHZ]\d{3}M\b", RegexOptions.IgnoreCase)) return "mATX";
        return "ATX";
    }

    private static string ExtractCaseMaxFormFactor(BuildPartInput? pcCase)
    {
        if (pcCase is null) return "ATX";
        var blob = $"{pcCase.Name} {string.Join(" ", pcCase.Specs ?? [])}";
        if (Regex.IsMatch(blob, @"Mini-ITX\s+only|\bITX\b", RegexOptions.IgnoreCase) && !blob.Contains("ATX", StringComparison.OrdinalIgnoreCase)) return "ITX";
        if (Regex.IsMatch(blob, @"M-ATX|mATX|Micro-ATX", RegexOptions.IgnoreCase) && !Regex.IsMatch(blob, @"(?<![mM-])ATX", RegexOptions.IgnoreCase)) return "mATX";
        return "ATX";
    }

    private static int ExtractMillimeters(BuildPartInput part, string hintPattern)
    {
        var blob = $"{part.Name} {string.Join(" ", part.Specs ?? [])}";
        var m = Regex.Match(blob, hintPattern + @"\s*[:：]?\s*(\d{2,3})\s*mm", RegexOptions.IgnoreCase);
        return m.Success && int.TryParse(m.Groups[1].Value, out var mm) ? mm : 0;
    }

    private static int ExtractWattage(string text, int fallback)
    {
        var m = Regex.Match(text, @"(\d{3,4})\s*W", RegexOptions.IgnoreCase);
        return m.Success && int.TryParse(m.Groups[1].Value, out var w) ? w : fallback;
    }

    private static int EstimateCpuTdp(BuildPartInput? cpu)
    {
        if (cpu is null) return 0;
        if (cpu.Wattage is int w and > 0) return w;
        var n = cpu.Name.ToUpperInvariant();
        if (n.Contains("I9") || n.Contains("7950") || n.Contains("14700K") || n.Contains("13700K")) return 180;
        if (n.Contains("I7") || n.Contains("14600K") || n.Contains("7800X3D")) return 125;
        if (n.Contains("I5") || n.Contains("RYZEN 5")) return 85;
        return 65;
    }

    private static int EstimateVgaTdp(BuildPartInput? vga)
    {
        if (vga is null) return 0;
        if (vga.Wattage is int w and > 0) return w;
        var n = vga.Name.ToUpperInvariant();
        if (n.Contains("4090")) return 450;
        if (n.Contains("4080")) return 320;
        if (n.Contains("4070 TI")) return 285;
        if (Regex.IsMatch(n, @"\b(?:[345]070|[679][78]00)\b")) return 220;
        if (n.Contains("4060 TI") || n.Contains("3060")) return 170;
        if (n.Contains("4060")) return 115;
        return 150;
    }

    private static int EstimateCpuTier(string name)
    {
        var n = name.ToUpperInvariant();
        if (n.Contains("I9") || n.Contains("RYZEN 9") || n.Contains("7800X3D")) return 4;
        if (n.Contains("I7") || n.Contains("RYZEN 7") || n.Contains("14600K")) return 3;
        if (n.Contains("I5") || n.Contains("RYZEN 5")) return 2;
        return 1;
    }

    internal static int EstimateVgaTier(string name)
    {
        var n = name.ToUpperInvariant();
        if (Regex.IsMatch(n, @"\b(?:[345]0[89]0|[679]900)\b")) return 4;
        if (Regex.IsMatch(n, @"\b(?:[345]070|[679][78]00)\b")) return 3;
        if (Regex.IsMatch(n, @"\b(?:[345]060|[679]600)\b")) return 2;
        return 1;
    }
}
