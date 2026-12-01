using System.Text.Json;
using NovaPc.Api.Contracts;
using NovaPc.Api.Models;

namespace NovaPc.Api.Services;

public sealed class CatalogDetails
{
    public string Type { get; set; } = "";
    public string? Warranty { get; set; }
    public decimal OldPrice { get; set; }
    public string Badge { get; set; } = "";
    public decimal Rating { get; set; }
    public int Reviews { get; set; }
    public string Description { get; set; } = "";
    public string? Socket { get; set; }
    public string? RamType { get; set; }
    public int? Wattage { get; set; }
    public string[] Specs { get; set; } = [];
}

public sealed class ShippingSnapshot
{
    public string Name { get; set; } = "";
    public string Phone { get; set; } = "";
    public string? Email { get; set; }
    public string Address { get; set; } = "";
    public string? Note { get; set; }
    public GhnShipment? Ghn {get;set;}
    public string? Method { get; set; }
}

public static class CatalogMapper
{
    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web);

    public static CatalogDetails Read(Product product)
    {
        if (string.IsNullOrWhiteSpace(product.Specification?.Specs))
        {
            return new CatalogDetails { Type = product.Category?.Name ?? "" };
        }

        try
        {
            return JsonSerializer.Deserialize<CatalogDetails>(product.Specification.Specs, JsonOptions) ?? new CatalogDetails();
        }
        catch
        {
            return new CatalogDetails { Type = product.Category?.Name ?? "" };
        }
    }

    public static void Write(Product product, CatalogDetails details)
    {
        var json = JsonSerializer.Serialize(details, JsonOptions);
        if (product.Specification is null)
        {
            product.Specification = new ProductSpecification { ProductId = product.Id, Specs = json };
        }
        else
        {
            product.Specification.Specs = json;
        }
    }

    public static ProductDto ToProductDto(Product product)
    {
        var details = Read(product);
        var orderedImages = product.Images?
            .OrderByDescending(i => i.IsPrimary)
            .ThenBy(i => i.DisplayOrder)
            .Select(i => i.ImageUrl)
            .Where(u => !string.IsNullOrWhiteSpace(u))
            .Distinct()
            .ToList() ?? new List<string>();
        var primaryImage = orderedImages.FirstOrDefault() ?? product.ThumbnailUrl ?? "";
        if (orderedImages.Count == 0 && !string.IsNullOrWhiteSpace(primaryImage))
        {
            orderedImages.Add(primaryImage);
        }

        return new ProductDto(
            product.Slug,
            product.Sku,
            product.Brand,
            product.Category.Name,
            string.IsNullOrWhiteSpace(details.Type) ? product.Category.Name : details.Type,
            product.Name,
            primaryImage,
            DecimalToLong(product.Price),
            DecimalToLong(details.OldPrice),
            details.Badge,
            details.Rating,
            details.Reviews,
            details.Description,
            product.StockQuantity,
            details.Socket,
            details.RamType,
            details.Wattage,
            details.Specs ?? [],
            orderedImages, Warranty: details.Warranty);
    }

    public static AdminProductDto ToAdminProductDto(Product product)
    {
        var dto = ToProductDto(product);
        return new AdminProductDto(
            dto.Id,
            product.CategoryId.ToString(),
            dto.Category,
            dto.Type,
            dto.Name,
            dto.Image,
            dto.Price,
            dto.OldPrice,
            dto.Badge,
            dto.Rating,
            dto.Reviews,
            dto.Description,
            dto.InStock,
            dto.Socket,
            dto.Specs,
            product.IsActive, dto.Brand, dto.RamType, dto.Wattage, dto.Warranty);
    }

    public static string WriteShipping(ShippingSnapshot snapshot) => JsonSerializer.Serialize(snapshot, JsonOptions);

    public static ShippingSnapshot ReadShipping(string value)
    {
        try
        {
            return JsonSerializer.Deserialize<ShippingSnapshot>(value, JsonOptions) ?? new ShippingSnapshot { Address = value };
        }
        catch (JsonException)
        {
            return new ShippingSnapshot { Address = value };
        }
    }

    public static long DecimalToLong(decimal value) => decimal.ToInt64(decimal.Round(value, 0));

    public static string ToStatusLabel(OrderStatus status) => status switch
    {
        OrderStatus.Pending => "Chờ xác nhận",
        OrderStatus.Processing => "Đang xử lý",
        OrderStatus.Shipping => "Đang giao",
        OrderStatus.Delivered => "Hoàn thành",
        OrderStatus.Cancelled => "Đã hủy",
        OrderStatus.ReturnProcessing => "Đang xử lý đổi trả",
        _ => status.ToString(),
    };

    public static bool TryParseStatus(string? label, out OrderStatus status)
    {
        status = label switch
        {
            "Chờ xác nhận" or "PENDING" => OrderStatus.Pending,
            "Đang xử lý" or "PROCESSING" => OrderStatus.Processing,
            "Đang giao" or "SHIPPING" => OrderStatus.Shipping,
            "Hoàn thành" or "DELIVERED" => OrderStatus.Delivered,
            "Đã hủy" or "CANCELLED" => OrderStatus.Cancelled,
            "Đang xử lý đổi trả" or "RETURN_PROCESSING" => OrderStatus.ReturnProcessing,
            _ => OrderStatus.Pending,
        };
        return label is "Chờ xác nhận" or "PENDING" or "Đang xử lý" or "PROCESSING" or "Đang giao" or "SHIPPING" or "Hoàn thành" or "DELIVERED" or "Đã hủy" or "CANCELLED" or "Đang xử lý đổi trả" or "RETURN_PROCESSING";
    }
}
