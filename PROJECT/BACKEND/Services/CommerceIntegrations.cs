using System.Globalization;
using System.Security.Claims;
using System.Text;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using NovaPc.Api.Contracts;
using NovaPc.Api.Data;
using NovaPc.Api.Models;

namespace NovaPc.Api.Services;

public static class CommerceIntegrations
{
    public static (int Standard, int Express, string Zone) Quote(string address, IConfiguration config)
    {
        var province = address.Split(',').Last().Trim().ToLowerInvariant().Replace(".", "").Normalize(NormalizationForm.FormD);
        province = string.Concat(province.Where(c => CharUnicodeInfo.GetUnicodeCategory(c) != UnicodeCategory.NonSpacingMark));
        bool local = province is "hcm" or "tphcm" or "tp hcm" or "ho chi minh" or "tp ho chi minh" or "thanh pho ho chi minh";
        var zone = local ? "Local" : "National";
        return (Math.Max(0, config.GetValue($"Shipping:{zone}:Standard", local ? 25000 : 45000)),
            Math.Max(0, config.GetValue($"Shipping:{zone}:Express", local ? 50000 : 90000)),
            local ? "TP. Hồ Chí Minh" : "Liên tỉnh");
    }

    public static async Task<string?> PaymentRestriction(Order order, OrderStatus next, ApplicationDbContext db, CancellationToken token)
    {
        var status = await db.PaymentTransactions.Where(p => p.OrderId == order.Id && (p.PaymentMethod == "vnpay" || p.PaymentMethod == "momo" || p.PaymentMethod == "vietqr" || p.PaymentMethod == "momotransfer" || p.PaymentMethod == "Chuyển khoản ngân hàng QR" || p.PaymentMethod == "bank"))
            .Select(p => p.Status).SingleOrDefaultAsync(token);
        if (status == null) return null;
        if (next != OrderStatus.Cancelled)
            return status == "success" ? null : "Cần xác nhận đã nhận thanh toán trước khi xử lý đơn.";
        if (status == "success") return "Đơn đã thanh toán. Cần xử lý hoàn tiền trước khi hủy.";
        return status == "pending" && order.CreatedAt.AddMinutes(15) > DateTimeOffset.UtcNow
            ? "Phiên thanh toán đang mở. Hãy kiểm tra lại sau khi phiên hết hạn." : null;
    }

    public static void MapCommerce(this WebApplication app)
    {
        var config = app.Configuration;
        app.MapPost("/api/checkout/quote", (QuoteRequest input) =>
        {
            if (input.Address is null || input.Address.Length > 500) return Results.BadRequest();
            var rate = Quote(input.Address, config);
            return Results.Ok(ApiResponse<object>.Ok(new {rate.Standard, rate.Express, rate.Zone, ghn = GhnDelivery.Enabled(config), vietqr = VietQrPayments.Enabled(config)}));
        });

        app.MapPost("/api/orders/{id:guid}/payment", async (Guid id, ClaimsPrincipal principal, ApplicationDbContext db, CancellationToken token) =>
        {
            var userId = Guid.Parse(principal.FindFirstValue(ClaimTypes.NameIdentifier)!);
            var payment = await db.PaymentTransactions.AsNoTracking().Include(p => p.Order)
                .SingleOrDefaultAsync(p => p.OrderId == id && p.Order.UserId == userId && p.PaymentMethod == "vietqr", token);
            if (payment == null) return Results.NotFound(ApiResponse<object>.Fail("Không tìm thấy giao dịch."));
            if (!VietQrPayments.Enabled(config)) return Results.BadRequest(ApiResponse<object>.Fail("Phương thức thanh toán chưa được cấu hình."));
            if (payment.Status != "pending" || payment.Order.Status != OrderStatus.Pending)
                return Results.Conflict(ApiResponse<object>.Fail("Giao dịch đã kết thúc hoặc hết thời gian thanh toán."));
            return VietQrPayments.Transfer(payment, config);
        }).RequireAuthorization(policy => policy.RequireRole("Customer"));

    }

    public static async Task<ShippingTrackDto> Track(ShippingTrackDto fallback, IConfiguration config, IHttpClientFactory clients, CancellationToken token)
    {
        if (string.IsNullOrWhiteSpace(fallback.TrackingCode) || string.IsNullOrWhiteSpace(config["Ghn:Token"])) return fallback;
        var host = config.GetValue("Ghn:Production", false) ? "online-gateway.ghn.vn" : "dev-online-gateway.ghn.vn";
        using var request = new HttpRequestMessage(HttpMethod.Post, $"https://{host}/shiip/public-api/v2/shipping-order/detail");
        request.Headers.Add("Token", config["Ghn:Token"]);
        request.Content = JsonContent.Create(new { order_code = fallback.TrackingCode });
        try
        {
            using var response = await clients.CreateClient("ghn").SendAsync(request, token);
            if (!response.IsSuccessStatusCode) return fallback;
            using var payload = await JsonDocument.ParseAsync(await response.Content.ReadAsStreamAsync(token), cancellationToken: token);
            if (!payload.RootElement.TryGetProperty("data", out var data) || data.ValueKind != JsonValueKind.Object ||
                !data.TryGetProperty("status", out var status) || !data.TryGetProperty("updated_date", out var updated)
                || !updated.TryGetDateTimeOffset(out var time)) return fallback;
            var code = status.GetString() ?? "";
            var label = code switch {
                "ready_to_pick" => "Chờ lấy hàng", "picking" => "Đang lấy hàng", "picked" => "Đã lấy hàng", "storing" => "Đang lưu kho",
                "transporting" => "Đang vận chuyển", "delivering" => "Đang giao", "delivered" => "Đã giao", "delivery_fail" => "Giao chưa thành công",
                "return" or "returning" => "Đang hoàn hàng", "returned" => "Đã hoàn hàng", "cancel" => "Đã hủy vận đơn", _ => code };
            return fallback with { Carrier="GHN", StatusLabel=label, Events=[new(time,label,"Trạng thái từ Giao Hàng Nhanh.","GHN"), ..fallback.Events] };
        }
        catch (Exception ex) when (ex is HttpRequestException or JsonException || ex is TaskCanceledException && !token.IsCancellationRequested) { return fallback; }
    }
    public sealed record QuoteRequest(string Address);
}
