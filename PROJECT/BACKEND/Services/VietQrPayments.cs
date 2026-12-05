using System.Globalization;
using System.Security.Claims;
using System.Text.RegularExpressions;
using Microsoft.AspNetCore.WebUtilities;
using Microsoft.EntityFrameworkCore;
using NovaPc.Api.Contracts;
using NovaPc.Api.Data;
using NovaPc.Api.Models;

namespace NovaPc.Api.Services;

public static class VietQrPayments
{
    public static bool Enabled(IConfiguration config) =>
        Regex.IsMatch(config["VietQr:BankBin"] ?? "", "^[0-9]{6}$") &&
        Regex.IsMatch(config["VietQr:AccountNo"] ?? "", "^[0-9]{6,19}$");

    public static string TransferMemo(Guid orderId) => "PCSTORE" + orderId.ToString("N")[..17].ToUpperInvariant();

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

    public sealed record BankReceipt(string Reference, long Amount);

    public static void MapVietQr(this WebApplication app)
    {
        app.MapPost("/api/staff/orders/{id:guid}/vietqr/confirm", async (Guid id, BankReceipt receipt, ClaimsPrincipal user, ApplicationDbContext db,CancellationToken token) =>
        {
            var reference = receipt.Reference?.Trim().ToUpperInvariant() ?? "";
            if (!Regex.IsMatch(reference,@"^[A-Z0-9][A-Z0-9./-]{3,79}$") || receipt.Amount <= 0)
                return Results.BadRequest(ApiResponse<object>.Fail("Nhập số tiền đã nhận và mã giao dịch trên sao kê."));
            await using var transaction = await db.Database.BeginTransactionAsync(token);
            await db.Database.ExecuteSqlInterpolatedAsync($"SELECT pg_advisory_xact_lock(hashtextextended({reference}, 4))",token);
            await db.Database.ExecuteSqlInterpolatedAsync($"SELECT id FROM orders WHERE id = {id} FOR UPDATE", token);
            var query = db.PaymentTransactions.Where(p => p.OrderId == id && (p.PaymentMethod == "vietqr" || p.PaymentMethod == "Chuyển khoản ngân hàng QR" || p.PaymentMethod == "bank") && p.Amount == receipt.Amount);
            if (await query.AnyAsync(p => p.Status == "success" && p.TransactionNo == reference, token)) return Results.Ok(ApiResponse<object>.Ok(new {id}));
            if (await db.PaymentTransactions.AnyAsync(p => (p.PaymentMethod == "vietqr" || p.PaymentMethod == "Chuyển khoản ngân hàng QR" || p.PaymentMethod == "bank") && p.Status == "success" && p.TransactionNo == reference,token))
                return Results.Conflict(ApiResponse<object>.Fail("Mã sao kê đã dùng cho đơn khác."));
            int changed = await query.Where(p => p.Status == "pending" && p.Order.Status == OrderStatus.Pending)
                .ExecuteUpdateAsync(s => s.SetProperty(p => p.Status,"success").SetProperty(p => p.PaidAt,DateTimeOffset.UtcNow).SetProperty(p => p.TransactionNo,reference),token);
            if (changed != 1) return Results.Conflict(ApiResponse<object>.Fail("Kiểm tra số tiền nhận được và trạng thái thanh toán của đơn."));
            await db.Database.ExecuteSqlInterpolatedAsync($"UPDATE orders SET updated_at = updated_at WHERE id = {id}", token);
            db.SystemAuditLogs.Add(AuditTrail.Write(Guid.Parse(user.FindFirstValue(ClaimTypes.NameIdentifier)!), $"Đối soát VietQR đơn {id}, mã {reference}, số tiền {receipt.Amount} VND",null));
            await db.SaveChangesAsync(token);
            await transaction.CommitAsync(token);
            return Results.Ok(ApiResponse<object>.Ok(new {id}));
        }).RequireAuthorization(policy => policy.RequireRole("Staff","Manager","Admin"));
    }
}
