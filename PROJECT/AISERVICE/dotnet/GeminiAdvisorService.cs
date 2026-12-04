using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Serialization;

namespace NovaPc.Api.Services;

public sealed record GeminiOptimizationSuggestion(
    string Slot,
    string CurrentPart,
    string SuggestedChange,
    string Reason,
    long EstimatedDeltaVnd);

public sealed record GeminiUseCaseFit(
    string Gaming,
    string Graphics,
    string Office,
    string Ai);

public sealed record GeminiBuildReviewDto(
    int OverallScore,
    string Summary,
    string BottleneckAnalysis,
    IReadOnlyList<GeminiOptimizationSuggestion> OptimizationSuggestions,
    GeminiUseCaseFit UseCaseFit,
    string Provider,
    bool FallbackUsed,
    string? FallbackNotice);

public static class GeminiAdvisorService
{
    private static readonly JsonSerializerOptions JsonOpts = new(JsonSerializerDefaults.Web)
    {
        PropertyNameCaseInsensitive = true,
        DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull,
    };

    public static async Task<GeminiBuildReviewDto> ReviewBuildAsync(
        IReadOnlyList<BuildPartInput> parts,
        FourLayerCompatibilityReport report,
        string useCase,
        string targetResolution,
        IConfiguration configuration,
        CancellationToken cancellationToken)
    {
        var apiKey = configuration["Gemini:ApiKey"] ?? Environment.GetEnvironmentVariable("GEMINI_API_KEY");
        if (string.IsNullOrWhiteSpace(apiKey))
        {
            return BuildDeterministicFallback(
                parts,
                report,
                useCase,
                targetResolution,
                "Chưa cấu hình GEMINI_API_KEY phía máy chủ — hiển thị phân tích kỹ thuật chuẩn từ 4-Layer Engine.");
        }

        try
        {
            using var http = new HttpClient { Timeout = TimeSpan.FromSeconds(15) };
            var model = configuration["Gemini:Model"] ?? "gemini-3.5-flash-lite";
            var endpoint = $"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent";

            var partsSummary = string.Join("\n", parts.Select(p =>
                $"- {p.Slot}: {p.Name} | Giá: {p.Price:N0}₫ | SL: {p.Quantity} | Socket: {p.Socket ?? "N/A"} | RAM: {p.RamType ?? "N/A"} | TDP/W: {p.Wattage?.ToString() ?? "N/A"}"));
            var layerSummary = string.Join("\n", report.Layers.Select(l =>
                $"- {l.Name} [{l.Status}]: {string.Join("; ", l.Findings.Select(f => f.Message))}"));

            var payload = new
            {
                systemInstruction = new
                {
                    parts = new[]
                    {
                        new
                        {
                            text = "Bạn là kỹ sư phần cứng PC chuyên nghiệp của PCSTORE.VN. Chỉ phân tích dựa trên đúng danh sách linh kiện và kết quả 4-Layer Compatibility Engine được cung cấp, KHÔNG bịa thông số. Trả lời hoàn toàn bằng tiếng Việt, ngắn gọn, thực tế và tuân thủ đúng JSON Schema."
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
                                text = $"Nhu cầu sử dụng: {useCase} | Độ phân giải mục tiêu: {targetResolution}\n" +
                                       $"Công suất ước tính: {report.EstimatedWattage}W (PSU khuyến nghị >= {report.RecommendedPsuWatt}W)\n" +
                                       $"Danh sách linh kiện:\n{partsSummary}\n\nKết quả 4-Layer Engine ({report.OverallStatus}):\n{layerSummary}"
                            }
                        }
                    }
                },
                generationConfig = new
                {
                    temperature = 0.25,
                    responseMimeType = "application/json",
                    responseSchema = new
                    {
                        type = "OBJECT",
                        required = new[] { "overallScore", "summary", "bottleneckAnalysis", "optimizationSuggestions", "useCaseFit" },
                        properties = new
                        {
                            overallScore = new { type = "INTEGER" },
                            summary = new { type = "STRING" },
                            bottleneckAnalysis = new { type = "STRING" },
                            optimizationSuggestions = new
                            {
                                type = "ARRAY",
                                items = new
                                {
                                    type = "OBJECT",
                                    required = new[] { "slot", "currentPart", "suggestedChange", "reason", "estimatedDeltaVnd" },
                                    properties = new
                                    {
                                        slot = new { type = "STRING" },
                                        currentPart = new { type = "STRING" },
                                        suggestedChange = new { type = "STRING" },
                                        reason = new { type = "STRING" },
                                        estimatedDeltaVnd = new { type = "INTEGER" },
                                    }
                                }
                            },
                            useCaseFit = new
                            {
                                type = "OBJECT",
                                required = new[] { "gaming", "graphics", "office", "ai" },
                                properties = new
                                {
                                    gaming = new { type = "STRING" },
                                    graphics = new { type = "STRING" },
                                    office = new { type = "STRING" },
                                    ai = new { type = "STRING" },
                                }
                            }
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
                var statusMsg = (int)response.StatusCode == 429
                    ? "Gemini API đang chạm giới hạn tốc độ (429) — đã chuyển sang chế độ phân tích dự phòng."
                    : $"Gemini API phản hồi mã {(int)response.StatusCode} — đã chuyển sang chế độ phân tích dự phòng.";
                return BuildDeterministicFallback(parts, report, useCase, targetResolution, statusMsg);
            }

            var rawJson = await response.Content.ReadAsStringAsync(cancellationToken);
            using var doc = JsonDocument.Parse(rawJson);
            var text = doc.RootElement
                .GetProperty("candidates")[0]
                .GetProperty("content")
                .GetProperty("parts")[0]
                .GetProperty("text")
                .GetString();

            if (string.IsNullOrWhiteSpace(text))
            {
                return BuildDeterministicFallback(parts, report, useCase, targetResolution, "Gemini API không trả nội dung hợp lệ — hiển thị phân tích dự phòng.");
            }

            var parsed = JsonSerializer.Deserialize<GeminiRawReview>(text, JsonOpts);
            if (parsed is null)
            {
                return BuildDeterministicFallback(parts, report, useCase, targetResolution, "Không thể giải mã phản hồi JSON từ Gemini — hiển thị phân tích dự phòng.");
            }

            return new GeminiBuildReviewDto(
                Math.Clamp(parsed.OverallScore, 1, 10),
                parsed.Summary ?? "Cấu hình đã được đánh giá bởi Gemini AI.",
                parsed.BottleneckAnalysis ?? "Tỷ lệ CPU/GPU ổn định.",
                parsed.OptimizationSuggestions ?? [],
                parsed.UseCaseFit ?? new GeminiUseCaseFit("Tốt", "Khá", "Rất tốt", "Cơ bản"),
                $"Gemini API ({model})",
                false,
                null);
        }
        catch (TaskCanceledException)
        {
            return BuildDeterministicFallback(parts, report, useCase, targetResolution, "Gemini API quá thời gian phản hồi (timeout) — giữ nguyên kết quả 4-Layer Engine.");
        }
        catch (Exception)
        {
            return BuildDeterministicFallback(parts, report, useCase, targetResolution, "Không thể kết nối Gemini API — hiển thị phân tích kỹ thuật dự phòng.");
        }
    }

    private static GeminiBuildReviewDto BuildDeterministicFallback(
        IReadOnlyList<BuildPartInput> parts,
        FourLayerCompatibilityReport report,
        string useCase,
        string targetResolution,
        string fallbackNotice)
    {
        var errorCount = report.Layers.Count(l => l.Status == "ERROR");
        var warnCount = report.Layers.Count(l => l.Status == "WARNING");
        var score = Math.Clamp(10 - errorCount * 3 - warnCount - (report.MissingRequiredSlots.Count > 0 ? 1 : 0), 3, 9);
        var hasVga = parts.Any(p => p.Slot.Contains("VGA", StringComparison.OrdinalIgnoreCase) || p.Slot.Contains("GPU", StringComparison.OrdinalIgnoreCase));
        var totalCost = parts.Sum(p => p.Price * Math.Max(1, p.Quantity));

        var suggestions = new List<GeminiOptimizationSuggestion>();
        foreach (var layer in report.Layers)
        {
            foreach (var finding in layer.Findings.Where(f => f.Severity is "ERROR" or "WARNING"))
            {
                suggestions.Add(new GeminiOptimizationSuggestion(
                    $"Layer {layer.Layer}",
                    finding.Code,
                    finding.Suggestion ?? "Điều chỉnh linh kiện tương thích theo khuyến nghị 4-Layer Engine.",
                    finding.Message,
                    0));
            }
        }
        if (suggestions.Count == 0 && totalCost > 0)
        {
            suggestions.Add(new GeminiOptimizationSuggestion(
                "Tối ưu tổng thể",
                "Cấu hình hiện tại",
                "Giữ nguyên cấu hình và bật XMP/EXPO trong BIOS sau khi lắp đặt",
                "Toàn bộ 4 lớp kiểm tra tương thích đều đạt chuẩn PASS.",
                0));
        }

        var summary = errorCount > 0
            ? $"Cấu hình có {errorCount} xung đột nghiêm trọng ở 4-Layer Engine cần xử lý trước khi lắp ráp. Tổng chi phí hiện tại {totalCost:N0}₫."
            : warnCount > 0
                ? $"Cấu hình tương thích cơ bản ({score}/10) cho nhu cầu {useCase}, có {warnCount} lưu ý tối ưu về nguồn/hiệu năng."
                : $"Cấu hình cân đối tốt ({score}/10) cho nhu cầu {useCase} ở độ phân giải {targetResolution}, đạt chuẩn tương thích cả 4 lớp.";

        var bottleneck = report.Layers.FirstOrDefault(l => l.Layer == 4)?.Findings.FirstOrDefault()?.Message
            ?? $"Ước tính công suất {report.EstimatedWattage}W, khuyến nghị PSU ≥ {report.RecommendedPsuWatt}W.";

        var fit = hasVga
            ? new GeminiUseCaseFit("Rất tốt (Full HD / 2K mượt)", "Tốt (Premiere, Blender, 3D)", "Dư dả", "Khá (CUDA/AI cục bộ nhẹ)")
            : new GeminiUseCaseFit("Cơ bản (eSports nhẹ)", "Cơ bản (Photoshop 2D)", "Rất tốt (Đa nhiệm mượt)", "Chưa phù hợp (thiếu VGA rời)");

        return new GeminiBuildReviewDto(
            score,
            summary,
            bottleneck,
            suggestions.Take(4).ToList(),
            fit,
            "4-Layer Hardware Advisor (Fallback)",
            true,
            fallbackNotice);
    }

    private sealed class GeminiRawReview
    {
        public int OverallScore { get; set; }
        public string? Summary { get; set; }
        public string? BottleneckAnalysis { get; set; }
        public List<GeminiOptimizationSuggestion>? OptimizationSuggestions { get; set; }
        public GeminiUseCaseFit? UseCaseFit { get; set; }
    }
}
