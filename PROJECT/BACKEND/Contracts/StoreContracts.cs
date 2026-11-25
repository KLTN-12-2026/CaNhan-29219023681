namespace NovaPc.Api.Contracts;

public sealed record ProductDto(
    string Id,
    string Category,
    string Type,
    string Name,
    string Image,
    long Price,
    long OldPrice,
    string Badge,
    decimal Rating,
    int Reviews,
    string Description,
    int InStock,
    string? Socket,
    string[] Specs);

public sealed record CategoryDto(int Id, string Name, string Slug);

public sealed record CreateOrderRequest(
    string CustomerName,
    string Phone,
    string? Email,
    string Address,
    string? Note,
    string PaymentMethod,
    IReadOnlyList<OrderLineRequest> Items,
    string? PromotionCode);

public sealed record OrderLineRequest(string ProductId, int Quantity);

public sealed record OrderCreatedDto(Guid Id, string Status, long Total, DateTime CreatedAt, long DiscountAmount, string? PromotionCode);

public sealed record BuildSuggestionRequest(long Budget, string Purpose);

public sealed record PromotionDto(
    string Code,
    string Description,
    decimal? DiscountPercent,
    long? DiscountAmount,
    long MinimumOrderAmount,
    long? MaximumDiscountAmount,
    DateTimeOffset EndsAt);

public sealed record ValidatePromotionRequest(string Code, long Subtotal);

public sealed record PromotionValidationDto(PromotionDto Promotion, long DiscountAmount);

public sealed record CreateAssemblyRequest(
    string CustomerName,
    string Phone,
    string? Email,
    string ServiceLevel,
    string[] ProductIds,
    string? Notes);

public sealed record AssemblyRequestCreatedDto(
    Guid Id,
    string Status,
    long PartsEstimate,
    long ServiceFee,
    DateTimeOffset CreatedAt);

public sealed record RegisterRequest(string FullName, string Email, string Password);

public sealed record LoginRequest(string Email, string Password);

public sealed record UpdateProfileRequest(string FullName, string Email, string? Phone);

public sealed record ChangePasswordRequest(string CurrentPassword, string NewPassword);

public sealed record UserProfileDto(Guid Id, string FullName, string Email, string? Phone);

public sealed record AuthenticatedUserDto(string AccessToken, DateTime ExpiresAt, UserProfileDto User);

public sealed record CustomerOrderDto(
    Guid Id,
    string Status,
    long Total,
    long DiscountAmount,
    string? PromotionCode,
    DateTime CreatedAt,
    string CustomerName,
    string Phone,
    string? Email,
    string Address,
    string? Note,
    string PaymentMethod,
    string? CancellationReason,
    IReadOnlyList<CustomerOrderItemDto> Items);

public sealed record CustomerOrderItemDto(string ProductId, string ProductName, long UnitPrice, int Quantity);

public sealed record CancelCustomerOrderRequest(string Reason);

public sealed record AdminOrderDto(
    Guid Id,
    string CustomerName,
    string Phone,
    DateTime CreatedAt,
    long Total,
    string Status);

public sealed record AdminProductDto(
    string Id,
    int CategoryId,
    string Category,
    string Type,
    string Name,
    string Image,
    long Price,
    long OldPrice,
    string Badge,
    decimal Rating,
    int Reviews,
    string Description,
    int InStock,
    string? Socket,
    string[] Specs,
    bool IsActive);

public sealed record AdminProductRequest(
    int CategoryId,
    string? Type,
    string? Name,
    string? Image,
    long Price,
    long OldPrice,
    string? Badge,
    decimal Rating,
    int Reviews,
    string? Description,
    int InStock,
    string? Socket,
    string[]? Specs,
    bool IsActive);

public sealed record CreateAdminProductRequest(
    string? Id,
    int CategoryId,
    string? Type,
    string? Name,
    string? Image,
    long Price,
    long OldPrice,
    string? Badge,
    decimal Rating,
    int Reviews,
    string? Description,
    int InStock,
    string? Socket,
    string[]? Specs,
    bool IsActive);

public sealed record UpdateProductStockRequest(int InStock);

public sealed record UpdateOrderStatusRequest(string Status);

public sealed record AiChatRequest(string Message, Guid? ConversationId);

public sealed record AiChatResponse(Guid ConversationId, string Reply, IReadOnlyList<ProductDto> SuggestedProducts);
