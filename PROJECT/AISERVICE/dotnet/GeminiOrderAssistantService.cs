using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Serialization;
using NovaPc.Api.Contracts;

namespace NovaPc.Api.Services;

public sealed record GeminiOrderTriageDto(
    string CustomerNoteSummary,
    string RiskLevel, // "LOW" | "MEDIUM" | "HIGH"
    string RiskReason,
    string RecommendedNextStep,
    string SuggestedCustomerMessage,
    string Provider,
    bool FallbackUsed,
    string? FallbackNotice);

public static class GeminiOrderAssistantService
{
    private static readonly JsonSerializerOptions JsonOpts = new(JsonSerializerDefaults.Web)
    {
        PropertyNameCaseInsensitive = true,
        DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull,
    };

    public static async Task<GeminiOrderTriageDto> TriageOrderAsync(
        StaffOrderDto order,
        IConfiguration configuration,
        CancellationToken cancellationToken)
    {
        var apiKey = configuration["Gemini:ApiKey"] ?? Environment.GetEnvironmentVariable("GEMINI_API_KEY");
        if (string.IsNullOrWhiteSpace(apiKey))
        {
            return BuildFallbackTriage(
                order,
                "Chưa cấu hình GEMINI_API_KEY phía máy chủ — hiển thị kết quả phân loại & gợi ý vận hành chuẩn từ Order Workflow Engine.");
        }

        try
        {
            using var http = new HttpClient { Timeout = TimeSpan.FromSeconds(15) };
            var model = configuration["Gemini:Model"] ?? "gemini-3.5-flash-lite";
            var endpoint = $"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent";

            var itemsText = string.Join("\n", order.Items.Select(i =>
                $"- {i.ProductName} (SKU: {i.Sku}) | SL: {i.Quantity} | Đơn giá: {i.UnitPrice:N0}₫ | Tồn kho hiện tại: {i.InStock}"));

            var payload = new
            {
                systemInstruction = new
                {
                    parts = new[]
                    {
                        new
                        {
                            text = "Bạn là trợ lý vận hành và xử lý đơn hàng chuyên nghiệp của PCSTORE.VN. Chỉ phân tích dựa trên dữ liệu đơn hàng được cung cấp, KHÔNG tự bịa mã vận đơn, tồn kho hay chính sách không có trong dữ liệu. Trả lời bằng tiếng Việt ngắn gọn, rõ ràng theo đúng JSON Schema."
                        }
                    }
                },
                contents = new[]
                {
                    new
                    {
                        role = "user",
                        parts = new[]
                        {
                            new
                            {
                                text = $"Mã đơn: {order.OrderCode} | Trạng thái: {order.Status}\n" +
                                       $"Khách hàng: {order.CustomerName} | SĐT: {order.Phone}\n" +
                                       $"Địa chỉ: {order.Address}\n" +
                                       $"Thanh toán: {order.PaymentMethod} | Tổng tiền: {order.Total:N0}₫\n" +
                                       $"Ghi chú khách: {(string.IsNullOrWhiteSpace(order.Note) ? "Không có ghi chú" : order.Note)}\n" +
                                       $"Danh sách sản phẩm:\n{itemsText}"
                            }
                        }
                    }
                },
                generationConfig = new
                {
                    temperature = 0.2,
                    responseMimeType = "application/json",
                    responseSchema = new
                    {
                        type = "OBJECT",
                        required = new[] { "customerNoteSummary", "riskLevel", "riskReason", "recommendedNextStep", "suggestedCustomerMessage" },
                        properties = new
                        {
                            customerNoteSummary = new { type = "STRING" },
                            riskLevel = new { type = "STRING", @enum = new[] { "LOW", "MEDIUM", "HIGH" } },
                            riskReason = new { type = "STRING" },
                            recommendedNextStep = new { type = "STRING" },
                            suggestedCustomerMessage = new { type = "STRING" },
                        }
                    }
                }
            };

            using var reqMsg = new HttpRequestMessage(HttpMethod.Post, endpoint);
            reqMsg.Headers.Add("x-goog-api-key", apiKey);
            reqMsg.Content = JsonContent.Create(payload, options: JsonOpts);
            using var response = await http.SendAsync(reqMsg, cancellationToken);
            if (!response.IsSuccessStatusCode)
            {
                var msg = (int)response.StatusCode == 429
                    ? "Gemini API tạm chạm giới hạn (429) — đã chuyển sang bộ phân loại vận hành dự phòng."
                    : $"Gemini API phản hồi mã {(int)response.StatusCode} — đã chuyển sang bộ phân loại vận hành dự phòng.";
                return BuildFallbackTriage(order, msg);
            }

            var raw = await response.Content.ReadAsStringAsync(cancellationToken);
            using var doc = JsonDocument.Parse(raw);
            var text = doc.RootElement
                .GetProperty("candidates")[0]
                .GetProperty("content")
                .GetProperty("parts")[0]
                .GetProperty("text")
                .GetString();

            var parsed = string.IsNullOrWhiteSpace(text) ? null : JsonSerializer.Deserialize<RawTriage>(text, JsonOpts);
            if (parsed is null)
            {
                return BuildFallbackTriage(order, "Không thể đọc JSON từ Gemini API — sử dụng bộ phân loại dự phòng.");
            }

            var normalizedRisk = parsed.RiskLevel?.ToUpperInvariant() is "HIGH" or "MEDIUM" or "LOW"
                ? parsed.RiskLevel.ToUpperInvariant()
                : "LOW";

            return new GeminiOrderTriageDto(
                parsed.CustomerNoteSummary ?? "Không có yêu cầu đặc biệt.",
                normalizedRisk,
                parsed.RiskReason ?? "Đơn hàng thông thường.",
                parsed.RecommendedNextStep ?? "Xác nhận thông tin và chuyển bước tiếp theo.",
                parsed.SuggestedCustomerMessage ?? $"Chào anh/chị {order.CustomerName}, đơn hàng {order.OrderCode} đang được PCSTORE xử lý.",
                $"Gemini API ({model})",
                false,
                null);
        }
        catch (TaskCanceledException)
        {
            return BuildFallbackTriage(order, "Gemini API quá thời gian phản hồi (timeout) — đơn hàng vẫn xử lý bình thường bằng quy trình chuẩn.");
        }
        catch (Exception)
        {
            return BuildFallbackTriage(order, "Không thể kết nối Gemini API — hiển thị gợi ý xử lý từ quy tắc nghiệp vụ chuẩn.");
        }
    }

    private static GeminiOrderTriageDto BuildFallbackTriage(StaffOrderDto order, string fallbackNotice)
    {
        var isCod = (order.PaymentMethod ?? "").Contains("COD", StringComparison.OrdinalIgnoreCase);
        var hasLowStock = order.Items.Any(i => i.InStock < 3);
        var hasAssemblyNote = !string.IsNullOrWhiteSpace(order.Note)
            && (order.Note.Contains("lắp", StringComparison.OrdinalIgnoreCase)
                || order.Note.Contains("cài", StringComparison.OrdinalIgnoreCase)
                || order.Note.Contains("gấp", StringComparison.OrdinalIgnoreCase));

        string riskLevel;
        string riskReason;
        if (order.Total >= 30_000_000 && isCod)
        {
            riskLevel = "HIGH";
            riskReason = "Đơn giá trị cao (≥ 30 triệu) thanh toán COD — cần gọi điện xác nhận chắc chắn và xem xét đặt cọc trước khi xuất kho.";
        }
        else if (hasLowStock || hasAssemblyNote || order.Total >= 20_000_000)
        {
            riskLevel = "MEDIUM";
            riskReason = hasLowStock
                ? "Có linh kiện trong đơn sắp hết tồn kho (< 3 sản phẩm), cần giữ hàng ngay."
                : hasAssemblyNote
                    ? "Khách có yêu cầu lắp ráp/cài đặt hoặc giao gấp trong ghi chú."
                    : "Đơn giá trị trên 20 triệu, cần kiểm tra kỹ serial & tem bảo hành trước khi đóng gói.";
        }
        else
        {
            riskLevel = "LOW";
            riskReason = "Thông tin nhận hàng rõ ràng, tồn kho ổn định, có thể xử lý theo luồng tiêu chuẩn.";
        }

        var noteSummary = string.IsNullOrWhiteSpace(order.Note)
            ? "Khách không để lại ghi chú đặc biệt."
            : $"Yêu cầu khách ghi chú: \"{order.Note}\"";

        var nextStep = order.Status switch
        {
            "Chờ xác nhận" => isCod && order.Total >= 20_000_000
                ? "Gọi xác nhận SĐT & địa chỉ với khách, sau đó bấm 'Xác nhận đơn' để giữ kho."
                : "Kiểm tra nhanh tồn kho các mã SKU và bấm 'Xác nhận đơn' chuyển sang đóng gói.",
            "Đang xử lý" => "Hoàn tất dán tem bảo hành, in phiếu giao hàng và bấm 'Chuyển giao vận chuyển'.",
            "Đang giao" => "Theo dõi hành trình giao hàng và xác nhận hoàn thành khi khách nhận đủ kiện.",
            _ => "Đơn hàng đã ở trạng thái kết thúc, lưu trữ hồ sơ đối soát.",
        };

        var customerMsg = order.Status switch
        {
            "Chờ xác nhận" => $"Chào anh/chị {order.CustomerName}, PCSTORE.VN đã tiếp nhận đơn hàng {order.OrderCode} (tổng {order.Total:N0}₫). Shop xin xác nhận lại địa chỉ giao hàng tại {order.Address} để tiến hành xuất kho ngay hôm nay ạ!",
            "Đang xử lý" => $"Chào anh/chị {order.CustomerName}, đơn hàng {order.OrderCode} đã được PCSTORE xác nhận và đang kiểm tra linh kiện / đóng gói cẩn thận. Shop sẽ gửi mã vận đơn ngay khi bàn giao cho đơn vị vận chuyển ạ.",
            "Đang giao" => $"Chào anh/chị {order.CustomerName}, đơn hàng {order.OrderCode} đã được bàn giao cho đơn vị vận chuyển. Anh/chị vui lòng để ý điện thoại nhận hàng và kiểm tra tem niêm phong khi nhận nhé!",
            _ => $"Chào anh/chị {order.CustomerName}, cảm ơn anh/chị đã tin tưởng mua sắm tại PCSTORE.VN (đơn {order.OrderCode}). Nếu cần hỗ trợ kỹ thuật hoặc bảo hành, anh/chị nhắn shop bất cứ lúc nào ạ!",
        };

        return new GeminiOrderTriageDto(
            noteSummary,
            riskLevel,
            riskReason,
            nextStep,
            customerMsg,
            "Order Workflow Advisor (Fallback)",
            true,
            fallbackNotice);
    }

    private sealed class RawTriage
    {
        public string? CustomerNoteSummary { get; set; }
        public string? RiskLevel { get; set; }
        public string? RiskReason { get; set; }
        public string? RecommendedNextStep { get; set; }
        public string? SuggestedCustomerMessage { get; set; }
    }
}
