using System.Net.Http.Json;
using System.Security.Claims;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Caching.Memory;
using NovaPc.Api.Contracts;
using NovaPc.Api.Data;
using NovaPc.Api.Models;

namespace NovaPc.Api.Services;

public sealed class GhnError(string message, bool rejected = false) : Exception(message)
{
    public bool Rejected { get; } = rejected;
}
public sealed record GhnArea(int Id, string Name);
public sealed record GhnDestination(int ProvinceId, int WardId);
public sealed record GhnQuoteRequest(string Address, GhnDestination Destination, List<OrderLineRequest> Items, bool Cod = false, long Discount = 0);

public sealed class GhnDelivery(IConfiguration config, IHttpClientFactory clients, IMemoryCache cache)
{
    private IConfiguration Configuration => config;
    public static bool Enabled(IConfiguration c) => !string.IsNullOrWhiteSpace(c["Ghn:Token"]) && c.GetValue<int>("Ghn:ShopId") > 0;
    private async Task<JsonElement> Call(string path, object? body, CancellationToken ct)
    {
        if (!Enabled(config)) throw new GhnError("Cửa hàng chưa cấu hình GHN.");
        var host = config.GetValue("Ghn:Production", false) ? "online-gateway.ghn.vn" : "dev-online-gateway.ghn.vn";
        using var req = new HttpRequestMessage(body == null ? HttpMethod.Get : HttpMethod.Post, $"https://{host}/shiip/public-api/{path}");
        req.Headers.Add("Token", config["Ghn:Token"]);
        req.Headers.Add("ShopId", config["Ghn:ShopId"]);
        if (body != null) req.Content = JsonContent.Create(body);
        try
        {
            using var client = clients.CreateClient("ghn");
            using var response = await client.SendAsync(req, ct);
            using var json = await JsonDocument.ParseAsync(await response.Content.ReadAsStreamAsync(ct), cancellationToken: ct);
            var root = json.RootElement;
            if (!response.IsSuccessStatusCode || !root.TryGetProperty("code", out var code) || code.GetInt32() != 200 || !root.TryGetProperty("data", out var data))
                throw new GhnError("GHN chưa chấp nhận yêu cầu. Hãy kiểm tra địa chỉ, thông tin kiện hàng và tài khoản GHN.", (int)response.StatusCode is 400 or 401 or 403);
            return data.Clone();
        }
        catch (Exception ex) when (ex is HttpRequestException or JsonException || ex is OperationCanceledException && !ct.IsCancellationRequested)
        { throw new GhnError("Chưa kết nối được GHN. Vui lòng thử lại."); }
    }

    public async Task<List<GhnArea>> Areas(int province, CancellationToken ct)
    {
        if (!Enabled(config)) throw new GhnError("Cửa hàng chưa cấu hình GHN.");
        var key = $"ghn:{config["Ghn:Production"]}:{config["Ghn:ShopId"]}:{province}";
        if (cache.TryGetValue(key, out List<GhnArea>? saved) && saved != null) return saved;
        var result = new List<GhnArea>();
        var path = province == 0 ? "province/all?" : $"ward/all-by-province-id?province_id={province}&";
        for (int offset = 0; ; offset += 200)
        {
            var page = await Call($"v3/master-data/{path}offset={offset}&limit=200", null, ct);
            if (page.ValueKind == JsonValueKind.Null) break;
            if (page.ValueKind != JsonValueKind.Array) throw new GhnError("GHN chưa trả danh mục địa chỉ.");
            foreach (var area in page.EnumerateArray())
                if (area.GetProperty("status").GetInt32() == 1) result.Add(new(area.GetProperty("_id").GetInt32(), area.GetProperty("name").GetString()!));
            if (page.GetArrayLength() < 200) break;
        }
        if (result.Count > 0) cache.Set(key, result, TimeSpan.FromHours(6));
        return result;
    }

    public async Task<(GhnShipment Shipment, long Fee)> Quote(string address, GhnDestination? destination,
        Dictionary<string, int> quantities, Dictionary<string, Product> products, bool cod, long discount, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(address) || address.Length > 500 || destination is not { ProvinceId: > 0, WardId: > 0 })
            throw new GhnError("Nhập địa chỉ và chọn tỉnh/thành, phường/xã nhận hàng.");
        var province = (await Areas(0, ct)).Find(p => p.Id == destination.ProvinceId);
        if (province == null) throw new GhnError("Tỉnh/thành nhận hàng không hợp lệ.");
        var ward = (await Areas(province.Id, ct)).Find(w => w.Id == destination.WardId);
        if (ward == null) throw new GhnError("Phường/xã không thuộc tỉnh/thành đã chọn.");
        var shipment = new GhnShipment { Province = province.Name, Ward = ward.Name, WardId = ward.Id };
        foreach (var (slug, quantity) in quantities)
        {
            if (quantity is < 1 or > 99 || !products.TryGetValue(slug, out var p)) throw new GhnError("Linh kiện hoặc số lượng cần giao không hợp lệ.");
            var type = CatalogMapper.Read(p).Type ?? "";
            var key = type.ToUpperInvariant() switch { "PC" => "PC", "CASE" => "Case", "MONITOR" => "Monitor", "VGA" => "VGA", "PSU" => "PSU", _ => "Default" };
            var (g, l, w, h) = key switch
            {
                "PC" => (15000, 60, 55, 40),
                "Case" => (7000, 55, 48, 30),
                "Monitor" => (6000, 70, 45, 20),
                "VGA" => (2000, 40, 25, 15),
                "PSU" => (2500, 30, 22, 15),
                _ => (1000, 32, 24, 12)
            };
            int Size(string name, int fallback) => config.GetValue($"Ghn:Products:{p.Sku}:{name}", config.GetValue($"Ghn:Packages:{key}:{name}", fallback));
            var part = new GhnParcelItem(p.Name, p.Sku, quantity, CatalogMapper.DecimalToLong(p.Price), Size("Weight", g), Size("Length", l), Size("Width", w), Size("Height", h));
            if (part.Weight is < 1 or > 50000 || part.Length is < 1 or > 200 || part.Width is < 1 or > 200 || part.Height is < 1 or > 200)
                throw new GhnError("Thông số đóng gói của cửa hàng không hợp lệ.");
            shipment.Items.Add(part);
        }
        if (shipment.Items.Count == 0 || shipment.Weight > 50000 || shipment.Height > 200)
            throw new GhnError("Kiện vượt giới hạn giao qua GHN. Hãy tách đơn hoặc chọn cách giao khác.");
        shipment.Insurance = Math.Min(5000000, shipment.Items.Sum(i => i.Price * i.Quantity));
        var value = shipment.Items.Sum(i => i.Price * i.Quantity);
        if (discount < 0 || discount > value) throw new GhnError("Mức giảm giá không hợp lệ.");
        long collection = cod ? value - discount : 0;
        for (int attempt = 0; attempt < 4; attempt++)
        {
            if (collection > 50000000) throw new GhnError("GHN thu hộ tối đa 50 triệu đồng. Hãy chọn thanh toán trước hoặc phương thức giao khác.");
            var data = await Call("v2/shipping-order/fee", new
            {
                is_new_to_address = true,
                to_ward_id_v2 = ward.Id,
                to_address_v2 = shipment.FullAddress(address),
                service_type_id = shipment.Service,
                shipment.Weight,
                shipment.Length,
                shipment.Width,
                shipment.Height,
                insurance_value = shipment.Insurance,
                cod_value = collection,
                items = shipment.Items
            }, ct);
            if (!data.TryGetProperty("total", out var total) || !total.TryGetInt64(out var fee) || fee < 0) throw new GhnError("GHN chưa trả phí hợp lệ.");
            if (!cod || collection == value - discount + fee) return (shipment, fee);
            collection = value - discount + fee;
        }
        throw new GhnError("GHN chưa xác định được phí thu hộ. Hãy báo phí lại hoặc chọn thanh toán trước.");
    }

    public async Task<string> Book(Order order, ShippingSnapshot ship, CancellationToken ct)
    {
        var parcel = ship.Ghn!;
        if (order.FinalAmount > 0 && !order.Payments.Any(p => p.PaymentMethod == "cod" || p.Status == "success"))
            throw new GhnError("Cần đối soát thanh toán trước khi bàn giao GHN.");
        var cod = order.Payments.Any(p => p.PaymentMethod.Equals("cod", StringComparison.OrdinalIgnoreCase)) ? order.FinalAmount : 0;
        var data = await Call("v2/shipping-order/create", new
        {
            client_order_code = order.Id.ToString("N"),
            to_name = ship.Name,
            to_phone = ship.Phone,
            to_address = parcel.FullAddress(ship.Address),
            is_new_to_address = true,
            to_ward_name = parcel.Ward,
            to_province_name = parcel.Province,
            service_type_id = parcel.Service,
            parcel.Weight,
            parcel.Length,
            parcel.Width,
            parcel.Height,
            items = parcel.Items,
            payment_type_id = 1,
            required_note = "CHOXEMHANGKHONGTHU",
            cod_amount = decimal.ToInt64(cod),
            insurance_value = parcel.Insurance,
            order_value = decimal.ToInt64(order.TotalAmount - order.DiscountAmount),
            note = ship.Note
        }, ct);
        if (!data.TryGetProperty("order_code", out var code) || string.IsNullOrWhiteSpace(code.GetString())) throw new GhnError("GHN chưa trả mã vận đơn. Hãy thử lại với cùng đơn hàng.");
        return code.GetString()!;
    }

    public static void MapRoutes(WebApplication app)
    {
        app.MapGet("/api/ghn/areas", async (int province, GhnDelivery ghn, CancellationToken ct) =>
        {
            if (province < 0) return Results.BadRequest();
            try { return Results.Ok(ApiResponse<object>.Ok(await ghn.Areas(province, ct))); }
            catch (GhnError e) { return Unavailable(e); }
        }).RequireAuthorization(p => p.RequireRole("Customer"));
        app.MapPost("/api/ghn/quote", async (GhnQuoteRequest req, GhnDelivery ghn, ApplicationDbContext db, CancellationToken ct) =>
        {
            if (req.Items is not { Count: > 0 and <= 100 } || req.Items.Any(i => i == null || string.IsNullOrWhiteSpace(i.ProductId) || i.Quantity is < 1 or > 99))
                return Results.BadRequest(ApiResponse<object>.Fail("Giỏ hàng không hợp lệ."));
            var quantities = req.Items.GroupBy(i => i.ProductId).ToDictionary(g => g.Key, g => g.Sum(i => i.Quantity));
            var ids = quantities.Keys.ToArray();
            var products = await db.Products.Include(p => p.Specification).Where(p => p.IsActive && Enumerable.Contains(ids, p.Slug)).ToDictionaryAsync(p => p.Slug, ct);
            try { var (_, fee) = await ghn.Quote(req.Address, req.Destination, quantities, products, req.Cod, req.Discount, ct); return Results.Ok(ApiResponse<object>.Ok(new { fee })); }
            catch (GhnError e) { return Unavailable(e); }
        }).RequireAuthorization(p => p.RequireRole("Customer"));

        app.MapPost("/api/staff/orders/{id:guid}/ghn", Dispatch).RequireAuthorization(p => p.RequireRole("Staff", "Admin", "Manager"));
    }

    private static IResult Unavailable(GhnError e) => Results.UnprocessableEntity(ApiResponse<object>.Fail(e.Message));

    private static async Task<IResult> Dispatch(Guid id, ApplicationDbContext db, GhnDelivery ghn, ClaimsPrincipal principal, CancellationToken ct)
    {
        // Persist the attempt before calling the carrier so another request cannot cancel an uncertain booking.
        bool firstAttempt;
        await using (var intent = await db.Database.BeginTransactionAsync(ct))
        {
            await db.Database.ExecuteSqlInterpolatedAsync($"SELECT id FROM orders WHERE id = {id} FOR UPDATE", ct);
            var order = await db.Orders.Include(o => o.Payments).SingleOrDefaultAsync(o => o.Id == id, ct);
            if (order == null) return Results.NotFound(ApiResponse<object>.Fail("Không tìm thấy đơn hàng."));
            var shipping = CatalogMapper.ReadShipping(order.ShippingAddress);
            if (shipping.Method != "ghn" || shipping.Ghn == null) return Results.BadRequest(ApiResponse<object>.Fail("Đơn chưa chọn GHN."));
            if (order.TrackingCode != null) return Results.Ok(ApiResponse<object>.Ok(new { order.TrackingCode }));
            if (!Enabled(ghn.Configuration)) return Results.BadRequest(ApiResponse<object>.Fail("Cửa hàng chưa cấu hình GHN."));
            if (order.Status != OrderStatus.Processing) return Results.Conflict(ApiResponse<object>.Fail("Cần xác nhận đơn trước khi tạo vận đơn."));
            if (await CommerceIntegrations.PaymentRestriction(order, OrderStatus.Shipping, db, ct) is { } restriction)
                return Results.Conflict(ApiResponse<object>.Fail(restriction));
            firstAttempt = !shipping.Ghn.BookingStarted;
            if (firstAttempt)
            {
                shipping.Ghn.BookingStarted = true;
                order.ShippingAddress = CatalogMapper.WriteShipping(shipping);
                await db.SaveChangesAsync(ct);
            }
            await intent.CommitAsync(ct);
        }
        db.ChangeTracker.Clear();
        await using var transaction = await db.Database.BeginTransactionAsync(ct);
        await db.Database.ExecuteSqlInterpolatedAsync($"SELECT id FROM orders WHERE id = {id} FOR UPDATE", ct);
        var latest = await db.Orders.Include(o => o.Payments).SingleAsync(o => o.Id == id, ct);
        if (latest.TrackingCode == null)
        {
            if (latest.Status != OrderStatus.Processing) return Results.Conflict(ApiResponse<object>.Fail("Trạng thái đơn đã thay đổi."));
            var shipping = CatalogMapper.ReadShipping(latest.ShippingAddress);
            if (shipping.Ghn?.BookingStarted != true) return Results.Conflict(ApiResponse<object>.Fail("Vui lòng tạo lại vận đơn."));
            try { latest.TrackingCode = await ghn.Book(latest, shipping, ct); }
            catch (GhnError error)
            {
                if (firstAttempt && error.Rejected)
                {
                    shipping.Ghn.BookingStarted = false;
                    latest.ShippingAddress = CatalogMapper.WriteShipping(shipping);
                    await db.SaveChangesAsync(ct);
                    await transaction.CommitAsync(ct);
                }
                return Unavailable(error);
            }
            latest.UpdateStatus(OrderStatus.Shipping);
            latest.UpdatedAt = DateTimeOffset.UtcNow;
            db.SystemAuditLogs.Add(AuditTrail.Write(Guid.Parse(principal.FindFirstValue(ClaimTypes.NameIdentifier)!), $"Tạo vận đơn GHN {latest.TrackingCode} cho đơn {id}", null));
            await db.SaveChangesAsync(ct);
        }
        await transaction.CommitAsync(ct);
        return Results.Ok(ApiResponse<object>.Ok(new { latest.TrackingCode }));
    }
}
