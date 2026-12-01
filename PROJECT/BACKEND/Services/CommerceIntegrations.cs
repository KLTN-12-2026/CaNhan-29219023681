using System.Globalization;
using System.Net;
using System.Security.Claims;
using System.Security.Cryptography;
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

    public static bool PaymentEnabled(IConfiguration config) =>
        !string.IsNullOrWhiteSpace(config["Vnpay:Terminal"]) && !string.IsNullOrWhiteSpace(config["Vnpay:Secret"])
        && Uri.TryCreate(config["Vnpay:ReturnUrl"], UriKind.Absolute, out var url) && url.Scheme is "https" or "http";

    static string Sign(IEnumerable<KeyValuePair<string,string>> parameters, string secret, out string query)
    {
        query = string.Join("&", parameters.OrderBy(p => p.Key, StringComparer.Ordinal)
            .Select(p => $"{WebUtility.UrlEncode(p.Key)}={WebUtility.UrlEncode(p.Value)}"));
        return Convert.ToHexString(HMACSHA512.HashData(Encoding.UTF8.GetBytes(secret), Encoding.UTF8.GetBytes(query))).ToLowerInvariant();
    }

    public static async Task<string?> PaymentRestriction(Order order, OrderStatus next, ApplicationDbContext db, CancellationToken token)
    {
        var status = await db.PaymentTransactions.Where(p => p.OrderId == order.Id && (p.PaymentMethod == "vnpay" || p.PaymentMethod == "momo" || p.PaymentMethod == "vietqr"))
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
            return Results.Ok(ApiResponse<object>.Ok(new {rate.Standard, rate.Express, rate.Zone, ghn = GhnDelivery.Enabled(config), vnpay = PaymentEnabled(config), momo = WalletPayments.Enabled("momo",config), vietqr = WalletPayments.Enabled("vietqr",config)}));
        });

        app.MapPost("/api/orders/{id:guid}/payment", async (Guid id, ClaimsPrincipal principal, ApplicationDbContext db, HttpContext context, CancellationToken token) =>
        {
            var userId = Guid.Parse(principal.FindFirstValue(ClaimTypes.NameIdentifier)!);
            var payment = await db.PaymentTransactions.AsNoTracking().Include(p => p.Order)
                .SingleOrDefaultAsync(p => p.OrderId == id && p.Order.UserId == userId && (p.PaymentMethod == "vnpay" || p.PaymentMethod == "momo" || p.PaymentMethod == "vietqr"), token);
            if (payment == null) return Results.NotFound(ApiResponse<object>.Fail("Không tìm thấy giao dịch."));
            if (!WalletPayments.Enabled(payment.PaymentMethod,config)) return Results.BadRequest(ApiResponse<object>.Fail("Phương thức thanh toán chưa được cấu hình."));
            var created = payment.Order.CreatedAt.ToOffset(TimeSpan.FromHours(7));
            if (payment.Status != "pending" || payment.Order.Status != OrderStatus.Pending || (payment.PaymentMethod == "vnpay" && DateTimeOffset.UtcNow >= created.AddMinutes(15)))
                return Results.Conflict(ApiResponse<object>.Fail("Giao dịch đã kết thúc hoặc hết thời gian thanh toán."));
            if (payment.PaymentMethod == "vietqr") return WalletPayments.Transfer(payment,config);
            if (payment.PaymentMethod == "momo") return await WalletPayments.StartMomo(payment,config,app.Services.GetRequiredService<IHttpClientFactory>().CreateClient("momo"),token);
            var values = new Dictionary<string,string>
            {
                ["vnp_Version"]="2.1.0", ["vnp_Command"]="pay", ["vnp_TmnCode"]=config["Vnpay:Terminal"]!,
                ["vnp_Amount"]=(payment.Amount * 100).ToString("0", CultureInfo.InvariantCulture),
                ["vnp_CurrCode"]="VND", ["vnp_Locale"]="vn", ["vnp_OrderType"]="other",
                ["vnp_OrderInfo"]="Thanh toan don " + id.ToString("N"), ["vnp_TxnRef"]=payment.Id.ToString("N"),
                ["vnp_IpAddr"]=context.Connection.RemoteIpAddress?.MapToIPv4().ToString() ?? "127.0.0.1",
                ["vnp_CreateDate"]=created.ToString("yyyyMMddHHmmss"), ["vnp_ExpireDate"]=created.AddMinutes(15).ToString("yyyyMMddHHmmss"),
                ["vnp_ReturnUrl"]=Microsoft.AspNetCore.WebUtilities.QueryHelpers.AddQueryString(config["Vnpay:ReturnUrl"]!, "placed", id.ToString())
            };
            var hash = Sign(values, config["Vnpay:Secret"]!, out var query);
            var host = config.GetValue("Vnpay:Production", false) ? "pay.vnpay.vn" : "sandbox.vnpayment.vn";
            return Results.Ok(ApiResponse<object>.Ok(new { url = $"https://{host}/paymentv2/vpcpay.html?{query}&vnp_SecureHash={hash}" }));
        }).RequireAuthorization(policy => policy.RequireRole("Customer"));

        app.MapGet("/api/payments/vnpay/ipn", async (HttpRequest request, ApplicationDbContext db, CancellationToken token) =>
        {
            static IResult Reply(string code, string message) => Results.Json(new { RspCode=code, Message=message },
                new JsonSerializerOptions { PropertyNamingPolicy=null });
            var query = request.Query;
            if (!PaymentEnabled(config) || query.Any(x => x.Value.Count != 1)) return Reply("97","Invalid signature");
            var values = query.Where(p => p.Key.StartsWith("vnp_", StringComparison.Ordinal) && p.Key is not ("vnp_SecureHash" or "vnp_SecureHashType"))
                .ToDictionary(p => p.Key, p => p.Value.ToString());
            var hash = Sign(values, config["Vnpay:Secret"]!, out _);
            if (!CryptographicOperations.FixedTimeEquals(Encoding.ASCII.GetBytes(hash), Encoding.ASCII.GetBytes(query["vnp_SecureHash"].ToString().ToLowerInvariant()))
                || query["vnp_TmnCode"] != config["Vnpay:Terminal"]) return Reply("97","Invalid signature");
            if (!Guid.TryParseExact(query["vnp_TxnRef"], "N", out var id)) return Reply("01","Order not found");
            var payment = await db.PaymentTransactions.AsNoTracking().SingleOrDefaultAsync(p => p.Id == id && p.PaymentMethod == "vnpay", token);
            if (payment == null) return Reply("01","Order not found");
            if (!long.TryParse(query["vnp_Amount"], out var amount) || amount != payment.Amount * 100) return Reply("04","Invalid amount");
            bool paid = query["vnp_ResponseCode"] == "00" && query["vnp_TransactionStatus"] == "00";
            var reference = query["vnp_TransactionNo"].ToString();
            var count = await db.PaymentTransactions.Where(p => p.Id == id && p.Status == "pending")
                .ExecuteUpdateAsync(set => set.SetProperty(p => p.Status, paid ? "success" : "failed")
                    .SetProperty(p => p.PaidAt, paid ? DateTimeOffset.UtcNow : (DateTimeOffset?)null)
                    .SetProperty(p => p.TransactionNo, reference), token);
            return count == 1 ? Reply("00","Confirm success") : Reply("02","Order already confirmed");
        });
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
