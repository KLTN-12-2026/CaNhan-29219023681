using System.Net.Http.Json;
using System.Text.Json;
using NovaPc.Api.Models;

namespace NovaPc.Api.Services;

internal static class LocalChat
{
    private static readonly HttpClient Client = new() { Timeout = TimeSpan.FromSeconds(45) };

    internal static async Task<string?> Answer(string question, string[] history, string? lastAnswer,
        IEnumerable<Product> matches, List<Product> previous, IConfiguration config, CancellationToken token)
    {
        var endpoint = config["LocalChat:Endpoint"];
        if (string.IsNullOrWhiteSpace(endpoint)) return null;
        var messages = new List<object> { new { role = "system", content =
            "Trả lời bằng tiếng Việt, trực tiếp câu hỏi mới nhất, ngắn gọn và cụ thể. Có thể trả lời kiến thức phổ thông. " +
            "Khi so sánh, nêu khác biệt và giải thích trường hợp nên chọn mỗi bên. Chỉ báo giá, tồn kho và thông số sản phẩm cửa hàng từ dữ liệu cung cấp. " +
            "Nếu thiếu dữ kiện để kết luận, nói rõ thiếu gì. Không tự tạo cấu hình hoặc cam kết FPS. /no_think" } };
        var context = new {
            cauHoiTruoc = history.TakeLast(2), traLoiTruoc = lastAnswer?[..Math.Min(lastAnswer.Length, 900)],
            cauHinhTruoc = previous.Select(p => p.Name),
            danhMucLienQuan = matches.Take(3).DistinctBy(p => p.Id).Select(p =>
                new { p.Name, giaVND = p.Price, thongSo = CatalogMapper.Read(p).Specs.Take(3) })
        };
        messages.Add(new { role = "user", content = "Ngữ cảnh tham khảo: " +
            JsonSerializer.Serialize(context, new JsonSerializerOptions { Encoder = System.Text.Encodings.Web.JavaScriptEncoder.UnsafeRelaxedJsonEscaping }) +
            "\nCâu hỏi cần trả lời: " + question });
        try
        {
            using var response = await Client.PostAsJsonAsync(endpoint, new { model = "nova-chat", messages, temperature = 0.2,
                max_tokens = 350, chat_template_kwargs = new { enable_thinking = false } }, token);
            if (!response.IsSuccessStatusCode) return null;
            using var doc = JsonDocument.Parse(await response.Content.ReadAsStringAsync(token));
            var answer = doc.RootElement.GetProperty("choices")[0].GetProperty("message").GetProperty("content").GetString()?.Trim();
            return string.IsNullOrWhiteSpace(answer) ? null : answer;
        }
        catch (Exception ex) when (!token.IsCancellationRequested && ex is HttpRequestException or TaskCanceledException or JsonException or KeyNotFoundException or InvalidOperationException or IndexOutOfRangeException)
        {
            return null;
        }
    }
}
