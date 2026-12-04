namespace NovaPc.Api.Contracts;

public sealed record ProductDto(
    string Id,
    string Sku,
    string? Brand,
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
    string? RamType,
    int? Wattage,
    string[] Specs,
    IReadOnlyList<string>? Images = null,
    long SoldQuantity = 0,
    string? Warranty = null);

public sealed record CategoryDto(string Id, string Name, string Slug);

public sealed record CreateOrderRequest(
    string CustomerName,
    string Phone,
    string? Email,
    string Address,
    string? Note,
    string PaymentMethod,
    IReadOnlyList<OrderLineRequest> Items,
    string? PromotionCode,
    string? ShippingMethod = null,
    Guid? RequestId = null, long? ExpectedShippingFee = null, NovaPc.Api.Services.GhnDestination? GhnDestination = null);

public sealed record CartChange(string Mode, IReadOnlyList<OrderLineRequest> Items);

public sealed record OrderLineRequest(string ProductId, int Quantity);

public sealed record OrderCreatedDto(Guid Id, string Status, long Total, DateTime CreatedAt, long DiscountAmount, string? PromotionCode, string OrderCode, long ShippingFee);

public sealed record BuildSuggestionRequest(
    long Budget,
    string Purpose,
    bool IncludeMonitor = false,
    IReadOnlyList<string>? SelectedSlots = null,
    string? Requirements = null, Dictionary<string,string>? Locked = null, bool Economy = false);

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

public sealed record AssemblyRequestDto(
    Guid Id, string Status, bool NeedsCompatibilityReview,
    string CustomerName, string Phone, string? Email, string ServiceLevel,
    string[] ProductIds, string? Notes, long PartsEstimate, long ServiceFee, DateTimeOffset CreatedAt);

public sealed record UpdateAssemblyStatusRequest(string Status, string PreviousStatus);

public sealed record RegisterRequest(string FullName, string Email, string Password, string? Phone = null);

public sealed record RegisterPendingDto(string Email, int OtpExpiresInSeconds, string? DevOtp = null);

public sealed record VerifyOtpRequest(string Email, string Otp);

public sealed record ResendOtpRequest(string Email);

public sealed record ResetPasswordRequest(string Email, string Otp, string NewPassword);

public sealed record LoginRequest(
    string Email,
    string Password,
    bool? CaptchaVerified = null,
    string? CaptchaToken = null);

public sealed record GoogleLoginRequest(string Code, string RedirectUri);

public sealed record UpdateProfileRequest(string FullName, string? Email = null, string? Phone = null, string? AvatarUrl = null);

public sealed record ChangePasswordRequest(string CurrentPassword, string NewPassword);

public sealed record UserProfileDto(Guid Id, string FullName, string Email, string? Phone, string Role, string? AvatarUrl = null);

public sealed record UserAddressDto(
    Guid Id,
    string RecipientName,
    string Phone,
    string Province,
    string District,
    string AddressDetail,
    bool IsDefault,
    DateTimeOffset CreatedAt);

public sealed record UpsertUserAddressRequest(
    string RecipientName,
    string Phone,
    string Province,
    string District,
    string AddressDetail,
    bool IsDefault);

public sealed record AuthenticatedUserDto(
    string AccessToken,
    DateTime ExpiresAt,
    UserProfileDto User,
    string RedirectPath = "/");

public sealed record CustomerOrderDto(
    Guid Id,
    string OrderCode,
    string Status,
    string StatusCode,
    long Subtotal,
    long ShippingFee,
    long Total,
    long DiscountAmount,
    string? PromotionCode,
    DateTime CreatedAt,
    DateTime UpdatedAt,
    string CustomerName,
    string Phone,
    string? Email,
    string Address,
    string? Note,
    string PaymentMethod,
    string PaymentStatus,
    string? TrackingCode,
    string? CancellationReason,
    IReadOnlyList<CustomerOrderItemDto> Items,
    string? ShippingMethod = null);

public sealed record CustomerOrderItemDto(
    string ProductId,
    string Sku,
    string ProductName,
    string Image,
    string Warranty,
    long UnitPrice,
    int Quantity,
    int InStock,
    bool IsActive);

public sealed record PagedCustomerOrdersDto(
    IReadOnlyList<CustomerOrderDto> Items,
    int TotalCount,
    int Page,
    int PageSize,
    int TotalPages,
    IReadOnlyDictionary<string, int> StatusCounts);

public sealed record ReorderAddedItemDto(ProductDto Product, int Quantity);

public sealed record ReorderSkippedItemDto(string ProductId, string ProductName, string Reason);

public sealed record ReorderResultDto(
    IReadOnlyList<ReorderAddedItemDto> AddedItems,
    IReadOnlyList<ReorderSkippedItemDto> SkippedItems,
    int TotalCartItems);

public sealed record ShippingTrackEventDto(DateTimeOffset Timestamp, string Title, string Description, string Location);

public sealed record ShippingTrackDto(
    string? TrackingCode,
    string? Carrier,
    string StatusCode,
    string StatusLabel,
    IReadOnlyList<ShippingTrackEventDto> Events);

public sealed record CustomerReturnRequest(string Reason, IReadOnlyList<OrderLineRequest>? Items);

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
    string CategoryId,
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
    bool IsActive,
    string? Brand = null,
    string? RamType = null,
    int? Wattage = null,
    string? Warranty = null);

public sealed record AdminProductRequest(
    string CategoryId,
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
    bool IsActive,
    string? Brand = null,
    string? RamType = null,
    int? Wattage = null,
    string? Warranty = null);

public sealed record CreateAdminProductRequest(
    string? Id,
    string CategoryId,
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
    bool IsActive,
    string? Brand = null,
    string? RamType = null,
    int? Wattage = null,
    string? Warranty = null);

public sealed record UpdateProductStockRequest(int InStock);

public sealed record UpdateOrderStatusRequest(string Status, string? Reason = null, string? TrackingCode = null);

public sealed record StaffOrderItemDto(
    string ProductId,
    string Sku,
    string ProductName,
    long UnitPrice,
    int Quantity,
    int InStock);

public sealed record StaffOrderDto(
    Guid Id,
    string OrderCode,
    string Status,
    long Total,
    long DiscountAmount,
    string? PromotionCode,
    DateTime CreatedAt,
    DateTime UpdatedAt,
    string CustomerName,
    string Phone,
    string? Email,
    string Address,
    string? Note,
    string PaymentMethod,
    string? CancellationReason,
    IReadOnlyList<StaffOrderItemDto> Items,
    string? ShippingMethod = null, string? PaymentStatus = null, string? TransferMemo = null, string? TrackingCode = null, string? ParcelDescription = null);

public sealed record StaffTicketMessageDto(
    Guid Id,
    Guid SenderId,
    string SenderName,
    string SenderRole,
    string Message,
    DateTimeOffset SentAt);

public sealed record StaffTicketDto(
    Guid Id,
    Guid UserId,
    string CustomerName,
    string CustomerEmail,
    string? CustomerPhone,
    Guid? OrderId,
    string IssueType,
    string Status,
    string? ResolutionNotes,
    DateTimeOffset CreatedAt,
    DateTimeOffset UpdatedAt,
    IReadOnlyList<StaffTicketMessageDto> Messages,
    string? AttachmentName = null,
    string? AssignedStaffName = null);

public sealed record ReplySupportTicketRequest(string Message);

public sealed record ResolveSupportTicketRequest(string? ResolutionNotes = null);

public sealed record AiChatRequest(string Message, Guid? ConversationId);

public sealed record BuildCheckRequest(string[]? ProductIds);

public sealed record AiChatResponse(Guid ConversationId, string Reply, IReadOnlyList<ProductDto> SuggestedProducts);

public sealed record AiConsultRequest(string PromptText, IReadOnlyList<string>? RecentMessages = null, IReadOnlyList<string>? PreviousProductIds = null, string? LastAnswer = null);

public sealed record AiConsultResponse(
    Guid ConsultLogId,
    string Reply,
    string? BuildTitle,
    string? Analysis,
    bool IsCompatible,
    string? CompatibilitySummary,
    long TotalPrice,
    int TotalTdp,
    int RecommendedPsuWatt,
    IReadOnlyList<ProductDto> RecommendedProducts);

public sealed record RateAiLogRequest(int Rating);

public sealed record BulkCartItemsRequest(IReadOnlyList<string> ProductIds);

public sealed record BulkCartResultDto(
    IReadOnlyList<ReorderAddedItemDto> AddedItems,
    IReadOnlyList<ReorderSkippedItemDto> SkippedItems,
    int TotalCartItems);

public sealed record PcBuilderReviewRequest(
    IReadOnlyList<NovaPc.Api.Services.BuildPartInput> Parts,
    string? UseCase = "Gaming",
    string? TargetResolution = "1440p");

public sealed record PcBuilderSuggestRequest(
    long BudgetVnd,
    string UseCase,
    string? TargetResolution = "1440p");

public sealed record PcBuilderExportRequest(
    IReadOnlyList<NovaPc.Api.Services.BuildPartInput> Parts,
    string? BuildCode = null,
    string? ShareUrl = null,
    string? TargetResolution = "1440p");

public sealed record OrderAuditLogDto(
    Guid Id,
    string Action,
    string LogLevel,
    DateTimeOffset CreatedAt);

public sealed record CreateSupportTicketV1Request(
    Guid? OrderId,
    string IssueType,
    string Message,
    string? AttachmentUrl = null);

public sealed record SaveTicketNotesRequest(string ResolutionNotes);

public sealed record StaffTicketPastItemDto(
    Guid Id,
    string TicketCode,
    string IssueType,
    string Status,
    DateTimeOffset CreatedAt);

public sealed record RmaSummaryDto(
    Guid Id,
    string RmaCode,
    Guid OrderId,
    string Reason,
    string Status,
    DateTimeOffset CreatedAt);

public sealed record StaffTicketDetails360Dto(
    StaffTicketDto Ticket,
    string TicketCode,
    string? CustomerAddress,
    StaffOrderDto? LinkedOrder,
    IReadOnlyList<StaffTicketPastItemDto> PastTickets,
    IReadOnlyList<RmaSummaryDto> LinkedRmas);

public sealed record ProductSpecLookupDto(
    string Id,
    string Sku,
    string Category,
    string Name,
    long Price,
    int InStock,
    string? Socket,
    string? RamType,
    int? Wattage,
    string[] Specs,
    IReadOnlyList<string>? Images = null);

public sealed record CreateStaffRmaRequest(
    Guid OrderId,
    Guid? TicketId,
    IReadOnlyList<string> ReturnItems,
    string Reason,
    string AssessmentResult,
    string ResolutionOption,
    string? InternalNotes = null);

public sealed record CreateStaffRmaResponse(
    Guid Id,
    string RmaCode,
    Guid OrderId,
    string OrderStatus,
    string Status,
    string ResolutionOption,
    string ReturnInstructions,
    DateTimeOffset CreatedAt);

// UC12: AI Knowledge Base, Compatibility Rules, Prompt Configs, Logs & Fine-tune
public sealed record AiAdminOverviewDto(
    int TotalVectors,
    int ActiveProductsCount,
    string EmbeddingModel,
    DateTimeOffset? LastSyncedAt,
    decimal? AccuracyPercent,
    int TotalConsultLogs,
    int PositiveLogs,
    int NegativeLogs,
    int ActiveCompatibilityRules,
    int TotalCompatibilityRules,
    int FinetuneDatasetCount,
    int FinetuneQueuedCount);

public sealed record CompatibilityRuleDto(
    Guid Id,
    Guid CategoryAId,
    string CategoryAName,
    Guid CategoryBId,
    string CategoryBName,
    string RuleType,
    string RuleExpression,
    bool Enabled);

public sealed record UpsertCompatibilityRuleRequest(
    Guid CategoryAId,
    Guid CategoryBId,
    string RuleType,
    string RuleExpression,
    bool Enabled = true);

public sealed record AiPromptConfigDto(
    Guid Id,
    string ModelName,
    string SystemPrompt,
    decimal Temperature,
    decimal TopP,
    int MaxTokens,
    string ScenarioType,
    bool IsActive,
    DateTimeOffset UpdatedAt);

public sealed record UpdateAiPromptRequest(
    string ModelName,
    string SystemPrompt,
    decimal Temperature,
    decimal TopP,
    int MaxTokens,
    string ScenarioType);

public sealed record AiConsultLogAdminDto(
    Guid Id,
    Guid? UserId,
    string? CustomerEmail,
    string PromptText,
    string AiResponseText,
    int? UserRating,
    DateTimeOffset CreatedAt);

public sealed record AddFinetuneSampleRequest(Guid? LogId, string? Prompt, string CorrectedAnswer);

public sealed record AiFinetuneSampleDto(
    Guid Id,
    Guid? LogId,
    string Prompt,
    string Completion,
    string Status,
    DateTimeOffset CreatedAt);

public sealed record PromptPlaygroundRequest(string TestPrompt, string ScenarioType);

// UC13: Business Dashboard Reports & AI Analytics
public sealed record RevenuePointDto(string Label, long Revenue, int Orders);

public sealed record LowStockProductDto(string Id, string Sku, string Name, int StockQuantity);

public sealed record TopSellingProductDto(
    int Rank,
    string Id,
    string Sku,
    string Name,
    string Category,
    int TotalSold,
    long Revenue,
    decimal SharePercent);

public sealed record BusinessDashboardReportDto(
    string Period,
    DateTimeOffset From,
    DateTimeOffset To,
    long TotalRevenue,
    decimal RevenueGrowthPercent,
    int TotalOrders,
    decimal OrdersGrowthPercent,
    long AverageOrderValue,
    int LowStockCount,
    bool HasData,
    IReadOnlyList<RevenuePointDto> RevenueSeries,
    IReadOnlyList<LowStockProductDto> LowStockProducts,
    IReadOnlyList<TopSellingProductDto> TopProducts);

public sealed record FunnelStageDto(string Label, int Count, decimal Percent);

public sealed record AiAnalyticsReportDto(
    string Period,
    DateTimeOffset From,
    DateTimeOffset To,
    int TotalAiSessions,
    int PcBuildSessions,
    int AiOrders,
    decimal ConversionRatePercent,
    long AiRevenue,
    long AiAverageOrderValue,
    long RegularAverageOrderValue,
    IReadOnlyList<FunnelStageDto> Funnel);

public sealed record ExportBusinessReportRequest(
    string Format,
    string? Period = "MONTH",
    string? From = null,
    string? To = null);

// UC14: Admin User Management, RBAC, Lockout & Audit Logs
public sealed record AdminUserItemDto(
    Guid Id,
    string ShortId,
    string FullName,
    string Email,
    string? Phone,
    string? AvatarUrl,
    string Role,
    bool IsActive,
    int FailedLoginAttempts,
    DateTimeOffset CreatedAt);

public sealed record PagedAdminUsersDto(
    IReadOnlyList<AdminUserItemDto> Items,
    int TotalCount,
    int Page,
    int Limit,
    int TotalPages,
    int TotalAllUsers,
    int CustomerCount,
    int InternalStaffManagerCount,
    int LockedCount);

public sealed record AdminCreateUserRequest(
    string FullName,
    string Email,
    string? Phone,
    string Role,
    string? Password = null);

public sealed record AdminCreateUserResponse(
    AdminUserItemDto User,
    string TemporaryPassword);

public sealed record AdminUpdateRoleRequest(string Role);

public sealed record AdminUpdateStatusRequest(bool IsActive, string Reason);

public sealed record AdminResetPasswordResponse(
    Guid UserId,
    string Email,
    string TemporaryPassword);

public sealed record UserAuditLogItemDto(
    Guid Id,
    Guid? UserId,
    string Action,
    string? IpAddress,
    string LogLevel,
    DateTimeOffset CreatedAt);

// UC15: System Metrics, Audit Logs, Alert Configs, Backups & Maintenance (Admin ONLY)
public sealed record SystemMetricsDto(
    double CpuPercent,
    double RamPercent,
    long ProcessMemoryMb,
    int ActiveDbConnections,
    int MaxDbConnections,
    double DbPoolPercent,
    long DatabaseSizeBytes,
    long EmbeddingsSizeBytes,
    DateTimeOffset SampledAt);

public sealed record SystemLogRowDto(
    Guid Id,
    Guid? UserId,
    string? UserEmail,
    string Action,
    string? IpAddress,
    string LogLevel,
    DateTimeOffset CreatedAt);

public sealed record SystemMetricsAndLogsResponse(
    SystemMetricsDto Metrics,
    IReadOnlyList<SystemLogRowDto> Logs);

public sealed record SystemAlertConfigDto(
    Guid Id,
    string Thresholds,
    string NotifyChannels,
    bool IsActive,
    DateTimeOffset UpdatedAt);

public sealed record SaveSystemAlertConfigRequest(
    System.Text.Json.JsonElement Thresholds,
    System.Text.Json.JsonElement NotifyChannels);

public sealed record SystemBackupItemDto(
    Guid Id,
    string FileName,
    long FileSize,
    string StorageUrl,
    string Status,
    DateTimeOffset CreatedAt);

public sealed record TriggerBackupRequest(string? Type = "FULL_DB");

public sealed record RestoreBackupRequest(Guid BackupId, string AdminPassword);

public sealed record MaintenanceCleanRequest(string Target);
