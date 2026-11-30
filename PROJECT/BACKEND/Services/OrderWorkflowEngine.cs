using NovaPc.Api.Models;

namespace NovaPc.Api.Services;

public sealed record OrderPriceBreakdown(long Subtotal, long DiscountAmount, long ShippingFee, long FinalAmount);

public sealed record StockCheckIssue(string ProductId, string ProductName, int Requested, int Available);

public sealed record WorkflowTransitionResult(
    bool Allowed,
    OrderStatus? NextStatus,
    string? ErrorMessage);

/// <summary>
/// UC09 Core Order Workflow Engine:
/// - Strict state machine (AllowedTransitions)
/// - Mandatory reason enforcement for cancellation
/// - Server-side pricing & inventory shortage verification
/// </summary>
public static class OrderWorkflowEngine
{
    private static readonly IReadOnlyDictionary<OrderStatus, OrderStatus[]> AllowedTransitions =
        new Dictionary<OrderStatus, OrderStatus[]>
        {
            [OrderStatus.Pending] = [OrderStatus.Processing, OrderStatus.Cancelled],
            [OrderStatus.Processing] = [OrderStatus.Shipping, OrderStatus.Cancelled],
            [OrderStatus.Shipping] = [OrderStatus.Delivered],
            [OrderStatus.Delivered] = [],
            [OrderStatus.Cancelled] = [],
        };

    public static IReadOnlyList<OrderStatus> GetNextAllowedStatuses(OrderStatus current) =>
        AllowedTransitions.TryGetValue(current, out var allowed) ? allowed : [];

    public static WorkflowTransitionResult ValidateTransition(OrderStatus current, OrderStatus next, string? reason)
    {
        if (current == next)
        {
            return new(false, null, $"Đơn hàng đã ở trạng thái {CatalogMapper.ToStatusLabel(current)}.");
        }

        var allowed = GetNextAllowedStatuses(current);
        if (!allowed.Contains(next))
        {
            return new(
                false,
                null,
                $"Không thể chuyển trạng thái từ \"{CatalogMapper.ToStatusLabel(current)}\" sang \"{CatalogMapper.ToStatusLabel(next)}\" theo quy trình chuẩn.");
        }

        if (next == OrderStatus.Cancelled && string.IsNullOrWhiteSpace(reason))
        {
            return new(false, null, "Bắt buộc nhập lý do khi hủy đơn hàng.");
        }

        return new(true, next, null);
    }

    public static OrderPriceBreakdown CalculatePricing(
        IEnumerable<(decimal UnitPrice, int Quantity)> items,
        Voucher? voucher = null)
    {
        var subtotalDecimal = items.Sum(i => i.UnitPrice * Math.Max(1, i.Quantity));
        var discountDecimal = voucher is not null && voucher.IsOrderValid(subtotalDecimal, DateTimeOffset.UtcNow)
            ? voucher.Evaluate(subtotalDecimal)
            : 0m;
        var shippingDecimal = OrderWorkflow.ShippingFeeFor(subtotalDecimal);
        var finalDecimal = Math.Max(0m, subtotalDecimal - discountDecimal + shippingDecimal);

        return new OrderPriceBreakdown(
            CatalogMapper.DecimalToLong(subtotalDecimal),
            CatalogMapper.DecimalToLong(discountDecimal),
            CatalogMapper.DecimalToLong(shippingDecimal),
            CatalogMapper.DecimalToLong(finalDecimal));
    }

    public static IReadOnlyList<StockCheckIssue> CheckStockAvailability(
        IReadOnlyDictionary<string, int> requestedQuantities,
        IReadOnlyDictionary<string, Product> productsBySlug)
    {
        var issues = new List<StockCheckIssue>();
        foreach (var (slug, qty) in requestedQuantities)
        {
            if (!productsBySlug.TryGetValue(slug, out var product) || !product.IsActive)
            {
                issues.Add(new(slug, product?.Name ?? slug, qty, 0));
                continue;
            }
            if (product.StockQuantity < qty)
            {
                issues.Add(new(slug, product.Name, qty, product.StockQuantity));
            }
        }
        return issues;
    }

    public static string FormatAuditAction(Guid orderId, OrderStatus? from, OrderStatus to, string? reason)
    {
        var shortCode = $"#DH{orderId.ToString("N")[..8].ToUpperInvariant()}";
        var transition = from is null
            ? $"Tiếp nhận đơn {shortCode} [{CatalogMapper.ToStatusLabel(to)}]"
            : $"Đơn {shortCode}: {CatalogMapper.ToStatusLabel(from.Value)} -> {CatalogMapper.ToStatusLabel(to)}";
        return string.IsNullOrWhiteSpace(reason) ? transition : $"{transition} | Lý do: {reason.Trim()}";
    }
}
