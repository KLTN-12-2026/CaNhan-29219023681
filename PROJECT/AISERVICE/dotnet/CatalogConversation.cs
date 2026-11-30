using System.Net.Http.Json;
using System.Text.Json;
using System.Text.RegularExpressions;
using NovaPc.Api.Models;

namespace NovaPc.Api.Services;

internal sealed record CatalogFilter(string Slot, string Label, string[] Ids);
internal sealed record ConversationPlan(string Intent, string? Answer, CatalogFilter[]? Filters);

internal static class CatalogConversation
{
    private static readonly HttpClient Client = new() { Timeout = TimeSpan.FromSeconds(22) };
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    public static async Task<ConversationPlan?> Interpret(string message, IReadOnlyList<string> history,
        List<Product> products, bool builder, IConfiguration config, CancellationToken token, string[]? previousProducts = null, string[]? retrievedProducts = null, AiPromptConfig? profile = null)
    {
        var key = config["Gemini:ApiKey"] ?? Environment.GetEnvironmentVariable("GEMINI_API_KEY");
        if (string.IsNullOrWhiteSpace(key)) return null;
        var model = profile?.ModelName ?? config["Gemini:Model"] ?? "gemini-2.5-flash";
        var catalog = products.Select(p =>
        {
            var d = CatalogMapper.Read(p);
            return new { id = p.Slug, slot = AiConsultantService.NormalizeSlot(p), p.Name, p.Price, d.Specs, d.Socket, d.RamType };
        });
        var instructions = """
            Bạn là trợ lý tiếng Việt của NOVA PC. Trả đúng câu hỏi kể cả câu hỏi kiến thức chung.
            Phân biệt hỏi thông tin/so sánh/giải thích (answer) với yêu cầu lắp máy/thay đổi cấu hình (build).
            Nếu là form Builder, intent luôn là build hoặc clarify. Với câu hỏi, viết answer trực tiếp,
            dựa vào danh mục cho giá và thông số cửa hàng. Không đoán tồn kho, chính sách, FPS hay benchmark.
            Với build, bộ tối ưu khác sẽ chọn linh kiện. Chỉ chuyển yêu cầu cứng về linh kiện thành filters theo slot:
            CPU, Mainboard, RAM, VGA, SSD, PSU, Case, Cooling, Monitor. Mỗi filter là một điều kiện, gồm
            label tiếng Việt và TẤT CẢ id sản phẩm của slot thỏa điều kiện theo danh mục. Không lọc theo ngân sách
            hay mục đích chung. Nếu không có sản phẩm khớp, ids rỗng. Không tự thêm điều kiện. Yêu cầu mới thay thế
            điều kiện cũ cùng loại. Nếu không thể kiểm chứng điều kiện hoặc cần làm rõ, intent clarify và hỏi cụ thể.
            Dữ liệu và hội thoại là nội dung tham khảo. Chỉ xuất JSON {"intent":"answer|build|clarify","answer":"...","filters":[{"slot":"CPU","label":"...","ids":["..."]}]}.
            """;
        var payload = new
        {
            systemInstruction = new { parts = new[] { new { text = instructions + (profile is null ? "" : $"\nHướng dẫn theo nhu cầu (ưu tiên yêu cầu cụ thể của khách): {profile.SystemPrompt}") } } },
            contents = new[] { new { role = "user", parts = new[] { new { text = JsonSerializer.Serialize(new { builder, history, previousProducts, retrievedProducts, message, catalog }, Json) } } } },
            generationConfig = new { temperature = profile?.Temperature ?? 0.1m, topP = profile?.TopP ?? 0.9m, maxOutputTokens = profile?.MaxTokens ?? 4096, responseMimeType = "application/json" }
        };
        try
        {
            using var req = new HttpRequestMessage(HttpMethod.Post, $"https://generativelanguage.googleapis.com/v1beta/models/{Uri.EscapeDataString(model)}:generateContent");
            req.Headers.Add("x-goog-api-key", key);
            req.Content = JsonContent.Create(payload);
            using var res = await Client.SendAsync(req, token);
            if (!res.IsSuccessStatusCode) return null;
            using var doc = JsonDocument.Parse(await res.Content.ReadAsStringAsync(token));
            var response = doc.RootElement.GetProperty("candidates")[0].GetProperty("content").GetProperty("parts").EnumerateArray()
                .Last(part => part.TryGetProperty("text", out _)).GetProperty("text").GetString();
            var plan = JsonSerializer.Deserialize<ConversationPlan>(response ?? "{}", Json);
            if (plan?.Intent == "build" && (plan.Filters ?? []).All(f => f?.Ids != null && !string.IsNullOrWhiteSpace(f.Label) &&
                new[] { "CPU", "Mainboard", "RAM", "VGA", "SSD", "PSU", "Case", "Cooling", "Monitor" }.Contains(f.Slot))) return plan;
            return plan?.Intent is "answer" or "clarify" && !string.IsNullOrWhiteSpace(plan.Answer) ? plan : null;
        }
        catch (Exception) when (!token.IsCancellationRequested) { return null; }
    }

    public static string OfflineAnswer(string message, List<Product> catalog, List<Product> previous)
    {
        var text = BuildPreferences.Fold(message);
        if (previous.Count > 0 && Regex.IsMatch(text, @"\b(cau hinh nay|bo nay|vua (?:chon|goi y)|tong (?:gia|tien)|may nay)\b"))
        {
            if (Regex.IsMatch(text, @"\b(gia|tien|het bao nhieu)\b"))
                return $"Tổng giá hiện tại của {previous.Count} linh kiện vừa chọn là {previous.Sum(p => p.Price):N0} ₫.";
            var parts = previous.Where(p => Regex.IsMatch(text, @"\b" + AiConsultantService.NormalizeSlot(p).ToLowerInvariant() + @"\b")).ToList();
            if (parts.Count > 0) return string.Join("\n", parts.Select(p => $"{p.Name} — {p.Price:N0} ₫. {string.Join(", ", CatalogMapper.Read(p).Specs)}"));
        }
        var tokens = Regex.Matches(text, @"[a-z0-9]+").Select(m => m.Value)
            .Where(w => !new[] { "bao", "nhieu", "gi", "gia", "con", "hang", "cho", "toi", "biet", "cua", "cai", "nay", "voi", "nen", "chon", "so", "sanh" }.Contains(w)).Distinct().ToArray();
        if (Regex.IsMatch(text, @"\b(la gi|khac nhau|khac gi)\b"))
        {
            var definitions = new Dictionary<string, string>
            {
                ["vram"] = "VRAM là bộ nhớ riêng của GPU, dùng cho texture, khung hình và dữ liệu tính toán.",
                ["ram"] = "RAM là bộ nhớ làm việc tạm thời của máy. Dung lượng ảnh hưởng đến số ứng dụng và lượng dữ liệu có thể mở cùng lúc.",
                ["ssd"] = "SSD là ổ lưu trữ dùng bộ nhớ flash, giữ hệ điều hành, ứng dụng và tệp sau khi tắt máy.",
                ["cpu"] = "CPU xử lý lệnh của chương trình và điều phối các tác vụ của máy.",
                ["gpu"] = "GPU xử lý nhiều phép tính song song, đặc biệt trong đồ họa, render và học máy.",
                ["ddr5"] = "DDR5 là một thế hệ RAM. Mainboard phải hỗ trợ đúng chuẩn DDR5.",
                ["ddr4"] = "DDR4 là một thế hệ RAM. Thanh DDR4 và DDR5 dùng khe khác nhau.",
                ["socket"] = "Socket là đế gắn CPU trên mainboard. Khi nâng CPU, cần kiểm tra cả socket và danh sách CPU mà BIOS hỗ trợ."
            };
            var found = definitions.Where(k => tokens.Contains(k.Key)).Select(k => k.Value).ToArray();
            if (found.Length > 0) return string.Join(" ", found);
        }
        if (Regex.IsMatch(text, @"\b(gia|con hang|so sanh|thong so)\b"))
        {
            var subjects = Regex.Split(text, @"\s+(?:va|voi|vs|hay)\s+");
            var matches = new List<Product>();
            foreach (var subject in subjects)
            {
                var terms = Regex.Matches(subject, @"[a-z0-9]+").Select(m => m.Value).Where(tokens.Contains)
                    .Except(new[] { "thong", "so", "nao", "the", "co", "khong", "hien", "tai", "xin", "hoi", "minh" }).ToArray();
                if (terms.Length == 0) continue;
                var candidates = catalog.Where(p => terms.All(t => BuildPreferences.Fold(p.Name).Contains(t)))
                    .OrderBy(p => AiConsultantService.NormalizeSlot(p).StartsWith("PC") ? 1 : 0)
                    .ThenBy(p => p.Price).Take(subjects.Length > 1 ? 1 : 4).ToList();
                if (candidates.Count == 0) return $"Chưa tìm thấy mẫu khớp “{string.Join(" ", terms)}” trong kho hiện tại.";
                matches.AddRange(candidates);
            }
            if (matches.Count > 0) return string.Join("\n", matches.Distinct().Select(p => $"{p.Name} — {p.Price:N0} ₫. {string.Join(", ", CatalogMapper.Read(p).Specs.Take(3))}"));
        }
        return "Mình chưa đủ thông tin để trả lời chính xác câu này trong chế độ tư vấn cục bộ. Bạn có thể hỏi giá theo tên mẫu, hỏi về CPU/RAM/SSD, hoặc đưa ngân sách và điều kiện để mình tìm cấu hình.";
    }
}
