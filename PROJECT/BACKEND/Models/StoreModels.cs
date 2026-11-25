namespace NovaPc.Api.Models;

public sealed class Category
{
    public int Id { get; set; }
    public required string Name { get; set; }
    public required string Slug { get; set; }
    public ICollection<Product> Products { get; } = new List<Product>();
}

public sealed class Product
{
    public required string Id { get; set; }
    public int CategoryId { get; set; }
    public Category Category { get; set; } = null!;
    public required string Type { get; set; }
    public required string Name { get; set; }
    public required string Image { get; set; }
    public long Price { get; set; }
    public long OldPrice { get; set; }
    public required string Badge { get; set; }
    public decimal Rating { get; set; }
    public int Reviews { get; set; }
    public required string Description { get; set; }
    public int InStock { get; set; }
    public string? Socket { get; set; }
    public string[] Specs { get; set; } = [];
    public bool IsActive { get; set; } = true;
}

public sealed class User
{
    public Guid Id { get; set; }
    public int RoleId { get; set; }
    public required string FullName { get; set; }
    public required string Email { get; set; }
    public required string PasswordHash { get; set; }
    public string? Phone { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
    public bool IsActive { get; set; }
}

public sealed class Order
{
    public Guid Id { get; set; }
    public Guid? UserId { get; set; }
    public required string CustomerName { get; set; }
    public required string Phone { get; set; }
    public string? Email { get; set; }
    public required string Address { get; set; }
    public string? Note { get; set; }
    public required string PaymentMethod { get; set; }
    public required string Status { get; set; }
    public string? PromotionCode { get; set; }
    public string? CancellationReason { get; set; }
    public long DiscountAmount { get; set; }
    public long Total { get; set; }
    public DateTime CreatedAt { get; set; }
    public ICollection<OrderItem> Items { get; } = new List<OrderItem>();
}

public sealed class Promotion
{
    public Guid Id { get; set; }
    public required string Code { get; set; }
    public required string Description { get; set; }
    public decimal? DiscountPercent { get; set; }
    public long? DiscountAmount { get; set; }
    public long MinimumOrderAmount { get; set; }
    public long? MaximumDiscountAmount { get; set; }
    public DateTimeOffset StartsAt { get; set; }
    public DateTimeOffset EndsAt { get; set; }
    public bool IsActive { get; set; }
}

public sealed class AssemblyRequest
{
    public Guid Id { get; set; }
    public required string CustomerName { get; set; }
    public required string Phone { get; set; }
    public string? Email { get; set; }
    public required string ServiceLevel { get; set; }
    public required string Status { get; set; }
    public string? Notes { get; set; }
    public string[] ProductIds { get; set; } = [];
    public long PartsEstimate { get; set; }
    public long ServiceFee { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
}

public sealed class AiConversation
{
    public Guid Id { get; set; }
    public Guid? UserId { get; set; }
    public required string Title { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
    public ICollection<AiMessage> Messages { get; } = new List<AiMessage>();
}

public sealed class AiMessage
{
    public Guid Id { get; set; }
    public Guid ConversationId { get; set; }
    public AiConversation Conversation { get; set; } = null!;
    public required string Role { get; set; }
    public required string Content { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
}

public sealed class OrderItem
{
    public Guid Id { get; set; }
    public Guid OrderId { get; set; }
    public Order Order { get; set; } = null!;
    public required string ProductId { get; set; }
    public required string ProductName { get; set; }
    public long UnitPrice { get; set; }
    public int Quantity { get; set; }
}
