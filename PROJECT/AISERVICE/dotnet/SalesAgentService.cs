using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Caching.Memory;
using NovaPc.Api.Contracts;
using NovaPc.Api.Data;
using NovaPc.Api.Models;

namespace NovaPc.Api.Services;

public sealed record AiStreamConsultRequest(
    string? PromptText,
    string? SessionId = null,
    IReadOnlyList<string>? RecentMessages = null,
    IReadOnlyList<string>? PreviousProductIds = null,
    IReadOnlyList<string>? CartProductIds = null,
    string? LastAnswer = null);

public sealed record AgentOrderCardDto(
    string OrderId,
    string ShortCode,
    string Status,
    string StatusLabel,
    long TotalAmount,
    string PaymentMethod,
    string CreatedAt,
    int ItemCount,
    string? TrackingCode);

public sealed record SalesAgentResult(
    string Reply,
    AiConsultOutcome? BuildOutcome,
    IReadOnlyList<ProductDto> FoundProducts,
    IReadOnlyList<ProductDto> CartAddedProducts,
    AgentOrderCardDto? OrderCard,
    IReadOnlyList<string> ToolsUsed);

public static class SalesAgentService
{
    private sealed record SessionTurn(string Role, string Text);

    private static readonly HttpClient Client = new() { Timeout = TimeSpan.FromSeconds(45) };
    private static readonly JsonSerializerOptions JsonOpts = new(JsonSerializerDefaults.Web);
    private static readonly MemoryCache SessionCache = new(new MemoryCacheOptions { SizeLimit = 500 });
    public static readonly MemoryCache SharedCatalogCache = new(new MemoryCacheOptions { SizeLimit = 2 });

    private static List<SessionTurn> GetOrCreateSession(string sessionKey)
    {
        return SessionCache.GetOrCreate(sessionKey, entry =>
        {
            entry.SlidingExpiration = TimeSpan.FromMinutes(30);
            entry.AbsoluteExpirationRelativeToNow = TimeSpan.FromHours(4);
            entry.Size = 1;
            return new List<SessionTurn>();
        })!;
    }

    private const string SystemInstruction = """
        Bạn là AI Sales Agent — Chuyên gia tư vấn phần cứng PC của hệ thống PCSTORE.VN.
        Phong cách: Thân thiện, ngắn gọn, chuyên nghiệp, trả lời tiếng Việt dễ hiểu.

        NGUYÊN TẮC BẮT BUỘC:
        1. KHÔNG BAO GIỜ tự bịa tên sản phẩm, giá bán, tồn kho hay trạng thái đơn hàng. Bắt buộc gọi Tool:
           - `search_products`: Khi khách hỏi tìm linh kiện, xem giá, lọc theo hãng/tầm giá/socket/RAM.
           - `get_product_detail`: Khi khách hỏi chi tiết 1 sản phẩm cụ thể, tồn kho hoặc khuyến mãi.
           - `check_pc_compatibility`: Khi khách hỏi các linh kiện có tương thích không (Socket, RAM, PSU, Case/VGA).
           - `add_to_cart`: Khi khách yêu cầu thêm sản phẩm (hoặc các linh kiện đã chọn) vào giỏ hàng.
           - `check_order_status`: Khi khách hỏi tình trạng/tiến độ đơn hàng.
        2. Khi khách hỏi quá chung chung (VD: "muốn mua PC", "tư vấn máy tính") mà chưa rõ nhu cầu, hãy hỏi ngắn gọn 2–3 ý quan trọng: ngân sách dự kiến, mục đích (game/phần mềm nào) và sở thích (màu trắng/đen, RGB, có cần màn hình không).
        3. Tham khảo `cartContext` (giỏ hàng hiện tại của khách) nếu có để tư vấn linh kiện tương thích với đồ khách đang chọn.
        4. Khi trả lời về sản phẩm từ Tool, nêu ngắn gọn điểm nổi bật & giá VNĐ thật; giao diện sẽ tự hiển thị Product Card có ảnh và nút thêm vào giỏ ngay bên dưới câu trả lời của bạn.
        """;

    private static readonly object[] ToolDeclarations =
    [
        new
        {
            functionDeclarations = new object[]
            {
                new
                {
                    name = "search_products",
                    description = "Tìm kiếm linh kiện PC đang mở bán và còn hàng trong kho PostgreSQL theo danh mục, từ khóa, thương hiệu, tầm giá VNĐ, socket hoặc chuẩn RAM.",
                    parameters = new
                    {
                        type = "OBJECT",
                        properties = new Dictionary<string, object>
                        {
                            ["category"] = new { type = "STRING", description = "Danh mục: CPU, Mainboard, RAM, Card màn hình, SSD, Nguồn, Vỏ Case, Tản nhiệt CPU, Màn hình, Laptop, Gaming Gear, PC Gaming" },
                            ["keyword"] = new { type = "STRING", description = "Từ khóa model/tên sản phẩm, VD: RTX 4060, i5-14600KF, B760, 990 PRO" },
                            ["brand"] = new { type = "STRING", description = "Thương hiệu, VD: ASUS, MSI, Gigabyte, Intel, AMD, Corsair, Samsung" },
                            ["minPrice"] = new { type = "NUMBER", description = "Giá tối thiểu (VNĐ)" },
                            ["maxPrice"] = new { type = "NUMBER", description = "Giá tối đa (VNĐ)" },
                            ["socket"] = new { type = "STRING", description = "Socket CPU/Mainboard, VD: LGA1700, LGA1851, AM5, AM4" },
                            ["ramType"] = new { type = "STRING", description = "Chuẩn RAM: DDR4 hoặc DDR5" },
                            ["limit"] = new { type = "INTEGER", description = "Số sản phẩm tối đa trả về (1 đến 6, mặc định 4)" }
                        }
                    }
                },
                new
                {
                    name = "get_product_detail",
                    description = "Lấy thông tin chi tiết, giá thực tế, tồn kho, thông số kỹ thuật và mã khuyến mãi đang áp dụng của một sản phẩm.",
                    parameters = new
                    {
                        type = "OBJECT",
                        properties = new Dictionary<string, object>
                        {
                            ["productSlugOrName"] = new { type = "STRING", description = "Slug hoặc tên sản phẩm cần tra cứu" }
                        },
                        required = new[] { "productSlugOrName" }
                    }
                },
                new
                {
                    name = "check_pc_compatibility",
                    description = "Kiểm tra tương thích phần cứng 4 lớp (Socket CPU-Main-Cooler, chuẩn RAM DDR4/DDR5, công suất PSU so với tổng TDP, kích thước Case-Main-VGA) cho danh sách linh kiện.",
                    parameters = new
                    {
                        type = "OBJECT",
                        properties = new Dictionary<string, object>
                        {
                            ["productSlugs"] = new
                            {
                                type = "ARRAY",
                                items = new { type = "STRING" },
                                description = "Danh sách slug (hoặc tên) các linh kiện cần kiểm tra tương thích"
                            }
                        },
                        required = new[] { "productSlugs" }
                    }
                },
                new
                {
                    name = "add_to_cart",
                    description = "Thêm 1 sản phẩm hoặc nhiều linh kiện vào giỏ hàng của khách (Backend tự kiểm tra tồn kho và tính giá từ DB).",
                    parameters = new
                    {
                        type = "OBJECT",
                        properties = new Dictionary<string, object>
                        {
                            ["productSlugs"] = new
                            {
                                type = "ARRAY",
                                items = new { type = "STRING" },
                                description = "Danh sách slug (hoặc tên) sản phẩm cần thêm vào giỏ"
                            }
                        },
                        required = new[] { "productSlugs" }
                    }
                },
                new
                {
                    name = "check_order_status",
                    description = "Tra cứu trạng thái đơn hàng của khách hàng đang đăng nhập theo mã đơn (hoặc đơn gần nhất nếu không truyền mã).",
                    parameters = new
                    {
                        type = "OBJECT",
                        properties = new Dictionary<string, object>
                        {
                            ["orderCode"] = new { type = "STRING", description = "Mã đơn hàng (VD: 6 ký tự đầu hoặc GUID). Bỏ trống để xem đơn gần nhất." }
                        }
                    }
                }
            }
        }
    ];

    public static async Task<SalesAgentResult> RunAsync(
        string prompt,
        string sessionId,
        Guid? userId,
        List<Product> catalog,
        IReadOnlyList<string> recentMessages,
        IReadOnlyList<string> previousProductIds,
        IReadOnlyList<string> clientCartProductIds,
        string? lastAnswer,
        ApplicationDbContext db,
        IConfiguration config,
        Func<string, string, Task> emitEvent,
        CancellationToken ct)
    {
        var budget = AiConsultantService.BuilderBudget(long.MaxValue, prompt);
        var toolsUsed = new List<string>();
        var foundProducts = new List<ProductDto>();
        var cartAddedProducts = new List<ProductDto>();
        AgentOrderCardDto? orderCard = null;

        var previous = catalog.Where(p => previousProductIds.Take(9).Contains(p.Slug)).ToList();
        var explanation = CatalogConversation.ExplainSelection(prompt, previous, lastAnswer);
        string? direct = explanation;
        if (direct is null && BuildPreferences.Fold(prompt).Contains("so sanh"))
            direct = CatalogConversation.OfflineAnswer(prompt, catalog, previous);
        if (direct is not null)
        {
            await StreamChunks(direct, emitEvent);
            RecordTurn(sessionId, prompt, direct);
            return new SalesAgentResult(direct, null, [], [], null, []);
        }

        async Task<string> FallbackAnswer()
        {
            var answer = CatalogConversation.OfflineAnswer(prompt, catalog, previous);
            if (answer is not null) return answer;
            var ids = await CatalogRetrieval.FindAsync(db, prompt, ct);
            var matches = ids.Join(catalog, id => id, p => p.Id, (_, p) => p)
                .Where(p => p.Price <= budget).Take(4).ToArray();
            var localAnswer = await LocalChat.Answer(prompt, recentMessages.ToArray(), lastAnswer, matches, previous, config, ct);
            if (!string.IsNullOrWhiteSpace(localAnswer)) return localAnswer;
            var products = matches.DistinctBy(product => product.Id).Take(3).ToArray();
            if (products.Length > 0)
            {
                var choices = products.Select(product =>
                    $"{product.Name} — {product.Price:N0} ₫. {string.Join(", ", CatalogMapper.Read(product).Specs.Take(2))}");
                return "Mình tìm thấy một số sản phẩm liên quan trong danh mục: " + string.Join("\n", choices) +
                    "\nBạn muốn mình so sánh hoặc kiểm tra thông số mẫu nào?";
            }
            return "Mình chưa có đủ dữ liệu để kết luận câu này. Mình có thể tra giá, tồn kho, thông số, so sánh linh kiện và tư vấn cấu hình từ danh mục PCSTORE; bạn hãy nêu tên sản phẩm hoặc nhu cầu cụ thể nhé.";
        }

        // 1. Gather hidden cart context (DB cart if logged in + client cart IDs)
        var cartSlugs = new HashSet<string>(clientCartProductIds ?? [], StringComparer.OrdinalIgnoreCase);
        if (userId.HasValue)
        {
            var dbCartSlugs = await db.CartItems.AsNoTracking()
                .Where(ci => ci.Cart.UserId == userId.Value)
                .Select(ci => ci.Product.Slug)
                .ToListAsync(ct);
            foreach (var s in dbCartSlugs) cartSlugs.Add(s);
        }
        var cartContextSummary = catalog
            .Where(p => cartSlugs.Contains(p.Slug))
            .Select(p => $"{p.Name} (slug: {p.Slug}, giá: {p.Price:N0}đ)")
            .Take(10)
            .ToArray();

        // 2. If explicit PC build request, preserve the deterministic 4-Layer PC Builder Widget!
        if (AiConsultantService.IsBuildTurn(prompt, recentMessages))
        {
            await emitEvent("status", JsonSerializer.Serialize(new { text = "Đang tối ưu cấu hình & kiểm tra tương thích 4 lớp..." }, JsonOpts));
            var relevant = await CatalogRetrieval.FindAsync(db, prompt, ct);
            var buildOutcome = AiConsultantService.Consult(prompt, catalog, recentMessages, null, relevant);
            if (buildOutcome.SelectedProducts.Count > 0)
            {
                await StreamChunks(buildOutcome.Reply, emitEvent);
                RecordTurn(sessionId, prompt, buildOutcome.Reply);
                return new SalesAgentResult(buildOutcome.Reply, buildOutcome, [], [], null, ["pc_builder_4layer"]);
            }

            var foldedPrompt = BuildPreferences.Fold(prompt);
            if (budget != long.MaxValue && (foldedPrompt.Contains("van phong") || foldedPrompt.Contains("office")))
            {
                var officePc = catalog
                    .Where(p => p.IsAvailable() && p.Price <= budget
                        && BuildPreferences.Fold(p.Category?.Name ?? "") == "pc van phong")
                    .OrderBy(p => p.Price)
                    .FirstOrDefault();
                var reply = officePc is null ? buildOutcome.Reply :
                    $"PC văn phòng phù hợp ngân sách {budget:N0} ₫: {officePc.Name} — {officePc.Price:N0} ₫.";
                await StreamChunks(reply, emitEvent);
                RecordTurn(sessionId, prompt, reply);
                return new SalesAgentResult(reply, null,
                    officePc is null ? [] : [CatalogMapper.ToProductDto(officePc)], [], null, []);
            }
        }

        var apiKey = config["Gemini:ApiKey"] ?? Environment.GetEnvironmentVariable("GEMINI_API_KEY");
        var model = config["Gemini:Model"] ?? "gemini-3.5-flash-lite";
        if (string.IsNullOrWhiteSpace(apiKey))
        {
            Console.WriteLine("[SalesAgent] Gemini key is not configured; using offline catalog fallback.");
            var offline = await FallbackAnswer();
            await StreamChunks(offline, emitEvent);
            return new SalesAgentResult(offline, null, [], [], null, []);
        }

        // 3. Build conversation contents with session memory + hidden cart context
        var contents = new List<JsonObject>();
        var safeSessionKey = sessionId;
        var sessionHistory = GetOrCreateSession(safeSessionKey);
        lock (sessionHistory)
        {
            foreach (var turn in sessionHistory.TakeLast(10))
            {
                contents.Add(new JsonObject
                {
                    ["role"] = turn.Role,
                    ["parts"] = new JsonArray { new JsonObject { ["text"] = turn.Text } }
                });
            }
        }

        var contextNote = new StringBuilder();
        if (cartContextSummary.Length > 0)
            contextNote.AppendLine($"[Ngữ cảnh giỏ hàng hiện tại của khách: {string.Join("; ", cartContextSummary)}]");
        if (previousProductIds.Count > 0)
            contextNote.AppendLine($"[Linh kiện vừa nhắc trước đó: {string.Join(", ", previousProductIds.Take(8))}]");
        contextNote.AppendLine($"[Trạng thái đăng nhập: {(userId.HasValue ? "Đã đăng nhập" : "Khách vãng lai")}]");
        contextNote.Append(prompt);

        contents.Add(new JsonObject
        {
            ["role"] = "user",
            ["parts"] = new JsonArray { new JsonObject { ["text"] = contextNote.ToString() } }
        });

        try
        {
            // 4. Function Calling loop (max 4 tool rounds)
            for (var round = 0; round < 4; round++)
            {
                var body = new
                {
                    systemInstruction = new { parts = new[] { new { text = SystemInstruction } } },
                    contents,
                    tools = ToolDeclarations,
                    generationConfig = new { temperature = 0.3m, topP = 0.9m, maxOutputTokens = 1536 }
                };

                using var req = new HttpRequestMessage(
                    HttpMethod.Post,
                    $"https://generativelanguage.googleapis.com/v1beta/models/{Uri.EscapeDataString(model)}:generateContent");
                req.Headers.Add("x-goog-api-key", apiKey);
                req.Content = JsonContent.Create(body);

                using var res = await Client.SendAsync(req, ct);
                if (!res.IsSuccessStatusCode)
                {
                    var err = await res.Content.ReadAsStringAsync(ct);
                    Console.WriteLine($"[SalesAgent] Gemini HTTP {(int)res.StatusCode}: {err[..Math.Min(240, err.Length)]}");
                    break;
                }

                var rawJson = await res.Content.ReadAsStringAsync(ct);
                var root = JsonNode.Parse(rawJson);
                var candidateContent = root?["candidates"]?[0]?["content"]?.AsObject();
                var parts = candidateContent?["parts"]?.AsArray();
                if (parts is null || parts.Count == 0) break;

                var fnCalls = parts.Where(p => p?["functionCall"] is not null).ToList();
                if (fnCalls.Count == 0)
                {
                    // Final answer text ready — stream it smoothly to the UI!
                    var finalText = string.Join("", parts
                        .Where(p => p?["text"] is not null)
                        .Select(p => p!["text"]!.GetValue<string>())).Trim();
                    if (!string.IsNullOrWhiteSpace(finalText))
                    {
                        await StreamChunks(finalText, emitEvent);
                        RecordTurn(sessionId, prompt, finalText);
                        return new SalesAgentResult(
                            finalText,
                            null,
                            DedupeProducts(foundProducts),
                            DedupeProducts(cartAddedProducts),
                            orderCard,
                            toolsUsed);
                    }
                    break;
                }

                // Append model's functionCall turn verbatim
                contents.Add(candidateContent!.DeepClone().AsObject());

                // Execute all requested backend tools
                var responseParts = new JsonArray();
                foreach (var callPart in fnCalls)
                {
                    var fc = callPart!["functionCall"]!;
                    var fnName = fc["name"]?.GetValue<string>() ?? "";
                    var args = fc["args"]?.AsObject() ?? new JsonObject();
                    toolsUsed.Add(fnName);

                    await emitEvent("status", JsonSerializer.Serialize(new { text = ToolStatusLabel(fnName) }, JsonOpts));

                    var toolResult = await ExecuteToolAsync(
                        fnName, args, userId, catalog, db,
                        foundProducts, cartAddedProducts,
                        card => orderCard = card, ct);

                    responseParts.Add(new JsonObject
                    {
                        ["functionResponse"] = new JsonObject
                        {
                            ["name"] = fnName,
                            ["response"] = toolResult
                        }
                    });
                }

                contents.Add(new JsonObject
                {
                    ["role"] = "user",
                    ["parts"] = responseParts
                });
            }

            // If loop finished with tool results, stream final summary via streamGenerateContent?alt=sse
            var streamBody = new
            {
                systemInstruction = new { parts = new[] { new { text = SystemInstruction } } },
                contents,
                generationConfig = new { temperature = 0.3m, topP = 0.9m, maxOutputTokens = 1536 }
            };
            var streamed = await StreamFromGeminiAsync(model, apiKey, streamBody, emitEvent, ct);
            if (!string.IsNullOrWhiteSpace(streamed))
            {
                RecordTurn(safeSessionKey, prompt, streamed);
                return new SalesAgentResult(
                    streamed,
                    null,
                    DedupeProducts(foundProducts),
                    DedupeProducts(cartAddedProducts),
                    orderCard,
                    toolsUsed);
            }
        }
        catch (Exception ex) when (!ct.IsCancellationRequested)
        {
            Console.WriteLine($"[SalesAgent] Fallback triggered: {ex.Message}");
        }

        // Graceful fallback
        var fallback = cartAddedProducts.Count > 0 ? $"Đã thêm {cartAddedProducts.Count} sản phẩm vào giỏ hàng." : await FallbackAnswer();
        await StreamChunks(fallback, emitEvent);
        return new SalesAgentResult(fallback, null, DedupeProducts(foundProducts), DedupeProducts(cartAddedProducts), orderCard, toolsUsed);
    }

    private static async Task<string> StreamFromGeminiAsync(
        string model,
        string apiKey,
        object payload,
        Func<string, string, Task> emitEvent,
        CancellationToken ct)
    {
        using var req = new HttpRequestMessage(
            HttpMethod.Post,
            $"https://generativelanguage.googleapis.com/v1beta/models/{Uri.EscapeDataString(model)}:streamGenerateContent?alt=sse");
        req.Headers.Add("x-goog-api-key", apiKey);
        req.Content = JsonContent.Create(payload);

        using var res = await Client.SendAsync(req, HttpCompletionOption.ResponseHeadersRead, ct);
        if (!res.IsSuccessStatusCode) return "";

        var full = new StringBuilder();
        await using var stream = await res.Content.ReadAsStreamAsync(ct);
        using var reader = new StreamReader(stream);
        while (!ct.IsCancellationRequested && await reader.ReadLineAsync(ct) is { } line)
        {
            if (string.IsNullOrWhiteSpace(line) || !line.StartsWith("data:", StringComparison.OrdinalIgnoreCase)) continue;
            var jsonStr = line[5..].Trim();
            if (jsonStr == "[DONE]" || string.IsNullOrWhiteSpace(jsonStr)) continue;
            try
            {
                var node = JsonNode.Parse(jsonStr);
                var parts = node?["candidates"]?[0]?["content"]?["parts"]?.AsArray();
                if (parts is null) continue;
                foreach (var part in parts)
                {
                    var text = part?["text"]?.GetValue<string>();
                    if (!string.IsNullOrEmpty(text))
                    {
                        full.Append(text);
                        await emitEvent("delta", JsonSerializer.Serialize(new { text }, JsonOpts));
                    }
                }
            }
            catch
            {
                // skip partial SSE frame
            }
        }
        return full.ToString().Trim();
    }

    private static async Task StreamChunks(string fullText, Func<string, string, Task> emitEvent)
    {
        if (string.IsNullOrEmpty(fullText)) return;
        const int chunkSize = 24;
        for (var i = 0; i < fullText.Length; i += chunkSize)
        {
            var chunk = fullText.Substring(i, Math.Min(chunkSize, fullText.Length - i));
            await emitEvent("delta", JsonSerializer.Serialize(new { text = chunk }, JsonOpts));
            await Task.Delay(12);
        }
    }

    private static async Task<JsonObject> ExecuteToolAsync(
        string fnName,
        JsonObject args,
        Guid? userId,
        List<Product> catalog,
        ApplicationDbContext db,
        List<ProductDto> foundProducts,
        List<ProductDto> cartAddedProducts,
        Action<AgentOrderCardDto> setOrderCard,
        CancellationToken ct)
    {
        switch (fnName)
        {
            case "search_products":
            {
                var category = args["category"]?.GetValue<string>()?.Trim();
                var keyword = args["keyword"]?.GetValue<string>()?.Trim();
                var brand = args["brand"]?.GetValue<string>()?.Trim();
                var socket = args["socket"]?.GetValue<string>()?.Trim();
                var ramType = args["ramType"]?.GetValue<string>()?.Trim();
                var minPrice = TryReadDecimal(args["minPrice"]);
                var maxPrice = TryReadDecimal(args["maxPrice"]);
                var limit = Math.Clamp(TryReadInt(args["limit"]) ?? 4, 1, 6);

                IEnumerable<Product> q = catalog.Where(p => p.IsActive);
                if (!string.IsNullOrWhiteSpace(category))
                {
                    var catFold = BuildPreferences.Fold(category);
                    q = q.Where(p =>
                        BuildPreferences.Fold(p.Category?.Name ?? "").Contains(catFold) ||
                        BuildPreferences.Fold(AiConsultantService.NormalizeSlot(p)).Contains(catFold));
                }
                if (!string.IsNullOrWhiteSpace(brand))
                {
                    var bFold = BuildPreferences.Fold(brand);
                    q = q.Where(p => BuildPreferences.Fold($"{p.Brand} {p.Name}").Contains(bFold));
                }
                if (!string.IsNullOrWhiteSpace(keyword))
                {
                    var kTerms = BuildPreferences.Fold(keyword).Split(' ', StringSplitOptions.RemoveEmptyEntries);
                    q = q.Where(p =>
                    {
                        var hay = BuildPreferences.Fold($"{p.Name} {p.Brand} {p.Sku} {p.Slug}");
                        return kTerms.All(t => hay.Contains(t));
                    });
                }
                if (minPrice.HasValue) q = q.Where(p => p.Price >= minPrice.Value);
                if (maxPrice.HasValue) q = q.Where(p => p.Price <= maxPrice.Value);
                if (!string.IsNullOrWhiteSpace(socket))
                {
                    var sFold = socket.Trim().ToUpperInvariant();
                    q = q.Where(p =>
                    {
                        var d = CatalogMapper.Read(p);
                        var sock = (p.Cpu?.Socket ?? p.Mainboard?.Socket ?? d.Socket ?? "").ToUpperInvariant();
                        return sock.Contains(sFold);
                    });
                }
                if (!string.IsNullOrWhiteSpace(ramType))
                {
                    var rFold = ramType.Trim().ToUpperInvariant();
                    q = q.Where(p =>
                    {
                        var d = CatalogMapper.Read(p);
                        var rt = (p.Ram?.RamType ?? p.Mainboard?.RamType ?? d.RamType ?? p.Name).ToUpperInvariant();
                        return rt.Contains(rFold);
                    });
                }

                var matched = q.OrderByDescending(p => p.StockQuantity > 0).ThenBy(p => p.Price).Take(limit).ToList();
                var dtos = matched.Select(CatalogMapper.ToProductDto).ToList();
                foundProducts.AddRange(dtos);

                var arr = new JsonArray();
                foreach (var dto in dtos)
                {
                    arr.Add(new JsonObject
                    {
                        ["slug"] = dto.Id,
                        ["name"] = dto.Name,
                        ["category"] = dto.Category,
                        ["priceVnd"] = dto.Price,
                        ["inStock"] = dto.InStock,
                        ["socket"] = dto.Socket,
                        ["ramType"] = dto.RamType,
                        ["wattage"] = dto.Wattage,
                        ["specs"] = string.Join(", ", dto.Specs.Take(4))
                    });
                }
                return new JsonObject { ["count"] = dtos.Count, ["products"] = arr };
            }

            case "get_product_detail":
            {
                var key = args["productSlugOrName"]?.GetValue<string>()?.Trim() ?? "";
                var prod = FindProduct(catalog, key);
                if (prod is null)
                    return new JsonObject { ["found"] = false, ["message"] = $"Không tìm thấy sản phẩm khớp '{key}'." };

                var dto = CatalogMapper.ToProductDto(prod);
                foundProducts.Add(dto);
                var now = DateTimeOffset.UtcNow;
                var vouchers = await db.Vouchers.AsNoTracking()
                    .Where(v => v.IsActive && v.ExpiresAt > now)
                    .OrderByDescending(v => v.MaxDiscount)
                    .Take(3)
                    .Select(v => v.DiscountPercent > 0
                        ? $"{v.Code} (giảm {v.DiscountPercent:0}%, tối đa {v.MaxDiscount:N0}đ)"
                        : $"{v.Code} (giảm {v.MaxDiscount:N0}đ)")
                    .ToListAsync(ct);

                return new JsonObject
                {
                    ["found"] = true,
                    ["slug"] = dto.Id,
                    ["sku"] = dto.Sku,
                    ["name"] = dto.Name,
                    ["category"] = dto.Category,
                    ["priceVnd"] = dto.Price,
                    ["oldPriceVnd"] = dto.OldPrice,
                    ["inStock"] = dto.InStock,
                    ["socket"] = dto.Socket,
                    ["ramType"] = dto.RamType,
                    ["wattage"] = dto.Wattage,
                    ["specs"] = string.Join(" | ", dto.Specs),
                    ["description"] = dto.Description,
                    ["activeVouchers"] = string.Join("; ", vouchers)
                };
            }

            case "check_pc_compatibility":
            {
                if (!userId.HasValue || !await db.Users.AnyAsync(u => u.Id == userId.Value && u.IsActive && u.Role == UserRole.Customer, ct))
                    return new JsonObject { ["added"] = false, ["message"] = "Vui lòng đăng nhập tài khoản khách hàng để thêm sản phẩm vào giỏ." };
                var slugs = ReadStringArray(args["productSlugs"]);
                var matched = slugs.Select(s => FindProduct(catalog, s)).Where(p => p is not null).Cast<Product>().ToList();
                if (matched.Count < 2)
                    return new JsonObject { ["ok"] = false, ["message"] = "Cần ít nhất 2 linh kiện hợp lệ trong kho để kiểm tra tương thích." };

                var inputs = matched.Select(p =>
                {
                    var d = CatalogMapper.Read(p);
                    return new BuildPartInput(
                        AiConsultantService.NormalizeSlot(p),
                        p.Slug,
                        p.Sku,
                        p.Name,
                        CatalogMapper.DecimalToLong(p.Price),
                        Socket: p.Cpu?.Socket ?? p.Mainboard?.Socket ?? d.Socket,
                        RamType: p.Ram?.RamType ?? p.Mainboard?.RamType ?? d.RamType,
                        Wattage: p.Cpu?.TdpWatts ?? p.Gpu?.TdpWatts ?? p.Psu?.Wattage ?? d.Wattage,
                        Specs: d.Specs);
                }).ToList();

                var report = Compatibility4LayerEngine.Evaluate(inputs, "1440p");
                var findings = new JsonArray();
                foreach (var f in report.Layers.SelectMany(l => l.Findings))
                {
                    findings.Add(new JsonObject { ["severity"] = f.Severity, ["message"] = f.Message });
                }

                return new JsonObject
                {
                    ["isCompatible"] = !string.Equals(report.OverallStatus, "ERROR", StringComparison.OrdinalIgnoreCase),
                    ["overallStatus"] = report.OverallStatus,
                    ["totalPriceVnd"] = inputs.Sum(i => i.Price),
                    ["estimatedWattage"] = report.EstimatedWattage,
                    ["recommendedPsuWatt"] = report.RecommendedPsuWatt,
                    ["findings"] = findings
                };
            }

            case "add_to_cart":
            {
                var slugs = ReadStringArray(args["productSlugs"]);
                var matched = slugs.Select(s => FindProduct(catalog, s))
                    .Where(p => p is not null && p.IsActive && p.StockQuantity > 0)
                    .Cast<Product>()
                    .DistinctBy(p => p.Id)
                    .ToList();

                if (matched.Count == 0)
                    return new JsonObject { ["added"] = false, ["message"] = "Không tìm thấy sản phẩm còn hàng để thêm vào giỏ." };

                if (!userId.HasValue)
                    return new JsonObject { ["added"] = false, ["requiresLogin"] = true, ["message"] = "Vui lòng đăng nhập để thêm vào giỏ hàng." };

                if (userId.HasValue)
                {
                    await using var transaction = await db.Database.BeginTransactionAsync(ct);
                    await db.Database.ExecuteSqlInterpolatedAsync($"SELECT pg_advisory_xact_lock(hashtextextended({userId.Value.ToString()}, 1))", ct);
                    var ids = matched.Select(p => p.Id).ToArray();
                    var stock = await db.Products.Where(p => Enumerable.Contains(ids, p.Id) && p.IsActive && p.StockQuantity > 0)
                        .ToDictionaryAsync(p => p.Id, p => p.StockQuantity, ct);
                    matched.RemoveAll(p => !stock.ContainsKey(p.Id));
                    var cart = await db.Carts.Include(c => c.Items).FirstOrDefaultAsync(c => c.UserId == userId.Value, ct);
                    if (cart is null)
                    {
                        cart = new Cart { Id = Guid.NewGuid(), UserId = userId.Value, UpdatedAt = DateTimeOffset.UtcNow };
                        db.Carts.Add(cart);
                    }
                    matched.RemoveAll(p => (cart.Items.FirstOrDefault(i => i.ProductId == p.Id)?.Quantity ?? 0) >= Math.Min(99, stock[p.Id]));
                    if (matched.Count == 0)
                        return new JsonObject { ["added"] = false, ["message"] = "Đã đạt giới hạn số lượng hoặc sản phẩm vừa hết hàng." };
                    foreach (var p in matched)
                    {
                        var existing = cart.Items.FirstOrDefault(i => i.ProductId == p.Id);
                        if (existing is not null)
                        {
                            existing.Quantity = Math.Min(Math.Min(99, stock[p.Id]), existing.Quantity + 1);
                        }
                        else
                        {
                            cart.Items.Add(new CartItem
                            {
                                Id = Guid.NewGuid(),
                                CartId = cart.Id,
                                ProductId = p.Id,
                                Quantity = 1
                            });
                        }
                    }
                    cart.UpdatedAt = DateTimeOffset.UtcNow;
                    await db.SaveChangesAsync(ct);
                    await transaction.CommitAsync(ct);
                }

                var addedDtos = matched.Select(CatalogMapper.ToProductDto).ToList();
                cartAddedProducts.AddRange(addedDtos);

                return new JsonObject
                {
                    ["added"] = true,
                    ["persistedToAccount"] = userId.HasValue,
                    ["count"] = addedDtos.Count,
                    ["totalAddedVnd"] = addedDtos.Sum(x => x.Price),
                    ["items"] = string.Join(", ", addedDtos.Select(x => $"{x.Name} ({x.Price:N0}đ)"))
                };
            }

            case "check_order_status":
            {
                if (!userId.HasValue)
                    return new JsonObject { ["found"] = false, ["requiresLogin"] = true, ["message"] = "Khách hàng cần đăng nhập tài khoản để tra cứu đơn hàng cá nhân." };

                var code = (args["orderCode"]?.GetValue<string>() ?? "").Trim().Replace("#", "");
                var userOrders = await db.Orders.AsNoTracking()
                    .Include(o => o.Items)
                    .Include(o => o.Payments)
                    .Where(o => o.UserId == userId.Value)
                    .OrderByDescending(o => o.CreatedAt)
                    .Take(20)
                    .ToListAsync(ct);

                var order = string.IsNullOrWhiteSpace(code)
                    ? userOrders.FirstOrDefault()
                    : userOrders.FirstOrDefault(o =>
                        o.Id.ToString("N").StartsWith(code, StringComparison.OrdinalIgnoreCase) ||
                        o.Id.ToString().StartsWith(code, StringComparison.OrdinalIgnoreCase));

                if (order is null)
                    return new JsonObject { ["found"] = false, ["message"] = string.IsNullOrWhiteSpace(code) ? "Tài khoản chưa có đơn hàng nào." : $"Không tìm thấy đơn hàng khớp mã '{code}'." };

                var statusLabel = order.Status switch
                {
                    OrderStatus.Pending => "Chờ xác nhận",
                    OrderStatus.Processing => "Đang xử lý / Đóng gói",
                    OrderStatus.Shipping => "Đang giao hàng",
                    OrderStatus.Delivered => "Đã giao thành công",
                    OrderStatus.Cancelled => "Đã hủy",
                    OrderStatus.ReturnProcessing => "Đang xử lý đổi trả / RMA",
                    _ => order.Status.ToString()
                };

                var card = new AgentOrderCardDto(
                    order.Id.ToString(),
                    $"#DH-{order.Id.ToString("N")[..6].ToUpperInvariant()}",
                    order.Status.ToString(),
                    statusLabel,
                    CatalogMapper.DecimalToLong(order.FinalAmount > 0 ? order.FinalAmount : order.TotalAmount),
                    order.Payments.FirstOrDefault()?.PaymentMethod ?? "COD",
                    order.CreatedAt.ToLocalTime().ToString("dd/MM/yyyy HH:mm"),
                    order.Items.Sum(i => i.Quantity),
                    order.TrackingCode);
                setOrderCard(card);

                return new JsonObject
                {
                    ["found"] = true,
                    ["shortCode"] = card.ShortCode,
                    ["status"] = card.StatusLabel,
                    ["totalAmountVnd"] = card.TotalAmount,
                    ["paymentMethod"] = card.PaymentMethod,
                    ["createdAt"] = card.CreatedAt,
                    ["itemCount"] = card.ItemCount,
                    ["trackingCode"] = card.TrackingCode ?? ""
                };
            }

            default:
                return new JsonObject { ["error"] = $"Tool '{fnName}' không tồn tại." };
        }
    }

    private static Product? FindProduct(List<Product> catalog, string slugOrName)
    {
        if (string.IsNullOrWhiteSpace(slugOrName)) return null;
        var exact = catalog.FirstOrDefault(p =>
            p.Slug.Equals(slugOrName, StringComparison.OrdinalIgnoreCase) ||
            p.Sku.Equals(slugOrName, StringComparison.OrdinalIgnoreCase));
        if (exact is not null) return exact;

        var terms = BuildPreferences.Fold(slugOrName).Split(' ', StringSplitOptions.RemoveEmptyEntries);
        if (terms.Length == 0) return null;
        return catalog
            .Select(p =>
            {
                var hay = BuildPreferences.Fold($"{p.Name} {p.Slug} {p.Brand}");
                var hits = terms.Count(t => hay.Contains(t));
                return (p, hits);
            })
            .Where(x => x.hits == terms.Length || (terms.Length >= 2 && x.hits >= terms.Length - 1))
            .OrderByDescending(x => x.hits)
            .ThenBy(x => x.p.Price)
            .Select(x => x.p)
            .FirstOrDefault();
    }

    private static string ToolStatusLabel(string fnName) => fnName switch
    {
        "search_products" => "Đang tìm linh kiện phù hợp trong kho...",
        "get_product_detail" => "Đang kiểm tra giá, tồn kho & khuyến mãi...",
        "check_pc_compatibility" => "Đang kiểm tra tương thích phần cứng 4 lớp...",
        "add_to_cart" => "Đang thêm linh kiện vào giỏ hàng...",
        "check_order_status" => "Đang tra cứu trạng thái đơn hàng...",
        _ => "Đang xử lý yêu cầu..."
    };

    private static void RecordTurn(string sessionKey, string userText, string modelText)
    {
        var list = GetOrCreateSession(sessionKey);
        lock (list)
        {
            list.Add(new SessionTurn("user", userText));
            list.Add(new SessionTurn("model", modelText));
            if (list.Count > 20) list.RemoveRange(0, list.Count - 20);
        }
    }

    private static List<ProductDto> DedupeProducts(List<ProductDto> list) =>
        list.GroupBy(p => p.Id, StringComparer.OrdinalIgnoreCase).Select(g => g.First()).Take(6).ToList();

    private static decimal? TryReadDecimal(JsonNode? node)
    {
        if (node is null) return null;
        try { return node.GetValue<decimal>(); }
        catch { return decimal.TryParse(node.ToString(), out var d) ? d : null; }
    }

    private static int? TryReadInt(JsonNode? node)
    {
        if (node is null) return null;
        try { return node.GetValue<int>(); }
        catch { return int.TryParse(node.ToString(), out var n) ? n : null; }
    }

    private static List<string> ReadStringArray(JsonNode? node)
    {
        if (node is not JsonArray arr) return [];
        return arr.Select(x => x?.GetValue<string>()?.Trim()).Where(s => !string.IsNullOrWhiteSpace(s)).Cast<string>().ToList();
    }
}
