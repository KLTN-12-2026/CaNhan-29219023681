using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using NovaPc.Api.Models;

namespace NovaPc.Api.Services;

public static class OrderWorkflow
{
    public static string CreateRmaCode() => "RMA-" + Convert.ToHexString(RandomNumberGenerator.GetBytes(4));

    public static string CreateTransactionNo() => "PAY-" + Convert.ToHexString(RandomNumberGenerator.GetBytes(6));

    public static decimal ShippingFeeFor(decimal subtotal) => subtotal >= 2_000_000m ? 0 : 30_000m;
}

public static class AuditTrail
{
    public static SystemAuditLog Write(Guid? userId, string action, string? ipAddress, string logLevel = "INFO") => new()
    {
        Id = Guid.NewGuid(),
        UserId = userId,
        Action = action,
        IpAddress = ipAddress,
        LogLevel = logLevel,
        CreatedAt = DateTimeOffset.UtcNow,
    };
}
