using System.Globalization;
using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using Microsoft.AspNetCore.WebUtilities;
using Microsoft.EntityFrameworkCore;
using NovaPc.Api.Contracts;
using NovaPc.Api.Data;
using NovaPc.Api.Models;

namespace NovaPc.Api.Services;

public static class WalletPayments
{
    private static bool Url(string? value) => Uri.TryCreate(value, UriKind.Absolute, out var u) && u.Scheme is "https" or "http";
    public static bool Enabled(string method, IConfiguration c) => method switch
    {
        "vnpay" => CommerceIntegrations.PaymentEnabled(c),
        "momo" => new[] {"PartnerCode","AccessKey","SecretKey"}.All(k => !string.IsNullOrWhiteSpace(c["Momo:"+k]))
            && Url(c["Momo:ReturnUrl"]) && Url(c["Momo:IpnUrl"]),
        "vietqr" => Regex.IsMatch(c["VietQr:BankBin"] ?? "", "^[0-9]{6}$")
            && Regex.IsMatch(c["VietQr:AccountNo"] ?? "", "^[0-9]{6,19}$"),
        _ => false
    };

    public static string TransferMemo(Guid orderId) => "NOVA" + orderId.ToString("N")[..20].ToUpperInvariant();

    public static IResult Transfer(PaymentTransaction payment, IConfiguration c)
    {
        var bank = c["VietQr:BankBin"]!;
        var account = c["VietQr:AccountNo"]!;
        var name = c["VietQr:AccountName"]?.Trim();
        var bankName = c["VietQr:BankName"];
        var memo = TransferMemo(payment.OrderId);
        var qrUrl = QueryHelpers.AddQueryString($"https://img.vietqr.io/image/{bank}-{account}-compact2.png",
            new Dictionary<string,string?> { ["amount"]=payment.Amount.ToString("0", CultureInfo.InvariantCulture), ["addInfo"]=memo, ["accountName"]=string.IsNullOrEmpty(name) ? null : name });
        return Results.Ok(ApiResponse<object>.Ok(new {qrUrl, bank, bankName, account, name, memo, amount=payment.Amount}));
    }

    private static string Signature(string canonical, IConfiguration c) =>
        Convert.ToHexString(HMACSHA256.HashData(Encoding.UTF8.GetBytes(c["Momo:SecretKey"]!), Encoding.UTF8.GetBytes(canonical))).ToLowerInvariant();

    public static async Task<IResult> StartMomo(PaymentTransaction payment, IConfiguration c, HttpClient client, CancellationToken token)
    {
        var orderId = payment.Id.ToString("N");
        var requestId = orderId;
        var amount = decimal.ToInt64(payment.Amount);
        var orderInfo = "Thanh toan " + TransferMemo(payment.OrderId);
        var partnerCode = c["Momo:PartnerCode"];
        var redirectUrl = QueryHelpers.AddQueryString(c["Momo:ReturnUrl"]!, "placed", payment.OrderId.ToString());
        var ipnUrl = c["Momo:IpnUrl"];
        const string requestType = "captureWallet";
        var raw = FormattableString.Invariant($"accessKey={c["Momo:AccessKey"]}&amount={amount}&extraData=&ipnUrl={ipnUrl}&orderId={orderId}&orderInfo={orderInfo}&partnerCode={partnerCode}&redirectUrl={redirectUrl}&requestId={requestId}&requestType={requestType}");
        var payload = new {partnerCode, requestId, amount, orderId, orderInfo, redirectUrl, ipnUrl, requestType, extraData="", autoCapture=true, lang="vi", signature=Signature(raw,c)};
        var host = c.GetValue("Momo:Production",false) ? "payment.momo.vn" : "test-payment.momo.vn";
        try
        {
            using var response = await client.PostAsJsonAsync($"https://{host}/v2/gateway/api/create", payload, token);
            if (response.IsSuccessStatusCode)
            {
                var data = await response.Content.ReadFromJsonAsync<MomoLink>(cancellationToken:token);
                if (data?.ResultCode == 0 && data.OrderId == orderId && data.RequestId == requestId
                    && Uri.TryCreate(data.PayUrl,UriKind.Absolute,out var url) && url.Scheme == "https"
                    && (url.Host == "momo.vn" || url.Host.EndsWith(".momo.vn",StringComparison.OrdinalIgnoreCase)))
                    return Results.Ok(ApiResponse<object>.Ok(new {url=data.PayUrl}));
            }
        }
        catch (Exception e) when (e is HttpRequestException or JsonException || e is TaskCanceledException && !token.IsCancellationRequested) { }
        return Results.Json(ApiResponse<object>.Fail("Chưa lấy được liên kết MoMo. Bạn có thể mở lại thanh toán từ đơn hàng."),statusCode:502);
    }

    private sealed record MomoLink(int? ResultCode,string? OrderId,string? RequestId,string? PayUrl);
    public sealed record BankReceipt(string Reference, long Amount);

    public static void MapWallets(this WebApplication app)
    {
        app.MapPost("/api/payments/momo/ipn", async (JsonElement body, ApplicationDbContext db, CancellationToken token) =>
        {
            var config = app.Configuration;
            if (!Enabled("momo",config) || body.ValueKind != JsonValueKind.Object) return Results.BadRequest();
            string[] fields = ["amount","extraData","message","orderId","orderInfo","orderType","partnerCode","payType","requestId","responseTime","resultCode","transId"];
            var values = new Dictionary<string,string>();
            foreach (var key in fields.Append("signature"))
            {
                if (!body.TryGetProperty(key,out var value) || value.ValueKind is not (JsonValueKind.String or JsonValueKind.Number)) return Results.BadRequest();
                values[key] = value.ToString();
            }
            var raw = $"accessKey={config["Momo:AccessKey"]}&" + string.Join("&",fields.Select(key => key+"="+values[key]));
            if (values["partnerCode"] != config["Momo:PartnerCode"] || !CryptographicOperations.FixedTimeEquals(
                Encoding.ASCII.GetBytes(Signature(raw,config)), Encoding.ASCII.GetBytes(values["signature"].ToLowerInvariant()))) return Results.Unauthorized();
            if (!Guid.TryParseExact(values["orderId"],"N",out var id) || values["requestId"] != values["orderId"]
                || !long.TryParse(values["amount"],out var amount) || !int.TryParse(values["resultCode"],out var code)) return Results.BadRequest();
            var query = db.PaymentTransactions.Where(p => p.Id == id && p.PaymentMethod == "momo" && p.Amount == amount);
            if (!await query.AnyAsync(token)) return Results.BadRequest();
            if (code == 0 || code is 1001 or 1002 or 1003 or 1004 or 1005 or 1006 or 1007)
            {
                var reference = values["transId"];
                if (!long.TryParse(reference,out var transId) || (code == 0 && transId <= 0)) return Results.BadRequest();
                await query.Where(p => p.Status == "pending").ExecuteUpdateAsync(s => s.SetProperty(p => p.Status,code == 0 ? "success":"failed")
                    .SetProperty(p => p.PaidAt,code == 0 ? DateTimeOffset.UtcNow : (DateTimeOffset?)null).SetProperty(p => p.TransactionNo,reference),token);
            }
            return Results.NoContent();
        });

        app.MapPost("/api/staff/orders/{id:guid}/vietqr/confirm", async (Guid id, BankReceipt receipt, ClaimsPrincipal user, ApplicationDbContext db,CancellationToken token) =>
        {
            var reference = receipt.Reference?.Trim().ToUpperInvariant() ?? "";
            if (!Regex.IsMatch(reference,@"^[A-Z0-9][A-Z0-9./-]{3,79}$") || receipt.Amount <= 0)
                return Results.BadRequest(ApiResponse<object>.Fail("Nhập số tiền đã nhận và mã giao dịch trên sao kê."));
            await using var transaction = await db.Database.BeginTransactionAsync(token);
            await db.Database.ExecuteSqlInterpolatedAsync($"SELECT pg_advisory_xact_lock(hashtextextended({reference}, 4))",token);
            var query = db.PaymentTransactions.Where(p => p.OrderId == id && p.PaymentMethod == "vietqr" && p.Amount == receipt.Amount);
            if (await query.AnyAsync(p => p.Status == "success" && p.TransactionNo == reference, token)) return Results.Ok(ApiResponse<object>.Ok(new {id}));
            if (await db.PaymentTransactions.AnyAsync(p => p.PaymentMethod == "vietqr" && p.Status == "success" && p.TransactionNo == reference,token))
                return Results.Conflict(ApiResponse<object>.Fail("Mã sao kê đã dùng cho đơn khác."));
            int changed = await query.Where(p => p.Status == "pending" && p.Order.Status == OrderStatus.Pending)
                .ExecuteUpdateAsync(s => s.SetProperty(p => p.Status,"success").SetProperty(p => p.PaidAt,DateTimeOffset.UtcNow).SetProperty(p => p.TransactionNo,reference),token);
            if (changed != 1) return Results.Conflict(ApiResponse<object>.Fail("Kiểm tra số tiền nhận được và trạng thái đơn VietQR."));
            db.SystemAuditLogs.Add(AuditTrail.Write(Guid.Parse(user.FindFirstValue(ClaimTypes.NameIdentifier)!), $"Đối soát VietQR đơn {id}, mã {reference}, số tiền {receipt.Amount} VND",null));
            await db.SaveChangesAsync(token);
            await transaction.CommitAsync(token);
            return Results.Ok(ApiResponse<object>.Ok(new {id}));
        }).RequireAuthorization(policy => policy.RequireRole("Staff","Manager","Admin"));
    }
}
