namespace NovaPc.Api.Models;

public enum UserRole
{
    Customer,
    Staff,
    Manager,
    Admin,
}

public enum OrderStatus
{
    Pending,
    Processing,
    Shipping,
    Delivered,
    Cancelled,
    ReturnProcessing,
}

public enum TicketStatus
{
    Open,
    Pending,
    Resolved,
    Closed,
}

public sealed class User
{
    public Guid Id { get; set; }
    public required string Email { get; set; }
    public required string PasswordHash { get; set; }
    public required string FullName { get; set; }
    public string? Phone { get; set; }
    public string? AvatarUrl { get; set; }
    public UserRole Role { get; set; } = UserRole.Customer;
    public bool IsActive { get; set; } = true;
    public bool EmailVerificationPending { get; set; }
    public int FailedLoginAttempts { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
    public DateTimeOffset UpdatedAt { get; set; }
    public ICollection<UserSession> Sessions { get; } = new List<UserSession>();
    public ICollection<UserAddress> Addresses { get; } = new List<UserAddress>();
    public Cart? Cart { get; set; }

    public void UpdateProfile(string fullName, string email, string? phone)
    {
        FullName = fullName;
        Email = email;
        Phone = phone;
        UpdatedAt = DateTimeOffset.UtcNow;
    }

    public void RegisterFailedLogin()
    {
        FailedLoginAttempts++;
        UpdatedAt = DateTimeOffset.UtcNow;
    }

    public void ResetFailedLogin()
    {
        FailedLoginAttempts = 0;
        UpdatedAt = DateTimeOffset.UtcNow;
    }
}

public sealed class UserSession
{
    public Guid Id { get; set; }
    public Guid UserId { get; set; }
    public User User { get; set; } = null!;
    public required string RefreshToken { get; set; }
    public string? IpAddress { get; set; }
    public string? UserAgent { get; set; }
    public DateTimeOffset ExpiresAt { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
    public bool IsExpired => DateTimeOffset.UtcNow >= ExpiresAt;
}

public sealed class UserAddress
{
    public Guid Id { get; set; }
    public Guid UserId { get; set; }
    public User User { get; set; } = null!;
    public required string RecipientName { get; set; }
    public required string Phone { get; set; }
    public required string Province { get; set; }
    public required string District { get; set; }
    public required string AddressDetail { get; set; }
    public bool IsDefault { get; set; }
    public DateTimeOffset CreatedAt { get; set; }

    public void SetAsDefault() => IsDefault = true;
}

public sealed class Category
{
    public Guid Id { get; set; }
    public Guid? ParentId { get; set; }
    public Category? Parent { get; set; }
    public required string Name { get; set; }
    public required string Slug { get; set; }
    public ICollection<Category> Children { get; } = new List<Category>();
    public ICollection<Product> Products { get; } = new List<Product>();

    public IReadOnlyList<Category> GetSubCategories() => Children.OrderBy(category => category.Name).ToList();
}

public sealed class Product
{
    public Guid Id { get; set; }
    public Guid CategoryId { get; set; }
    public Category Category { get; set; } = null!;
    public required string Name { get; set; }
    public required string Slug { get; set; }
    public required string Sku { get; set; }
    public decimal Price { get; set; }
    public string? Brand { get; set; }
    public int StockQuantity { get; set; }
    public string? ThumbnailUrl { get; set; }
    public string? SourceUrl { get; set; }
    public bool IsActive { get; set; } = true;
    public DateTimeOffset CreatedAt { get; set; }
    public DateTimeOffset UpdatedAt { get; set; }
    public ProductSpecification? Specification { get; set; }
    public Cpu? Cpu { get; set; }
    public Mainboard? Mainboard { get; set; }
    public Ram? Ram { get; set; }
    public Gpu? Gpu { get; set; }
    public Ssd? Ssd { get; set; }
    public Hdd? Hdd { get; set; }
    public Psu? Psu { get; set; }
    public PcCase? PcCase { get; set; }
    public CpuCooler? CpuCooler { get; set; }
    public ICollection<ProductImage> Images { get; } = new List<ProductImage>();
    public ICollection<ProductEmbedding> Embeddings { get; } = new List<ProductEmbedding>();

    public bool IsAvailable(int quantity = 1) => IsActive && StockQuantity >= quantity;

    public void DecreaseStock(int quantity)
    {
        if (quantity < 1 || StockQuantity < quantity)
        {
            throw new InvalidOperationException("Số lượng tồn kho không đủ.");
        }

        StockQuantity -= quantity;
        UpdatedAt = DateTimeOffset.UtcNow;
    }
}

public sealed class Cpu
{
    public int CpuId { get; set; }
    public Guid? ProductId { get; set; }
    public Product? Product { get; set; }
    public required string ModelName { get; set; }
    public required string Brand { get; set; }
    public string? Series { get; set; }
    public string? Architecture { get; set; }
    public required string Socket { get; set; }
    public int TotalCores { get; set; }
    public int? PCores { get; set; }
    public int? ECores { get; set; }
    public int Threads { get; set; }
    public decimal BaseClockGhz { get; set; }
    public decimal? BoostClockGhz { get; set; }
    public decimal? L2CacheMb { get; set; }
    public decimal? L3CacheMb { get; set; }
    public int TdpWatts { get; set; }
    public int? MaxTdpWatts { get; set; }
    public string? LithographyNm { get; set; }
    public string? IntegratedGraphics { get; set; }
    public string? SupportedRam { get; set; }
    public string? PcieVersion { get; set; }
    public int? ReleaseYear { get; set; }
    public decimal? PriceUsd { get; set; }
}

public sealed class Mainboard
{
    public int Id { get; set; }
    public Guid? ProductId { get; set; }
    public Product? Product { get; set; }
    public required string ModelName { get; set; }
    public required string Brand { get; set; }
    public required string Chipset { get; set; }
    public required string Socket { get; set; }
    public required string FormFactor { get; set; }
    public required string RamType { get; set; }
    public int RamSlots { get; set; }
    public int MaxRamGb { get; set; }
    public int? MaxRamSpeedMhz { get; set; }
    public int? PcieX16Slots { get; set; }
    public string? PcieVersion { get; set; }
    public int? M2Slots { get; set; }
    public int? SataPorts { get; set; }
    public string? VrmPhases { get; set; }
    public bool HasWifi { get; set; }
    public string? WifiStandard { get; set; }
    public string? LanSpeed { get; set; }
    public string? AudioCodec { get; set; }
    public int? ReleaseYear { get; set; }
    public decimal? PriceUsd { get; set; }
}

public sealed class Ram
{
    public int Id { get; set; }
    public Guid? ProductId { get; set; }
    public Product? Product { get; set; }
    public required string ModelName { get; set; }
    public required string Brand { get; set; }
    public string? Series { get; set; }
    public required string RamType { get; set; }
    public required string FormFactor { get; set; }
    public int TotalCapacityGb { get; set; }
    public int StickCount { get; set; }
    public int CapacityPerStickGb { get; set; }
    public int SpeedMhz { get; set; }
    public int? CasLatency { get; set; }
    public string? Timings { get; set; }
    public decimal? Voltage { get; set; }
    public string? OverclockProfile { get; set; }
    public bool? EccSupport { get; set; }
    public bool? HasHeatsink { get; set; } = true;
    public bool? HasRgb { get; set; }
    public string? Color { get; set; }
    public int? ReleaseYear { get; set; }
    public decimal? PriceUsd { get; set; }
}

public sealed class Gpu
{
    public int GpuId { get; set; }
    public Guid? ProductId { get; set; }
    public Product? Product { get; set; }
    public required string ModelName { get; set; }
    public required string ChipsetBrand { get; set; }
    public string? BoardPartner { get; set; }
    public required string Chipset { get; set; }
    public string? Architecture { get; set; }
    public int? CoresCount { get; set; }
    public int? BaseClockMhz { get; set; }
    public int? BoostClockMhz { get; set; }
    public int VramGb { get; set; }
    public required string VramType { get; set; }
    public int? MemoryBusBit { get; set; }
    public required string PcieInterface { get; set; }
    public string? DisplayOutputs { get; set; }
    public int TdpWatts { get; set; }
    public int RecommendedPsuWatts { get; set; }
    public string? PowerConnectors { get; set; }
    public int? LengthMm { get; set; }
    public decimal? SlotWidth { get; set; }
    public string? CoolingType { get; set; }
    public int? ReleaseYear { get; set; }
    public decimal? PriceUsd { get; set; }
}

public sealed class Ssd
{
    public int SsdId { get; set; }
    public Guid? ProductId { get; set; }
    public Product? Product { get; set; }
    public required string ModelName { get; set; }
    public required string Brand { get; set; }
    public string? Series { get; set; }
    public int CapacityGb { get; set; }
    public string? FormFactor { get; set; }
    public string? Interface { get; set; }
    public string? Protocol { get; set; }
    public string? NandType { get; set; }
    public bool? HasDram { get; set; }
    public int? ReadSpeedMbps { get; set; }
    public int? WriteSpeedMbps { get; set; }
    public int? Tbw { get; set; }
    public bool? HasHeatsink { get; set; }
    public int? ReleaseYear { get; set; }
    public decimal? PriceUsd { get; set; }
}

public sealed class Hdd
{
    public int HddId { get; set; }
    public Guid? ProductId { get; set; }
    public Product? Product { get; set; }
    public required string ModelName { get; set; }
    public required string Brand { get; set; }
    public string? Series { get; set; }
    public decimal CapacityTb { get; set; }
    public required string FormFactor { get; set; }
    public required string Interface { get; set; }
    public int? Rpm { get; set; }
    public int? CacheMb { get; set; }
    public string? RecordingTech { get; set; }
    public int? MaxTransferRateMbps { get; set; }
    public string? UseCase { get; set; }
    public int? WorkloadRateTbPerYear { get; set; }
    public int? ReleaseYear { get; set; }
    public decimal? PriceUsd { get; set; }
}

public sealed class Psu
{
    public int PsuId { get; set; }
    public Guid? ProductId { get; set; }
    public Product? Product { get; set; }
    public required string ModelName { get; set; }
    public required string Brand { get; set; }
    public string? Series { get; set; }
    public int Wattage { get; set; }
    public required string EfficiencyRating { get; set; }
    public string? ModularType { get; set; }
    public required string FormFactor { get; set; }
    public string? AtxStandard { get; set; }
    public bool? Has12vhpwr { get; set; }
    public int? Pcie8PinConnectors { get; set; }
    public int? CpuEpsConnectors { get; set; } = 1;
    public int? SataConnectors { get; set; }
    public int? FanSizeMm { get; set; }
    public int? LengthMm { get; set; }
    public int? WarrantyYears { get; set; }
    public int? ReleaseYear { get; set; }
    public decimal? PriceUsd { get; set; }
}

public sealed class PcCase
{
    public int CaseId { get; set; }
    public Guid? ProductId { get; set; }
    public Product? Product { get; set; }
    public required string ModelName { get; set; }
    public required string Brand { get; set; }
    public string? CaseType { get; set; }
    public string? SupportedMoboFormFactors { get; set; }
    public string? SupportedPsuFormFactors { get; set; }
    public int? MaxGpuLengthMm { get; set; }
    public int? MaxCpuCoolerHeightMm { get; set; }
    public int? MaxPsuLengthMm { get; set; }
    public int? ExpansionSlots { get; set; } = 7;
    public int? DriveBays35 { get; set; }
    public int? DriveBays25 { get; set; }
    public int? PreinstalledFans { get; set; }
    public int? MaxRadiatorSizeMm { get; set; }
    public string? FrontPanelType { get; set; }
    public string? SidePanel { get; set; }
    public bool? HasUsbC { get; set; }
    public string? Color { get; set; }
    public int? ReleaseYear { get; set; }
    public decimal? PriceUsd { get; set; }
}

public sealed class CpuCooler
{
    public int CoolerId { get; set; }
    public Guid? ProductId { get; set; }
    public Product? Product { get; set; }
    public required string ModelName { get; set; }
    public required string Brand { get; set; }
    public required string CoolerType { get; set; }
    public string? SupportedSockets { get; set; }
    public int? MaxTdpWatts { get; set; }
    public int? HeightMm { get; set; }
    public string? TowerType { get; set; }
    public int? HeatpipesCount { get; set; }
    public int? RadiatorSizeMm { get; set; }
    public int? FanCount { get; set; }
    public int? FanSizeMm { get; set; }
    public int? MaxRpm { get; set; }
    public decimal? MaxNoiseDba { get; set; }
    public bool? HasRgb { get; set; }
    public string? Color { get; set; }
    public int? ReleaseYear { get; set; }
    public decimal? PriceUsd { get; set; }
}

public sealed class ProductSpecification
{
    public Guid ProductId { get; set; }
    public Product Product { get; set; } = null!;
    public required string Specs { get; set; }
}

public sealed class ProductImage
{
    public Guid Id { get; set; }
    public Guid ProductId { get; set; }
    public Product Product { get; set; } = null!;
    public required string ImageUrl { get; set; }
    public string? AltText { get; set; }
    public int DisplayOrder { get; set; }
    public bool IsPrimary { get; set; }
}

public sealed class ProductEmbedding
{
    public Guid Id { get; set; }
    public Guid ProductId { get; set; }
    public Product Product { get; set; } = null!;
    public required string ContentChunk { get; set; }
    public float[] Embedding { get; set; } = [];
}

public sealed class CompatibilityRule
{
    public Guid Id { get; set; }
    public Guid CategoryAId { get; set; }
    public Category CategoryA { get; set; } = null!;
    public Guid CategoryBId { get; set; }
    public Category CategoryB { get; set; } = null!;
    public required string RuleType { get; set; }
    public required string RuleExpression { get; set; }
}

public sealed class Cart
{
    public Guid Id { get; set; }
    public Guid UserId { get; set; }
    public User User { get; set; } = null!;
    public DateTimeOffset CreatedAt { get; set; }
    public DateTimeOffset UpdatedAt { get; set; }
    public ICollection<CartItem> Items { get; } = new List<CartItem>();

    public decimal GetTotalAmount() => Items.Sum(item => item.Product.Price * item.Quantity);

    public void ClearCart()
    {
        Items.Clear();
        UpdatedAt = DateTimeOffset.UtcNow;
    }
}

public sealed class CartItem
{
    public Guid Id { get; set; }
    public Guid CartId { get; set; }
    public Cart Cart { get; set; } = null!;
    public Guid ProductId { get; set; }
    public Product Product { get; set; } = null!;
    public int Quantity { get; set; }
    public DateTimeOffset CreatedAt { get; set; }

    public void UpdateQuantity(int quantity)
    {
        if (quantity < 1)
        {
            throw new InvalidOperationException("Số lượng phải lớn hơn 0.");
        }

        Quantity = quantity;
    }
}

public sealed class Voucher
{
    public Guid Id { get; set; }
    public required string Code { get; set; }
    public decimal DiscountPercent { get; set; }
    public decimal MaxDiscount { get; set; }
    public decimal MinOrderValue { get; set; }
    public DateTimeOffset ExpiresAt { get; set; }
    public bool IsActive { get; set; }

    public bool IsOrderValid(decimal subtotal, DateTimeOffset now) =>
        IsActive && ExpiresAt > now && subtotal >= MinOrderValue;

    public decimal Evaluate(decimal subtotal)
    {
        var discount = DiscountPercent > 0
            ? Math.Floor(subtotal * DiscountPercent / 100m)
            : MaxDiscount;
        return Math.Clamp(Math.Min(discount, MaxDiscount), 0, subtotal);
    }
}

public sealed class Order
{
    public Guid Id { get; set; }
    public Guid? UserId { get; set; }
    public User? User { get; set; }
    public Guid? VoucherId { get; set; }
    public Voucher? Voucher { get; set; }
    public decimal TotalAmount { get; set; }
    public decimal DiscountAmount { get; set; }
    public decimal ShippingFee { get; set; }
    public decimal FinalAmount { get; set; }
    public OrderStatus Status { get; set; } = OrderStatus.Pending;
    public required string ShippingAddress { get; set; }
    public string? TrackingCode { get; set; }
    public string? CancelReason { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
    public DateTimeOffset UpdatedAt { get; set; }
    public ICollection<OrderItem> Items { get; } = new List<OrderItem>();
    public ICollection<PaymentTransaction> Payments { get; } = new List<PaymentTransaction>();

    public void UpdateStatus(OrderStatus next)
    {
        var allowed = Status switch
        {
            OrderStatus.Pending => new[] { OrderStatus.Processing, OrderStatus.Cancelled },
            OrderStatus.Processing => new[] { OrderStatus.Shipping, OrderStatus.Cancelled },
            OrderStatus.Shipping => new[] { OrderStatus.Delivered },
            _ => Array.Empty<OrderStatus>(),
        };
        if (!allowed.Contains(next))
        {
            throw new InvalidOperationException("Trạng thái mới không hợp lệ theo quy trình xử lý đơn hàng.");
        }

        Status = next;
        UpdatedAt = DateTimeOffset.UtcNow;
    }

    public void CancelOrder(string reason)
    {
        UpdateStatus(OrderStatus.Cancelled);
        CancelReason = reason;
    }

    public void MarkReturnProcessing()
    {
        Status = OrderStatus.ReturnProcessing;
        UpdatedAt = DateTimeOffset.UtcNow;
    }
}

public sealed class OrderItem
{
    public Guid Id { get; set; }
    public Guid OrderId { get; set; }
    public Order Order { get; set; } = null!;
    public Guid ProductId { get; set; }
    public Product Product { get; set; } = null!;
    public int Quantity { get; set; }
    public decimal UnitPrice { get; set; }
}

public sealed class PaymentTransaction
{
    public Guid Id { get; set; }
    public Guid OrderId { get; set; }
    public Order Order { get; set; } = null!;
    public required string PaymentMethod { get; set; }
    public decimal Amount { get; set; }
    public string? TransactionNo { get; set; }
    public required string Status { get; set; }
    public DateTimeOffset? PaidAt { get; set; }
}

public sealed class RmaRequest
{
    public Guid Id { get; set; }
    public Guid OrderId { get; set; }
    public Order Order { get; set; } = null!;
    public required string ReturnItems { get; set; }
    public required string Reason { get; set; }
    public required string Status { get; set; }
    public required string RmaCode { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
}

public sealed class AIConsultLog
{
    public Guid Id { get; set; }
    public Guid? UserId { get; set; }
    public User? User { get; set; }
    public required string PromptText { get; set; }
    public required string AiResponseText { get; set; }
    public int? UserRating { get; set; }
    public Guid? ConvertedOrderId { get; set; }
    public Order? ConvertedOrder { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
}

public sealed class SupportTicket
{
    public Guid? AssignedStaffId { get; set; }
    public User? AssignedStaff { get; set; }
    public Guid Id { get; set; }
    public Guid UserId { get; set; }
    public User User { get; set; } = null!;
    public Guid? OrderId { get; set; }
    public Order? Order { get; set; }
    public required string IssueType { get; set; }
    public string? AttachmentName { get; set; }
    public TicketStatus Status { get; set; } = TicketStatus.Open;
    public string? ResolutionNotes { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
    public DateTimeOffset UpdatedAt { get; set; }
    public ICollection<SupportMessage> Messages { get; } = new List<SupportMessage>();
}

public sealed class SupportAttachment
{
    public Guid TicketId { get; set; }
    public SupportTicket Ticket { get; set; } = null!;
    public required byte[] Content { get; set; }
    public required string ContentType { get; set; }
}

public sealed class SupportMessage
{
    public Guid Id { get; set; }
    public Guid TicketId { get; set; }
    public SupportTicket Ticket { get; set; } = null!;
    public Guid SenderId { get; set; }
    public User Sender { get; set; } = null!;
    public required string Message { get; set; }
    public DateTimeOffset SentAt { get; set; }
}

public sealed class AssemblyRequest
{
    public Guid Id { get; set; }
    public Guid? UserId { get; set; }
    public User? User { get; set; }
    public required string CustomerName { get; set; }
    public required string Phone { get; set; }
    public string? Email { get; set; }
    public required string ServiceLevel { get; set; }
    public string[] ProductIds { get; set; } = [];
    public string? Notes { get; set; }
    public required string Status { get; set; }
    public bool NeedsCompatibilityReview { get; set; }
    public decimal PartsEstimate { get; set; }
    public decimal ServiceFee { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
}

public sealed class PCBuildSession
{
    public Guid Id { get; set; }
    public Guid? UserId { get; set; }
    public User? User { get; set; }
    public Guid[] SelectedProductIds { get; set; } = [];
    public decimal TotalEstimatedPrice { get; set; }
    public int TotalTdpWatt { get; set; }
    public required string Status { get; set; }
    public DateTimeOffset CreatedAt { get; set; }

    public void AddProduct(Guid productId)
    {
        if (!SelectedProductIds.Contains(productId))
        {
            SelectedProductIds = [.. SelectedProductIds, productId];
        }
    }

    public void RemoveProduct(Guid productId) =>
        SelectedProductIds = SelectedProductIds.Where(id => id != productId).ToArray();
}

public sealed class SystemAuditLog
{
    public Guid Id { get; set; }
    public Guid? UserId { get; set; }
    public User? User { get; set; }
    public required string Action { get; set; }
    public string? IpAddress { get; set; }
    public required string LogLevel { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
}

public sealed class SystemBackup
{
    public Guid Id { get; set; }
    public required string FileName { get; set; }
    public long FileSize { get; set; }
    public required string StorageUrl { get; set; }
    public required string Status { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
}

public sealed class AiPromptConfig
{
    public Guid Id { get; set; }
    public required string ModelName { get; set; }
    public required string SystemPrompt { get; set; }
    public decimal Temperature { get; set; } = 0.25m;
    public decimal TopP { get; set; } = 0.90m;
    public int MaxTokens { get; set; } = 1024;
    public required string ScenarioType { get; set; } // gaming | graphics | office
    public bool IsActive { get; set; } = true;
    public DateTimeOffset UpdatedAt { get; set; }
}

public sealed class AiFinetuneDataset
{
    public Guid Id { get; set; }
    public Guid? LogId { get; set; }
    public AIConsultLog? Log { get; set; }
    public required string Prompt { get; set; }
    public required string Completion { get; set; }
    public required string Status { get; set; } // QUEUED | TRAINED
    public DateTimeOffset CreatedAt { get; set; }
}

public sealed class SystemAlertConfig
{
    public Guid Id { get; set; }
    public required string Thresholds { get; set; } // JSONB
    public required string NotifyChannels { get; set; } // JSONB
    public bool IsActive { get; set; } = true;
    public DateTimeOffset UpdatedAt { get; set; }
}
