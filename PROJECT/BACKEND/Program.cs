using System.Net.Http.Json;
using System.Security.Claims;
using System.Text;
using System.Threading.RateLimiting;
using System.Data;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.Tokens;
using System.IdentityModel.Tokens.Jwt;
using NovaPc.Api.Contracts;
using NovaPc.Api.Data;
using NovaPc.Api.Models;

var builder = WebApplication.CreateBuilder(args);
var connectionString = builder.Configuration.GetConnectionString("DefaultConnection")
    ?? throw new InvalidOperationException(
        "Missing ConnectionStrings:DefaultConnection. Set ConnectionStrings__DefaultConnection before starting the API.");
var jwtSecret = builder.Configuration["Jwt:Secret"];
if (string.IsNullOrWhiteSpace(jwtSecret) || Encoding.UTF8.GetByteCount(jwtSecret) < 32)
{
    throw new InvalidOperationException("Set Jwt__Secret to a random secret of at least 32 bytes before starting the API.");
}

var jwtIssuer = builder.Configuration["Jwt:Issuer"] ?? "NOVA-PC";
var jwtAudience = builder.Configuration["Jwt:Audience"] ?? "NOVA-PC-Clients";
var signingKey = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(jwtSecret));

builder.Services.AddDbContext<ApplicationDbContext>(options => options.UseNpgsql(connectionString));
builder.Services.AddScoped<IPasswordHasher<User>, PasswordHasher<User>>();
builder.Services.AddAuthentication(JwtBearerDefaults.AuthenticationScheme)
    .AddJwtBearer(options =>
    {
        options.TokenValidationParameters = new TokenValidationParameters
        {
            ValidateIssuer = true,
            ValidIssuer = jwtIssuer,
            ValidateAudience = true,
            ValidAudience = jwtAudience,
            ValidateIssuerSigningKey = true,
            IssuerSigningKey = signingKey,
            ValidateLifetime = true,
            ClockSkew = TimeSpan.FromSeconds(30),
        };
        options.Events = new JwtBearerEvents
        {
            OnChallenge = async context =>
            {
                context.HandleResponse();
                context.Response.StatusCode = StatusCodes.Status401Unauthorized;
                context.Response.ContentType = "application/json";
                await context.Response.WriteAsJsonAsync(
                    ApiResponse<object>.Fail("Vui lòng đăng nhập để tiếp tục."),
                    context.HttpContext.RequestAborted);
            },
            OnForbidden = async context =>
            {
                context.Response.ContentType = "application/json";
                await context.Response.WriteAsJsonAsync(
                    ApiResponse<object>.Fail("Bạn không có quyền thực hiện thao tác này."),
                    context.HttpContext.RequestAborted);
            },
        };
    });
builder.Services.AddAuthorization();
builder.Services.AddHttpClient("ai-service", client =>
{
    client.BaseAddress = new Uri(builder.Configuration["AiService:BaseUrl"] ?? "http://localhost:8001");
    client.Timeout = TimeSpan.FromSeconds(15);
});
builder.Services.AddCors(options => options.AddDefaultPolicy(policy =>
    policy.WithOrigins(builder.Configuration.GetSection("Cors:AllowedOrigins").Get<string[]>()
                       ?? ["http://localhost:5173", "http://127.0.0.1:5173"])
        .AllowAnyHeader()
        .AllowAnyMethod()));
builder.Services.AddRateLimiter(options =>
{
    options.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
    options.OnRejected = async (context, cancellationToken) =>
    {
        context.HttpContext.Response.ContentType = "application/json";
        await context.HttpContext.Response.WriteAsJsonAsync(
            ApiResponse<object>.Fail("Bạn gửi yêu cầu quá nhanh. Vui lòng thử lại sau."),
            cancellationToken);
    };
    options.AddPolicy("authentication", context =>
        RateLimitPartition.GetFixedWindowLimiter(
            context.Connection.RemoteIpAddress?.ToString() ?? "unknown",
            _ => new FixedWindowRateLimiterOptions
            {
                PermitLimit = 5,
                Window = TimeSpan.FromMinutes(1),
                QueueLimit = 0,
                AutoReplenishment = true,
            }));
    options.AddPolicy("chat", context =>
        RateLimitPartition.GetFixedWindowLimiter(
            context.Connection.RemoteIpAddress?.ToString() ?? "unknown",
            _ => new FixedWindowRateLimiterOptions
            {
                PermitLimit = 20,
                Window = TimeSpan.FromMinutes(1),
                QueueLimit = 0,
                AutoReplenishment = true,
            }));
});

var app = builder.Build();
if (!app.Environment.IsDevelopment())
{
    app.UseHsts();
}
app.UseCors();
app.UseRateLimiter();
app.UseAuthentication();
app.UseAuthorization();

app.MapPost("/api/auth/register", async (
    RegisterRequest request,
    ApplicationDbContext db,
    IPasswordHasher<User> passwordHasher,
    CancellationToken cancellationToken) =>
{
    var fullName = request.FullName?.Trim();
    var email = NormalizeEmail(request.Email);
    if (string.IsNullOrWhiteSpace(fullName) || fullName.Length > 150 ||
        !IsValidEmail(email) || !IsValidPassword(request.Password))
    {
        return Results.BadRequest(ApiResponse<object>.Fail(
            "Họ tên, email hoặc mật khẩu không hợp lệ. Mật khẩu cần ít nhất 10 ký tự, gồm chữ hoa, chữ thường và số."));
    }

    if (await db.Users.AnyAsync(user => user.Email == email, cancellationToken))
    {
        return Results.Conflict(ApiResponse<object>.Fail("Email này đã được đăng ký."));
    }

    var user = new User
    {
        Id = Guid.NewGuid(),
        RoleId = 1,
        FullName = fullName,
        Email = email,
        PasswordHash = string.Empty,
        CreatedAt = DateTimeOffset.UtcNow,
        IsActive = true,
    };
    user.PasswordHash = passwordHasher.HashPassword(user, request.Password);
    db.Users.Add(user);
    await db.SaveChangesAsync(cancellationToken);
    return Results.Created("/api/auth/profile",
        ApiResponse<AuthenticatedUserDto>.Ok(CreateAuthResponse(user, jwtSecret, jwtIssuer, jwtAudience), "Đăng ký thành công."));
}).RequireRateLimiting("authentication");

app.MapPost("/api/auth/login", async (
    LoginRequest request,
    ApplicationDbContext db,
    IPasswordHasher<User> passwordHasher,
    CancellationToken cancellationToken) =>
{
    var email = NormalizeEmail(request.Email);
    if (!IsValidEmail(email) || string.IsNullOrEmpty(request.Password))
    {
        return Results.BadRequest(ApiResponse<object>.Fail("Email hoặc mật khẩu không hợp lệ."));
    }

    var user = await db.Users.FirstOrDefaultAsync(
        candidate => candidate.Email == email && candidate.IsActive,
        cancellationToken);
    if (user is null)
    {
        return Results.Json(ApiResponse<object>.Fail("Email hoặc mật khẩu không chính xác."),
            statusCode: StatusCodes.Status401Unauthorized);
    }
    var passwordVerification = passwordHasher.VerifyHashedPassword(user, user.PasswordHash, request.Password);
    if (passwordVerification == PasswordVerificationResult.Failed)
    {
        return Results.Json(ApiResponse<object>.Fail("Email hoặc mật khẩu không chính xác."),
            statusCode: StatusCodes.Status401Unauthorized);
    }
    if (passwordVerification == PasswordVerificationResult.SuccessRehashNeeded)
    {
        user.PasswordHash = passwordHasher.HashPassword(user, request.Password);
        await db.SaveChangesAsync(cancellationToken);
    }

    return Results.Ok(ApiResponse<AuthenticatedUserDto>.Ok(CreateAuthResponse(user, jwtSecret, jwtIssuer, jwtAudience), "Đăng nhập thành công."));
}).RequireRateLimiting("authentication");

app.MapGet("/api/auth/profile", async (
    ClaimsPrincipal principal,
    ApplicationDbContext db,
    CancellationToken cancellationToken) =>
{
    var userId = GetUserId(principal);
    var user = await db.Users.AsNoTracking().FirstOrDefaultAsync(
        candidate => candidate.Id == userId && candidate.IsActive,
        cancellationToken);
    return user is null
        ? Results.NotFound(ApiResponse<object>.Fail("Không tìm thấy tài khoản."))
        : Results.Ok(ApiResponse<UserProfileDto>.Ok(ToUserProfile(user)));
}).RequireAuthorization();

app.MapPut("/api/auth/profile", async (
    UpdateProfileRequest request,
    ClaimsPrincipal principal,
    ApplicationDbContext db,
    CancellationToken cancellationToken) =>
{
    var fullName = request.FullName?.Trim();
    var email = NormalizeEmail(request.Email);
    var phone = request.Phone?.Trim();
    if (string.IsNullOrWhiteSpace(fullName) || fullName.Length > 150 ||
        !IsValidEmail(email) || phone?.Length > 30)
    {
        return Results.BadRequest(ApiResponse<object>.Fail("Thông tin hồ sơ không hợp lệ."));
    }

    var userId = GetUserId(principal);
    var user = await db.Users.FirstOrDefaultAsync(candidate => candidate.Id == userId && candidate.IsActive, cancellationToken);
    if (user is null)
    {
        return Results.NotFound(ApiResponse<object>.Fail("Không tìm thấy tài khoản."));
    }
    if (await db.Users.AnyAsync(candidate => candidate.Id != userId && candidate.Email == email, cancellationToken))
    {
        return Results.Conflict(ApiResponse<object>.Fail("Email này đã được sử dụng."));
    }

    user.FullName = fullName;
    user.Email = email;
    user.Phone = string.IsNullOrWhiteSpace(phone) ? null : phone;
    await db.SaveChangesAsync(cancellationToken);
    return Results.Ok(ApiResponse<UserProfileDto>.Ok(ToUserProfile(user), "Đã cập nhật thông tin tài khoản."));
}).RequireAuthorization();

app.MapPost("/api/auth/change-password", async (
    ChangePasswordRequest request,
    ClaimsPrincipal principal,
    ApplicationDbContext db,
    IPasswordHasher<User> passwordHasher,
    CancellationToken cancellationToken) =>
{
    if (string.IsNullOrEmpty(request.CurrentPassword) || !IsValidPassword(request.NewPassword))
    {
        return Results.BadRequest(ApiResponse<object>.Fail("Mật khẩu mới cần ít nhất 10 ký tự, gồm chữ hoa, chữ thường và số."));
    }

    var userId = GetUserId(principal);
    var user = await db.Users.FirstOrDefaultAsync(candidate => candidate.Id == userId && candidate.IsActive, cancellationToken);
    if (user is null)
    {
        return Results.NotFound(ApiResponse<object>.Fail("Không tìm thấy tài khoản."));
    }
    if (passwordHasher.VerifyHashedPassword(user, user.PasswordHash, request.CurrentPassword) == PasswordVerificationResult.Failed)
    {
        return Results.BadRequest(ApiResponse<object>.Fail("Mật khẩu hiện tại không chính xác."));
    }

    user.PasswordHash = passwordHasher.HashPassword(user, request.NewPassword);
    await db.SaveChangesAsync(cancellationToken);
    return Results.Ok(ApiResponse<object>.Ok(new { changed = true }, "Đã đổi mật khẩu."));
}).RequireAuthorization().RequireRateLimiting("authentication");

app.MapGet("/api/health", () => Results.Ok(ApiResponse<object>.Ok(new { status = "healthy" })));

app.MapGet("/api/categories", async (ApplicationDbContext db, CancellationToken cancellationToken) =>
{
    var categories = await db.Categories
        .AsNoTracking()
        .OrderBy(category => category.Name)
        .Select(category => new CategoryDto(category.Id, category.Name, category.Slug))
        .ToListAsync(cancellationToken);
    return Results.Ok(ApiResponse<IReadOnlyList<CategoryDto>>.Ok(categories));
});

app.MapGet("/api/products", async (
    ApplicationDbContext db,
    string? category,
    string? search,
    int? page,
    int? pageSize,
    CancellationToken cancellationToken) =>
{
    var currentPage = Math.Max(page ?? 1, 1);
    var currentPageSize = Math.Clamp(pageSize ?? 12, 1, 50);
    var query = db.Products.AsNoTracking().Include(product => product.Category).Where(product => product.IsActive);

    if (!string.IsNullOrWhiteSpace(category))
    {
        query = query.Where(product =>
            product.Category.Slug == category ||
            product.Category.Name == category ||
            (category == "Linh kiện PC" && new[] { "CPU", "Mainboard", "RAM", "VGA", "SSD" }.Contains(product.Type)));
    }

    if (!string.IsNullOrWhiteSpace(search))
    {
        var term = search.Trim();
        query = query.Where(product => EF.Functions.ILike(product.Name, $"%{term}%"));
    }

    var total = await query.CountAsync(cancellationToken);
    var entities = await query.Include(product => product.Category)
        .OrderBy(product => product.Name)
        .Skip((currentPage - 1) * currentPageSize)
        .Take(currentPageSize)
        .ToListAsync(cancellationToken);
    var items = entities.Select(ToProductDto).ToList();
    return Results.Ok(ApiResponse<object>.Ok(new { items, page = currentPage, pageSize = currentPageSize, total, totalPages = (int)Math.Ceiling(total / (double)currentPageSize) }));
});

app.MapGet("/api/products/{id}", async (string id, ApplicationDbContext db, CancellationToken cancellationToken) =>
{
    var entity = await db.Products.AsNoTracking()
        .Include(item => item.Category)
        .Where(item => item.IsActive && item.Id == id)
        .FirstOrDefaultAsync(cancellationToken);
    var product = entity is null ? null : ToProductDto(entity);
    return product is null
        ? Results.NotFound(ApiResponse<ProductDto>.Fail("Không tìm thấy sản phẩm."))
        : Results.Ok(ApiResponse<ProductDto>.Ok(product));
});

app.MapGet("/api/admin/products", async (
    ApplicationDbContext db,
    CancellationToken cancellationToken) =>
{
    var products = await db.Products.AsNoTracking()
        .Include(product => product.Category)
        .OrderBy(product => product.Name)
        .ToListAsync(cancellationToken);
    return Results.Ok(ApiResponse<IReadOnlyList<AdminProductDto>>.Ok(products.Select(ToAdminProductDto).ToList()));
}).RequireAuthorization(policy => policy.RequireRole("Admin"));

app.MapPost("/api/admin/products", async (
    CreateAdminProductRequest request,
    ApplicationDbContext db,
    CancellationToken cancellationToken) =>
{
    var id = request.Id?.Trim();
    var validationError = ValidateAdminProduct(request.CategoryId, request.Type, request.Name, request.Image,
        request.Price, request.OldPrice, request.Badge, request.Rating, request.Reviews, request.Description,
        request.InStock, request.Socket, request.Specs);
    if (!IsValidProductId(id) || validationError is not null)
    {
        return Results.BadRequest(ApiResponse<object>.Fail(validationError ?? "Mã sản phẩm không hợp lệ."));
    }
    if (await db.Products.AnyAsync(product => product.Id == id, cancellationToken))
    {
        return Results.Conflict(ApiResponse<object>.Fail("Mã sản phẩm đã tồn tại."));
    }
    var category = await db.Categories.FirstOrDefaultAsync(
        item => item.Id == request.CategoryId, cancellationToken);
    if (category is null)
    {
        return Results.BadRequest(ApiResponse<object>.Fail("Danh mục sản phẩm không tồn tại."));
    }

    var product = new Product
    {
        Id = id!,
        CategoryId = request.CategoryId,
        Category = category,
        Type = request.Type!.Trim(),
        Name = request.Name!.Trim(),
        Image = request.Image!.Trim(),
        Price = request.Price,
        OldPrice = request.OldPrice,
        Badge = request.Badge?.Trim() ?? "",
        Rating = request.Rating,
        Reviews = request.Reviews,
        Description = request.Description?.Trim() ?? "",
        InStock = request.InStock,
        Socket = NormalizeOptional(request.Socket),
        Specs = NormalizeSpecs(request.Specs),
        IsActive = request.IsActive,
    };
    db.Products.Add(product);
    await db.SaveChangesAsync(cancellationToken);
    return Results.Created($"/api/products/{product.Id}",
        ApiResponse<AdminProductDto>.Ok(ToAdminProductDto(product), "Đã tạo sản phẩm."));
}).RequireAuthorization(policy => policy.RequireRole("Admin"));

app.MapPut("/api/admin/products/{id}", async (
    string id,
    AdminProductRequest request,
    ApplicationDbContext db,
    CancellationToken cancellationToken) =>
{
    var validationError = ValidateAdminProduct(request.CategoryId, request.Type, request.Name, request.Image,
        request.Price, request.OldPrice, request.Badge, request.Rating, request.Reviews, request.Description,
        request.InStock, request.Socket, request.Specs);
    if (!IsValidProductId(id) || validationError is not null)
    {
        return Results.BadRequest(ApiResponse<object>.Fail(validationError ?? "Mã sản phẩm không hợp lệ."));
    }
    var product = await db.Products.Include(item => item.Category)
        .FirstOrDefaultAsync(item => item.Id == id, cancellationToken);
    if (product is null)
    {
        return Results.NotFound(ApiResponse<object>.Fail("Không tìm thấy sản phẩm."));
    }
    var category = await db.Categories.FirstOrDefaultAsync(
        item => item.Id == request.CategoryId, cancellationToken);
    if (category is null)
    {
        return Results.BadRequest(ApiResponse<object>.Fail("Danh mục sản phẩm không tồn tại."));
    }
    product.CategoryId = request.CategoryId;
    product.Category = category;
    product.Type = request.Type!.Trim();
    product.Name = request.Name!.Trim();
    product.Image = request.Image!.Trim();
    product.Price = request.Price;
    product.OldPrice = request.OldPrice;
    product.Badge = request.Badge?.Trim() ?? "";
    product.Rating = request.Rating;
    product.Reviews = request.Reviews;
    product.Description = request.Description?.Trim() ?? "";
    product.InStock = request.InStock;
    product.Socket = NormalizeOptional(request.Socket);
    product.Specs = NormalizeSpecs(request.Specs);
    product.IsActive = request.IsActive;
    await db.SaveChangesAsync(cancellationToken);
    await db.Entry(product).Reference(item => item.Category).LoadAsync(cancellationToken);
    return Results.Ok(ApiResponse<AdminProductDto>.Ok(ToAdminProductDto(product), "Đã cập nhật sản phẩm."));
}).RequireAuthorization(policy => policy.RequireRole("Admin"));

app.MapPut("/api/admin/products/{id}/stock", async (
    string id,
    UpdateProductStockRequest request,
    ApplicationDbContext db,
    CancellationToken cancellationToken) =>
{
    if (!IsValidProductId(id) || request.InStock < 0)
    {
        return Results.BadRequest(ApiResponse<object>.Fail("Số lượng tồn kho không hợp lệ."));
    }
    var product = await db.Products.Include(item => item.Category)
        .FirstOrDefaultAsync(item => item.Id == id, cancellationToken);
    if (product is null)
    {
        return Results.NotFound(ApiResponse<object>.Fail("Không tìm thấy sản phẩm."));
    }
    product.InStock = request.InStock;
    await db.SaveChangesAsync(cancellationToken);
    return Results.Ok(ApiResponse<AdminProductDto>.Ok(ToAdminProductDto(product), "Đã cập nhật tồn kho."));
}).RequireAuthorization(policy => policy.RequireRole("Admin"));

app.MapDelete("/api/admin/products/{id}", async (
    string id,
    ApplicationDbContext db,
    CancellationToken cancellationToken) =>
{
    if (!IsValidProductId(id))
    {
        return Results.BadRequest(ApiResponse<object>.Fail("Mã sản phẩm không hợp lệ."));
    }
    var product = await db.Products.Include(item => item.Category)
        .FirstOrDefaultAsync(item => item.Id == id, cancellationToken);
    if (product is null)
    {
        return Results.NotFound(ApiResponse<object>.Fail("Không tìm thấy sản phẩm."));
    }
    product.IsActive = false;
    await db.SaveChangesAsync(cancellationToken);
    return Results.Ok(ApiResponse<AdminProductDto>.Ok(ToAdminProductDto(product), "Đã ngừng kinh doanh sản phẩm."));
}).RequireAuthorization(policy => policy.RequireRole("Admin"));

app.MapGet("/api/promotions", async (ApplicationDbContext db, CancellationToken cancellationToken) =>
{
    var now = DateTimeOffset.UtcNow;
    var promotions = await db.Promotions
        .AsNoTracking()
        .Where(promotion => promotion.IsActive && promotion.StartsAt <= now && promotion.EndsAt > now)
        .OrderBy(promotion => promotion.EndsAt)
        .ToListAsync(cancellationToken);
    return Results.Ok(ApiResponse<IReadOnlyList<PromotionDto>>.Ok(promotions.Select(ToPromotionDto).ToList()));
});

app.MapPost("/api/promotions/validate", async (
    ValidatePromotionRequest request,
    ApplicationDbContext db,
    CancellationToken cancellationToken) =>
{
    if (string.IsNullOrWhiteSpace(request.Code) || request.Subtotal < 0)
    {
        return Results.BadRequest(ApiResponse<object>.Fail("Mã ưu đãi hoặc giá trị đơn hàng không hợp lệ."));
    }

    var code = request.Code.Trim().ToUpperInvariant();
    var now = DateTimeOffset.UtcNow;
    var promotion = await db.Promotions.AsNoTracking()
        .FirstOrDefaultAsync(item => item.Code == code && item.IsActive && item.StartsAt <= now && item.EndsAt > now, cancellationToken);
    if (promotion is null)
    {
        return Results.NotFound(ApiResponse<object>.Fail("Mã ưu đãi không tồn tại hoặc đã hết hạn."));
    }
    if (request.Subtotal < promotion.MinimumOrderAmount)
    {
        return Results.BadRequest(ApiResponse<object>.Fail(
            $"Đơn hàng cần đạt tối thiểu {promotion.MinimumOrderAmount:N0}₫ để sử dụng mã này."));
    }

    return Results.Ok(ApiResponse<PromotionValidationDto>.Ok(
        new PromotionValidationDto(ToPromotionDto(promotion), CalculateDiscount(promotion, request.Subtotal)),
        "Áp dụng mã ưu đãi thành công."));
});

app.MapPost("/api/orders", async (
    CreateOrderRequest request,
    ApplicationDbContext db,
    ClaimsPrincipal principal,
    CancellationToken cancellationToken) =>
{
    if (string.IsNullOrWhiteSpace(request.CustomerName) ||
        string.IsNullOrWhiteSpace(request.Phone) ||
        string.IsNullOrWhiteSpace(request.Address) ||
        request.CustomerName.Trim().Length > 150 ||
        request.Phone.Trim().Length > 30 ||
        request.Email?.Length > 254 ||
        (!string.IsNullOrWhiteSpace(request.Email) && !IsValidEmail(NormalizeEmail(request.Email))) ||
        request.Address.Trim().Length > 500 ||
        request.Note?.Length > 1000 ||
        request.Items is null ||
        request.Items.Count is < 1 or > 100 ||
        request.Items.Any(item => item is null || string.IsNullOrWhiteSpace(item.ProductId) || item.Quantity < 1 || item.Quantity > 99) ||
        request.PaymentMethod is not ("cod" or "bank") ||
        (!string.IsNullOrWhiteSpace(request.PromotionCode) && request.PromotionCode.Trim().Length > 50))
    {
        return Results.BadRequest(ApiResponse<object>.Fail("Thông tin nhận hàng, sản phẩm hoặc phương thức thanh toán không hợp lệ."));
    }

    var quantities = request.Items
        .GroupBy(item => item.ProductId)
        .ToDictionary(group => group.Key, group => group.Sum(item => item.Quantity));
    var productIds = quantities.Keys.ToArray();
    await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
    var inventory = await db.Products
        .Where(product => productIds.Contains(product.Id) && product.IsActive)
        .ToDictionaryAsync(product => product.Id, cancellationToken);

    if (inventory.Count != productIds.Length)
    {
        return Results.BadRequest(ApiResponse<object>.Fail("Một hoặc nhiều sản phẩm không còn được bán."));
    }

    Promotion? appliedPromotion = null;
    if (!string.IsNullOrWhiteSpace(request.PromotionCode))
    {
        var code = request.PromotionCode.Trim().ToUpperInvariant();
        var now = DateTimeOffset.UtcNow;
        appliedPromotion = await db.Promotions.FirstOrDefaultAsync(
            item => item.Code == code && item.IsActive && item.StartsAt <= now && item.EndsAt > now,
            cancellationToken);
        if (appliedPromotion is null)
        {
            return Results.BadRequest(ApiResponse<object>.Fail("Mã ưu đãi không tồn tại hoặc đã hết hạn."));
        }
    }

    var order = new Order
    {
        Id = Guid.NewGuid(),
        UserId = TryGetUserId(principal),
        CustomerName = request.CustomerName.Trim(),
        Phone = request.Phone.Trim(),
        Email = request.Email?.Trim(),
        Address = request.Address.Trim(),
        Note = request.Note?.Trim(),
        PaymentMethod = request.PaymentMethod,
        Status = "Chờ xác nhận",
        PromotionCode = appliedPromotion?.Code,
        CreatedAt = DateTime.UtcNow,
    };

    foreach (var (productId, quantity) in quantities)
    {
        var product = inventory[productId];
        var reserved = await db.Products
            .Where(item => item.Id == productId && item.IsActive && item.InStock >= quantity)
            .ExecuteUpdateAsync(
                setters => setters.SetProperty(item => item.InStock, item => item.InStock - quantity),
                cancellationToken);
        if (reserved == 0)
        {
            return Results.Conflict(ApiResponse<object>.Fail(
                $"Sản phẩm {product.Name} không còn đủ tồn kho hoặc không còn được bán."));
        }
        await db.Entry(product).ReloadAsync(cancellationToken);
        order.Items.Add(new OrderItem
        {
            Id = Guid.NewGuid(),
            ProductId = product.Id,
            ProductName = product.Name,
            UnitPrice = product.Price,
            Quantity = quantity,
        });
        order.Total += product.Price * quantity;
    }

    if (appliedPromotion is not null)
    {
        if (order.Total < appliedPromotion.MinimumOrderAmount)
        {
            return Results.BadRequest(ApiResponse<object>.Fail(
                $"Đơn hàng cần đạt tối thiểu {appliedPromotion.MinimumOrderAmount:N0}₫ để sử dụng mã này."));
        }
        order.DiscountAmount = CalculateDiscount(appliedPromotion, order.Total);
        order.Total -= order.DiscountAmount;
    }

    db.Orders.Add(order);
    await db.SaveChangesAsync(cancellationToken);
    await transaction.CommitAsync(cancellationToken);
    return Results.Created($"/api/orders/{order.Id}",
        ApiResponse<OrderCreatedDto>.Ok(new OrderCreatedDto(order.Id, order.Status, order.Total, order.CreatedAt, order.DiscountAmount, order.PromotionCode), "Đặt hàng thành công."));
});

app.MapGet("/api/me/orders", async (
    ClaimsPrincipal principal,
    ApplicationDbContext db,
    CancellationToken cancellationToken) =>
{
    var userId = GetUserId(principal);
    var orders = await db.Orders.AsNoTracking()
        .Where(order => order.UserId == userId)
        .OrderByDescending(order => order.CreatedAt)
        .Select(order => new CustomerOrderDto(
            order.Id,
            order.Status,
            order.Total,
            order.DiscountAmount,
            order.PromotionCode,
            order.CreatedAt,
            order.CustomerName,
            order.Phone,
            order.Email,
            order.Address,
            order.Note,
            order.PaymentMethod,
            order.CancellationReason,
            order.Items.Select(item => new CustomerOrderItemDto(
                item.ProductId,
                item.ProductName,
                item.UnitPrice,
                item.Quantity)).ToList()))
        .ToListAsync(cancellationToken);
    return Results.Ok(ApiResponse<IReadOnlyList<CustomerOrderDto>>.Ok(orders));
}).RequireAuthorization();

app.MapPost("/api/me/orders/{id:guid}/cancel", async (
    Guid id,
    CancelCustomerOrderRequest request,
    ClaimsPrincipal principal,
    ApplicationDbContext db,
    CancellationToken cancellationToken) =>
{
    var reason = request.Reason?.Trim();
    if (string.IsNullOrWhiteSpace(reason) || reason.Length > 500)
    {
        return Results.BadRequest(ApiResponse<object>.Fail("Vui lòng nhập lý do hủy đơn (tối đa 500 ký tự)."));
    }

    var userId = GetUserId(principal);
    await using var transaction = await db.Database.BeginTransactionAsync(IsolationLevel.Serializable, cancellationToken);
    var order = await db.Orders.Include(item => item.Items)
        .FirstOrDefaultAsync(item => item.Id == id && item.UserId == userId, cancellationToken);
    if (order is null)
    {
        return Results.NotFound(ApiResponse<object>.Fail("Không tìm thấy đơn hàng."));
    }
    if (order.Status != "Chờ xác nhận")
    {
        return Results.Conflict(ApiResponse<object>.Fail("Chỉ có thể hủy đơn hàng đang chờ xác nhận."));
    }

    var productIds = order.Items.Select(item => item.ProductId).Distinct().ToArray();
    var inventory = await db.Products
        .Where(product => productIds.Contains(product.Id))
        .ToDictionaryAsync(product => product.Id, cancellationToken);
    if (order.Items.Any(item =>
            inventory.TryGetValue(item.ProductId, out var product) &&
            product.InStock > int.MaxValue - item.Quantity))
    {
        return Results.Conflict(ApiResponse<object>.Fail("Không thể hoàn tồn kho vì số lượng vượt giới hạn lưu trữ."));
    }
    foreach (var item in order.Items)
    {
        if (inventory.TryGetValue(item.ProductId, out var product))
        {
            product.InStock += item.Quantity;
        }
    }

    order.Status = "Đã hủy";
    order.CancellationReason = reason;
    await db.SaveChangesAsync(cancellationToken);
    await transaction.CommitAsync(cancellationToken);
    return Results.Ok(ApiResponse<object>.Ok(
        new { orderId = order.Id, order.Status, order.CancellationReason },
        "Đã hủy đơn hàng và hoàn lại tồn kho."));
}).RequireAuthorization();

app.MapGet("/api/admin/orders", async (
    ApplicationDbContext db,
    CancellationToken cancellationToken) =>
{
    var orders = await db.Orders.AsNoTracking()
        .OrderByDescending(order => order.CreatedAt)
        .Select(order => new AdminOrderDto(
            order.Id,
            order.CustomerName,
            order.Phone,
            order.CreatedAt,
            order.Total,
            order.Status))
        .ToListAsync(cancellationToken);
    return Results.Ok(ApiResponse<IReadOnlyList<AdminOrderDto>>.Ok(orders));
}).RequireAuthorization(policy => policy.RequireRole("Admin"));

app.MapPut("/api/admin/orders/{id:guid}/status", async (
    Guid id,
    UpdateOrderStatusRequest request,
    ApplicationDbContext db,
    CancellationToken cancellationToken) =>
{
    await using var transaction = await db.Database.BeginTransactionAsync(IsolationLevel.Serializable, cancellationToken);
    var allowedTransitions = new Dictionary<string, string[]>(StringComparer.Ordinal)
    {
        ["Chờ xác nhận"] = ["Đang xử lý", "Đã hủy"],
        ["Đang xử lý"] = ["Đang giao", "Đã hủy"],
        ["Đang giao"] = ["Hoàn thành"],
    };
    var order = await db.Orders.Include(item => item.Items)
        .FirstOrDefaultAsync(item => item.Id == id, cancellationToken);
    if (order is null)
    {
        return Results.NotFound(ApiResponse<object>.Fail("Không tìm thấy đơn hàng."));
    }
    if (!allowedTransitions.TryGetValue(order.Status, out var nextStatuses) ||
        !nextStatuses.Contains(request.Status, StringComparer.Ordinal))
    {
        return Results.Conflict(ApiResponse<object>.Fail("Trạng thái mới không hợp lệ theo quy trình xử lý đơn hàng."));
    }

    if (request.Status == "Đã hủy")
    {
        var productIds = order.Items.Select(item => item.ProductId).Distinct().ToArray();
        var inventory = await db.Products
            .Where(product => productIds.Contains(product.Id))
            .ToDictionaryAsync(product => product.Id, cancellationToken);
        if (order.Items.Any(item =>
                inventory.TryGetValue(item.ProductId, out var product) &&
                product.InStock > int.MaxValue - item.Quantity))
        {
            return Results.Conflict(ApiResponse<object>.Fail("Không thể hoàn tồn kho vì số lượng vượt giới hạn lưu trữ."));
        }
        foreach (var item in order.Items)
        {
            if (inventory.TryGetValue(item.ProductId, out var product))
            {
                product.InStock += item.Quantity;
            }
        }
    }

    order.Status = request.Status;
    await db.SaveChangesAsync(cancellationToken);
    await transaction.CommitAsync(cancellationToken);
    return Results.Ok(ApiResponse<AdminOrderDto>.Ok(
        new AdminOrderDto(order.Id, order.CustomerName, order.Phone, order.CreatedAt, order.Total, order.Status),
        "Đã cập nhật trạng thái đơn hàng."));
}).RequireAuthorization(policy => policy.RequireRole("Admin"));

app.MapPost("/api/ai/chat", async (
    AiChatRequest request,
    ClaimsPrincipal principal,
    ApplicationDbContext db,
    CancellationToken cancellationToken) =>
{
    var message = request.Message?.Trim();
    if (string.IsNullOrWhiteSpace(message) || message.Length > 1000)
    {
        return Results.BadRequest(ApiResponse<object>.Fail("Nội dung tin nhắn phải có từ 1 đến 1000 ký tự."));
    }

    var userId = TryGetUserId(principal);
    AiConversation conversation;
    if (request.ConversationId is null)
    {
        conversation = new AiConversation
        {
            Id = Guid.NewGuid(),
            UserId = userId,
            Title = message.Length > 200 ? message[..200] : message,
            CreatedAt = DateTimeOffset.UtcNow,
        };
        db.AiConversations.Add(conversation);
    }
    else
    {
        var existingConversation = await db.AiConversations.FirstOrDefaultAsync(
            item => item.Id == request.ConversationId && item.UserId == userId,
            cancellationToken);
        if (existingConversation is null)
        {
            return Results.NotFound(ApiResponse<object>.Fail("Không tìm thấy hội thoại này."));
        }
        conversation = existingConversation;
    }

    var (reply, suggestions) = await BuildChatAnswerAsync(message, db, cancellationToken);
    var createdAt = DateTimeOffset.UtcNow;
    conversation.Messages.Add(new AiMessage
    {
        Id = Guid.NewGuid(),
        Role = "user",
        Content = message,
        CreatedAt = createdAt,
    });
    conversation.Messages.Add(new AiMessage
    {
        Id = Guid.NewGuid(),
        Role = "assistant",
        Content = reply,
        CreatedAt = createdAt.AddTicks(1),
    });
    await db.SaveChangesAsync(cancellationToken);

    var result = new AiChatResponse(
        conversation.Id,
        reply,
        suggestions.Select(ToProductDto).ToList());
    return Results.Ok(ApiResponse<AiChatResponse>.Ok(result));
}).RequireRateLimiting("chat");

app.MapPost("/api/assembly-requests", async (
    CreateAssemblyRequest request,
    ApplicationDbContext db,
    CancellationToken cancellationToken) =>
{
    if (string.IsNullOrWhiteSpace(request.CustomerName) ||
        string.IsNullOrWhiteSpace(request.Phone) ||
        request.CustomerName.Trim().Length > 150 ||
        request.Phone.Trim().Length > 30 ||
        request.Email?.Length > 254 ||
        (!string.IsNullOrWhiteSpace(request.Email) && !IsValidEmail(NormalizeEmail(request.Email))) ||
        request.Notes?.Length > 1000 ||
        request.ServiceLevel is not ("standard" or "stress-test") ||
        request.ProductIds is null ||
        request.ProductIds.Length > 20 ||
        request.ProductIds.Any(string.IsNullOrWhiteSpace))
    {
        return Results.BadRequest(ApiResponse<object>.Fail("Thông tin liên hệ hoặc gói lắp ráp không hợp lệ."));
    }

    var productIds = request.ProductIds.Distinct(StringComparer.Ordinal).ToArray();
    var selectedProducts = productIds.Length == 0
        ? []
        : await db.Products.AsNoTracking()
            .Where(product => productIds.Contains(product.Id) && product.IsActive)
            .ToListAsync(cancellationToken);
    if (selectedProducts.Count != productIds.Length)
    {
        return Results.BadRequest(ApiResponse<object>.Fail("Cấu hình có sản phẩm không còn được bán. Vui lòng kiểm tra lại."));
    }

    var standardFee = 499_000L;
    var serviceFee = request.ServiceLevel == "standard" ? standardFee : 899_000L;
    if (DateTimeOffset.UtcNow < new DateTimeOffset(2027, 1, 1, 0, 0, 0, TimeSpan.Zero) &&
        selectedProducts.Sum(product => product.Price) >= 20_000_000)
    {
        serviceFee = Math.Max(0, serviceFee - standardFee);
    }
    var assemblyRequest = new AssemblyRequest
    {
        Id = Guid.NewGuid(),
        CustomerName = request.CustomerName.Trim(),
        Phone = request.Phone.Trim(),
        Email = request.Email?.Trim(),
        ServiceLevel = request.ServiceLevel,
        Status = "Chờ tư vấn",
        Notes = request.Notes?.Trim(),
        ProductIds = productIds,
        PartsEstimate = selectedProducts.Sum(product => product.Price),
        ServiceFee = productIds.Length == 0 ? 0 : serviceFee,
        CreatedAt = DateTimeOffset.UtcNow,
    };

    db.AssemblyRequests.Add(assemblyRequest);
    await db.SaveChangesAsync(cancellationToken);
    var result = new AssemblyRequestCreatedDto(
        assemblyRequest.Id,
        assemblyRequest.Status,
        assemblyRequest.PartsEstimate,
        assemblyRequest.ServiceFee,
        assemblyRequest.CreatedAt);
    return Results.Created($"/api/assembly-requests/{assemblyRequest.Id}",
        ApiResponse<AssemblyRequestCreatedDto>.Ok(result, "Đã nhận yêu cầu lắp ráp. NOVA PC sẽ liên hệ tư vấn."));
});

app.MapPost("/api/ai/build", async (
    BuildSuggestionRequest request,
    IHttpClientFactory clients,
    CancellationToken cancellationToken) =>
{
    if (request.Budget < 1 || request.Purpose is not ("gaming" or "creator" or "office"))
    {
        return Results.BadRequest(ApiResponse<object>.Fail("Ngân sách hoặc mục đích sử dụng không hợp lệ."));
    }

    try
    {
        var response = await clients.CreateClient("ai-service")
            .PostAsJsonAsync("/recommendations", request, cancellationToken);
        if (!response.IsSuccessStatusCode)
        {
            var message = "AI service không thể tạo cấu hình.";
            try
            {
                var errorBody = await response.Content.ReadFromJsonAsync<System.Text.Json.JsonElement>(cancellationToken);
                if (errorBody.ValueKind == System.Text.Json.JsonValueKind.Object &&
                    errorBody.TryGetProperty("message", out var errorMessage))
                {
                    message = errorMessage.GetString() ?? message;
                }
            }
            catch (System.Text.Json.JsonException)
            {
                app.Logger.LogWarning("AI service returned a non-JSON error response.");
            }
            return Results.Json(
                ApiResponse<object>.Fail(message),
                statusCode: (int)response.StatusCode);
        }

        var serviceResult = await response.Content.ReadFromJsonAsync<System.Text.Json.JsonElement>(cancellationToken);
        if (serviceResult.TryGetProperty("success", out var success) && !success.GetBoolean())
        {
            var message = serviceResult.TryGetProperty("message", out var serviceMessage)
                ? serviceMessage.GetString() ?? "AI service không thể tạo cấu hình."
                : "AI service không thể tạo cấu hình.";
            return Results.BadRequest(ApiResponse<object>.Fail(message));
        }
        var suggestion = serviceResult.GetProperty("data");
        return Results.Ok(ApiResponse<System.Text.Json.JsonElement>.Ok(suggestion, "Đã tạo cấu hình gợi ý."));
    }
    catch (Exception error) when (error is HttpRequestException or TaskCanceledException)
    {
        app.Logger.LogError(error, "Could not reach the AI service.");
        return Results.Json(
            ApiResponse<object>.Fail("Không thể kết nối AI service. Hãy kiểm tra service tại AISERVICE."),
            statusCode: StatusCodes.Status503ServiceUnavailable);
    }
});

app.Run();

static ProductDto ToProductDto(Product product) => new(
    product.Id,
    product.Category.Name,
    product.Type,
    product.Name,
    product.Image,
    product.Price,
    product.OldPrice,
    product.Badge,
    product.Rating,
    product.Reviews,
    product.Description,
    product.InStock,
    product.Socket,
    product.Specs);

static AdminProductDto ToAdminProductDto(Product product) => new(
    product.Id,
    product.CategoryId,
    product.Category.Name,
    product.Type,
    product.Name,
    product.Image,
    product.Price,
    product.OldPrice,
    product.Badge,
    product.Rating,
    product.Reviews,
    product.Description,
    product.InStock,
    product.Socket,
    product.Specs,
    product.IsActive);

static string? ValidateAdminProduct(
    int categoryId,
    string? type,
    string? name,
    string? image,
    long price,
    long oldPrice,
    string? badge,
    decimal rating,
    int reviews,
    string? description,
    int inStock,
    string? socket,
    string[]? specs)
{
    if (categoryId <= 0 ||
        string.IsNullOrWhiteSpace(type) || type.Trim().Length > 50 ||
        string.IsNullOrWhiteSpace(name) || name.Trim().Length > 240 ||
        string.IsNullOrWhiteSpace(image) || image.Trim().Length > 1000 ||
        price < 0 || oldPrice < 0 || rating is < 0 or > 5 || decimal.Round(rating, 1) != rating ||
        reviews < 0 || (badge?.Trim().Length ?? 0) > 40 ||
        (description?.Trim().Length ?? 0) > 2000 || inStock < 0 ||
        (socket?.Trim().Length ?? 0) > 40 ||
        (specs?.Length ?? 0) > 30 ||
        (specs?.Any(spec => spec is null || spec.Trim().Length > 200) ?? false))
    {
        return "Thông tin sản phẩm không hợp lệ. Hãy kiểm tra danh mục, tên, giá, tồn kho và thông số.";
    }

    return null;
}

static bool IsValidProductId(string? id) =>
    id is { Length: > 0 and <= 80 } &&
    id.All(character => char.IsAsciiLetterOrDigit(character) || character is '-' or '_' or '.');

static string? NormalizeOptional(string? value) =>
    string.IsNullOrWhiteSpace(value) ? null : value.Trim();

static string[] NormalizeSpecs(string[]? specs) =>
    specs?.Select(spec => spec.Trim()).Where(spec => spec.Length > 0).ToArray() ?? [];

static PromotionDto ToPromotionDto(Promotion promotion) => new(
    promotion.Code,
    promotion.Description,
    promotion.DiscountPercent,
    promotion.DiscountAmount,
    promotion.MinimumOrderAmount,
    promotion.MaximumDiscountAmount,
    promotion.EndsAt);

static long CalculateDiscount(Promotion promotion, long subtotal)
{
    var discount = promotion.DiscountPercent is not null
        ? (long)Math.Floor(subtotal * promotion.DiscountPercent.Value / 100m)
        : promotion.DiscountAmount ?? 0;
    if (promotion.MaximumDiscountAmount is not null)
    {
        discount = Math.Min(discount, promotion.MaximumDiscountAmount.Value);
    }
    return Math.Clamp(discount, 0, subtotal);
}

static string NormalizeEmail(string? email) => email?.Trim().ToLowerInvariant() ?? string.Empty;

static bool IsValidEmail(string email)
{
    if (email.Length is < 3 or > 254)
    {
        return false;
    }

    try
    {
        var parsed = new System.Net.Mail.MailAddress(email);
        return string.Equals(parsed.Address, email, StringComparison.OrdinalIgnoreCase);
    }
    catch (FormatException)
    {
        return false;
    }
}

static bool IsValidPassword(string? password) =>
    password is { Length: >= 10 and <= 128 } &&
    password.Any(char.IsUpper) &&
    password.Any(char.IsLower) &&
    password.Any(char.IsDigit);

static Guid? TryGetUserId(ClaimsPrincipal principal) =>
    Guid.TryParse(principal.FindFirstValue(ClaimTypes.NameIdentifier), out var userId) ? userId : null;

static Guid GetUserId(ClaimsPrincipal principal) =>
    TryGetUserId(principal) ?? throw new InvalidOperationException("The authenticated token has no valid user identifier.");

static UserProfileDto ToUserProfile(User user) => new(user.Id, user.FullName, user.Email, user.Phone);

static AuthenticatedUserDto CreateAuthResponse(User user, string secret, string issuer, string audience)
{
    var expiresAt = DateTime.UtcNow.AddHours(8);
    var claims = new[]
    {
        new Claim(ClaimTypes.NameIdentifier, user.Id.ToString()),
        new Claim(ClaimTypes.Name, user.FullName),
        new Claim(ClaimTypes.Email, user.Email),
        new Claim(ClaimTypes.Role, user.RoleId == 2 ? "Admin" : "Customer"),
    };
    var credentials = new SigningCredentials(
        new SymmetricSecurityKey(Encoding.UTF8.GetBytes(secret)),
        SecurityAlgorithms.HmacSha256);
    var token = new JwtSecurityToken(
        issuer,
        audience,
        claims,
        expires: expiresAt,
        signingCredentials: credentials);
    return new AuthenticatedUserDto(
        new JwtSecurityTokenHandler().WriteToken(token),
        expiresAt,
        ToUserProfile(user));
}

static async Task<(string Reply, IReadOnlyList<Product> Suggestions)> BuildChatAnswerAsync(
    string message,
    ApplicationDbContext db,
    CancellationToken cancellationToken)
{
    var normalized = message.ToLowerInvariant();
    var now = DateTimeOffset.UtcNow;
    string reply;
    IReadOnlyList<Product> suggestions = [];

    if (ContainsAny(normalized, "khuyến mãi", "khuyến mại", "mã giảm", "voucher", "coupon", "ưu đãi"))
    {
        var promotions = await db.Promotions.AsNoTracking()
            .Where(item => item.IsActive && item.StartsAt <= now && item.EndsAt > now)
            .OrderBy(item => item.EndsAt)
            .Select(item => new { item.Code, item.Description, item.MinimumOrderAmount })
            .ToListAsync(cancellationToken);
        reply = promotions.Count == 0
            ? "Hiện chưa có mã ưu đãi đang hoạt động. Bạn có thể xem lại trang Khuyến mãi để cập nhật chương trình mới."
            : "Các ưu đãi hiện có: " + string.Join("; ", promotions.Select(item =>
                $"{item.Code} — {item.Description} (đơn tối thiểu {item.MinimumOrderAmount:N0}₫)")) +
              ". Mã sẽ được kiểm tra lại theo điều kiện đơn hàng tại giỏ hàng.";
    }
    else if (ContainsAny(normalized, "giao hàng", "vận chuyển", "ship", "phí ship"))
    {
        reply = "NOVA PC hỗ trợ giao hàng toàn quốc. Đơn hàng từ 2.000.000₫ được miễn phí vận chuyển theo thông tin hiện tại của cửa hàng; phí và thời gian giao cụ thể sẽ hiển thị hoặc được xác nhận khi đặt hàng.";
    }
    else if (ContainsAny(normalized, "bảo hành", "đổi trả", "đổi hàng"))
    {
        reply = "Thông tin bảo hành được ghi theo từng sản phẩm và chính sách của hãng. Bạn hãy mở trang chi tiết sản phẩm để xem thông số; nếu cần kiểm tra trường hợp cụ thể, hãy liên hệ đội ngũ NOVA trước khi đặt hàng.";
        suggestions = await GetPopularProductsAsync(db, cancellationToken);
    }
    else if (ContainsAny(normalized, "tương thích", "socket", "lắp được", "lắp cùng"))
    {
        reply = "PC Builder kiểm tra tương thích socket CPU và mainboard trong lúc chọn linh kiện. Intel LGA1700 cần mainboard cùng socket; AMD AM5 cần mainboard AM5. Mở PC Builder để chọn linh kiện và xem cảnh báo tương thích.";
        suggestions = await db.Products.AsNoTracking()
            .Include(product => product.Category)
            .Where(product => product.IsActive && (product.Type == "CPU" || product.Type == "Mainboard"))
            .OrderBy(product => product.Type)
            .ThenBy(product => product.Name)
            .Take(4)
            .ToListAsync(cancellationToken);
    }
    else if (ContainsAny(normalized, "ngân sách", "build pc", "tư vấn cấu hình", "cấu hình", "gaming", "render", "văn phòng"))
    {
        reply = "Bạn có thể dùng AI Builder để nhập ngân sách và mục đích sử dụng. Hệ thống đề xuất CPU, mainboard, RAM, VGA và SSD tương thích; bạn có thể xem lý do chọn từng linh kiện, đổi linh kiện và thêm cấu hình vào giỏ.";
        suggestions = await GetPopularProductsAsync(db, cancellationToken);
    }
    else if (ContainsAny(normalized, "giá", "còn hàng", "tồn kho", "sản phẩm", "cpu", "gpu", "vga", "ram", "ssd", "mainboard"))
    {
        suggestions = await GetPopularProductsAsync(db, cancellationToken);
        reply = "Mình đã tìm một số sản phẩm nổi bật trong danh mục. Chọn sản phẩm để xem giá, tồn kho và thông số cập nhật; bạn cũng có thể tìm theo tên ở thanh tìm kiếm.";
    }
    else
    {
        reply = "Mình có thể hỗ trợ tìm sản phẩm, thông tin khuyến mãi, giao hàng, bảo hành, hoặc tư vấn cấu hình PC theo ngân sách. Bạn cho mình biết nhu cầu cụ thể nhé.";
    }

    return (reply, suggestions);
}

static bool ContainsAny(string value, params string[] terms) =>
    terms.Any(term => value.Contains(term, StringComparison.Ordinal));

static Task<List<Product>> GetPopularProductsAsync(ApplicationDbContext db, CancellationToken cancellationToken) =>
    db.Products.AsNoTracking()
        .Include(product => product.Category)
        .Where(product => product.IsActive && product.InStock > 0)
        .OrderByDescending(product => product.Rating)
        .ThenByDescending(product => product.Reviews)
        .Take(4)
        .ToListAsync(cancellationToken);
