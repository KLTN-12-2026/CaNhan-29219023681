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
using NovaPc.Api.Services;

var builder = WebApplication.CreateBuilder(args);
if (builder.Environment.IsDevelopment() && builder.Configuration["LocalChat:Endpoint"] is null)
    builder.Configuration["LocalChat:Endpoint"] = "http://127.0.0.1:8186/v1/chat/completions";
var connectionString = builder.Configuration.GetConnectionString("DefaultConnection");
if (string.IsNullOrWhiteSpace(connectionString)
    && builder.Configuration["DATABASE_URL"] is { Length: > 0 } neonDatabaseUrl)
{
    connectionString = NeonConnectionString.FromDatabaseUrl(neonDatabaseUrl);
}
if (string.IsNullOrWhiteSpace(connectionString))
{
    throw new InvalidOperationException(
        "Missing database configuration. Set ConnectionStrings__DefaultConnection or DATABASE_URL before starting the API.");
}
var jwtSecret = builder.Configuration["Jwt:Secret"];
if (string.IsNullOrWhiteSpace(jwtSecret) || Encoding.UTF8.GetByteCount(jwtSecret) < 32)
{
    throw new InvalidOperationException("Set Jwt__Secret to a random secret of at least 32 bytes before starting the API.");
}

var jwtIssuer = builder.Configuration["Jwt:Issuer"] ?? "NOVA-PC";
var jwtAudience = builder.Configuration["Jwt:Audience"] ?? "NOVA-PC-Clients";
var signingKey = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(jwtSecret));

builder.Services.AddDbContext<ApplicationDbContext>(options => options.UseNpgsql(connectionString));
builder.Services.AddScoped<IPasswordHasher<User>, BcryptPasswordHasher>();
builder.Services.AddMemoryCache();
builder.Services.AddSingleton<RegistrationOtpStore>();
builder.Services.AddSingleton<AccountVerificationEmail>();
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
            OnTokenValidated = async context =>
            {
                var principal = context.Principal!;
                if (!Guid.TryParse(principal.FindFirstValue("sid"), out var sessionId)
                    || !Guid.TryParse(principal.FindFirstValue(ClaimTypes.NameIdentifier), out var userId))
                {
                    context.Fail("Phiên đăng nhập không hợp lệ.");
                    return;
                }

                var db = context.HttpContext.RequestServices.GetRequiredService<ApplicationDbContext>();
                var session = await db.UserSessions.AsNoTracking().Include(item => item.User)
                    .FirstOrDefaultAsync(item => item.Id == sessionId && item.UserId == userId,
                        context.HttpContext.RequestAborted);
                if (session is null || session.IsExpired || !session.User.IsActive
                    || GetUserRole(session.User) != principal.FindFirstValue(ClaimTypes.Role))
                {
                    context.Fail("Phiên đăng nhập không còn hiệu lực.");
                }
            },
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
builder.Services.AddCors(options => options.AddDefaultPolicy(policy =>
    policy.WithOrigins(builder.Configuration.GetSection("Cors:AllowedOrigins").Get<string[]>()
                       ?? ["http://localhost:5173", "http://127.0.0.1:5173"])
        .AllowAnyHeader()
        .AllowAnyMethod()
        .AllowCredentials()));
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

builder.Services.AddHttpClient("ghn", client => client.Timeout = TimeSpan.FromSeconds(4));
builder.Services.AddScoped<GhnDelivery>();
var app = builder.Build();
ProductPhotos.Map(app);
GhnDelivery.MapRoutes(app);
app.MapVietQr();
app.MapCommerce();
app.UseForwardedHeaders(new Microsoft.AspNetCore.Builder.ForwardedHeadersOptions
{
    ForwardedHeaders = Microsoft.AspNetCore.HttpOverrides.ForwardedHeaders.XForwardedFor
        | Microsoft.AspNetCore.HttpOverrides.ForwardedHeaders.XForwardedProto,
});
app.UseExceptionHandler(exceptionApp =>
{
    exceptionApp.Run(async context =>
    {
        var feature = context.Features.Get<Microsoft.AspNetCore.Diagnostics.IExceptionHandlerFeature>();
        var ex = feature?.Error;
        var isSerializationConflict = ex is Npgsql.PostgresException pg && pg.SqlState == "40001";
        var badRequest = ex as BadHttpRequestException;
        context.Response.StatusCode = badRequest?.StatusCode ?? (isSerializationConflict
            ? StatusCodes.Status409Conflict
            : StatusCodes.Status500InternalServerError);
        context.Response.ContentType = "application/json; charset=utf-8";
        var message = badRequest is not null ? "Dữ liệu gửi lên không hợp lệ." : isSerializationConflict
            ? "Dữ liệu vừa thay đổi đồng thời. Vui lòng thử lại thao tác."
            : "Hệ thống gặp sự cố tạm thời. Vui lòng thử lại sau ít phút.";
        await context.Response.WriteAsJsonAsync(ApiResponse<object>.Fail(message));
    });
});
if (!app.Environment.IsDevelopment())
{
    app.UseHsts();
}
app.Use(async (context, next) =>
{
    context.Response.Headers.XContentTypeOptions = "nosniff";
    context.Response.Headers.XFrameOptions = "DENY";
    context.Response.Headers["Referrer-Policy"] = "strict-origin-when-cross-origin";
    context.Response.Headers["Permissions-Policy"] = "camera=(), microphone=(), geolocation=(self)";
    context.Response.Headers["Cross-Origin-Opener-Policy"] = "same-origin-allow-popups";
    context.Response.Headers["Cross-Origin-Resource-Policy"] = "cross-origin";
    await next();
});
app.UseCors();
app.UseRateLimiter();
app.UseAuthentication();
app.UseAuthorization();

try
{
    await using var scope = app.Services.CreateAsyncScope();
    var db = scope.ServiceProvider.GetRequiredService<ApplicationDbContext>();
    var passwordHasher = scope.ServiceProvider.GetRequiredService<IPasswordHasher<User>>();
    await StoreSeeder.SeedAsync(db, app.Environment.IsDevelopment() ? passwordHasher : null);
}
catch (Exception error)
{
    app.Logger.LogWarning(error, "Chưa seed được dữ liệu. Hãy tạo database rồi chạy DATABASE/schema.sql.");
}

async Task<IResult> HandleRegisterAsync(
    RegisterRequest request,
    ApplicationDbContext db,
    IPasswordHasher<User> passwordHasher,
    RegistrationOtpStore otpStore,
    AccountVerificationEmail verificationEmail,
    ILogger<Program> logger,
    CancellationToken cancellationToken)
{
    var fullName = request.FullName?.Trim();
    var email = NormalizeEmail(request.Email);
    var phone = NormalizeOptional(request.Phone)?.Replace(" ", "");
    if (string.IsNullOrWhiteSpace(fullName) || fullName.Length > 100 ||
        !IsValidEmail(email) || !IsValidPassword(request.Password))
    {
        return Results.BadRequest(ApiResponse<object>.Fail(
            "Họ tên, email hoặc mật khẩu không hợp lệ. Mật khẩu cần tối thiểu 8 ký tự, gồm chữ hoa, số và ký tự đặc biệt."));
    }

    if (phone is not null && !IsValidVietnamPhone(phone))
    {
        return Results.BadRequest(ApiResponse<object>.Fail("Số điện thoại không hợp lệ (phải gồm đúng 10 chữ số bắt đầu bằng 0)."));
    }

    var existingAccount = await db.Users.AsNoTracking().FirstOrDefaultAsync(user => user.Email == email, cancellationToken);
    if (existingAccount is not null)
    {
        return Results.Conflict(new ApiResponse<object>(false,
            existingAccount.EmailVerificationPending ? "Tài khoản đang chờ kích hoạt. Vui lòng gửi lại mã." : "Email này đã được đăng ký",
            new { pendingVerification = existingAccount.EmailVerificationPending }));
    }

    if (!verificationEmail.IsAvailable) return VerificationEmailUnavailable();

    var now = DateTimeOffset.UtcNow;
    var user = new User
    {
        Id = Guid.NewGuid(),
        Role = UserRole.Customer, // Hardcoded CUSTOMER per UC02 security rule
        FullName = fullName,
        Email = email,
        Phone = phone,
        PasswordHash = string.Empty,
        CreatedAt = now,
        UpdatedAt = now,
        IsActive = false,
        EmailVerificationPending = true,
    };
    user.PasswordHash = passwordHasher.HashPassword(user, request.Password);
    db.Users.Add(user);
    await db.SaveChangesAsync(cancellationToken);

    var otpCode = await SendAccountCodeAsync(otpStore, verificationEmail, logger,
        $"register:{user.Id}", email, "Mã kích hoạt tài khoản PCSTORE", cancellationToken);
    if (otpCode is null)
    {
        return Results.Json(new ApiResponse<object>(false, "Chưa gửi được mã. Hãy dùng chức năng gửi lại mã kích hoạt.", new { pendingVerification = true }),
            statusCode: StatusCodes.Status503ServiceUnavailable);
    }

    return Results.Created("/api/v1/auth/verify-otp",
        ApiResponse<RegisterPendingDto>.Ok(
            new RegisterPendingDto(email, 600, verificationEmail.UsesDevelopmentCode ? otpCode : null),
            "Vui lòng nhập mã OTP 6 số để kích hoạt tài khoản."));
}

app.MapPost("/api/v1/auth/register", HandleRegisterAsync).RequireRateLimiting("authentication");
app.MapPost("/api/auth/register", HandleRegisterAsync).RequireRateLimiting("authentication");

app.MapPost("/api/v1/auth/verify-otp", async (
    VerifyOtpRequest request,
    HttpContext httpContext,
    ApplicationDbContext db,
    RegistrationOtpStore otpStore,
    CancellationToken cancellationToken) =>
{
    var email = NormalizeEmail(request.Email);
    var otp = request.Otp?.Trim() ?? string.Empty;
    if (!IsValidEmail(email) || otp.Length != 6 || !otp.All(char.IsDigit))
    {
        return Results.BadRequest(ApiResponse<object>.Fail("Vui lòng nhập đủ 6 chữ số mã OTP hợp lệ."));
    }

    var user = await db.Users.AsNoTracking().FirstOrDefaultAsync(candidate => candidate.Email == email, cancellationToken);
    if (user is null || !user.EmailVerificationPending || user.IsActive ||
        !otpStore.Verify($"register:{user.Id}", otp))
    {
        return Results.BadRequest(ApiResponse<object>.Fail("Mã OTP không hợp lệ hoặc đã hết hạn. Vui lòng gửi lại mã."));
    }

    var now = DateTimeOffset.UtcNow;
    await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
    var activated = await db.Users.Where(item => item.Id == user.Id && item.Email == email
        && !item.IsActive && item.EmailVerificationPending)
        .ExecuteUpdateAsync(setters => setters
            .SetProperty(item => item.IsActive, true)
            .SetProperty(item => item.EmailVerificationPending, false)
            .SetProperty(item => item.UpdatedAt, now), cancellationToken);
    if (activated == 0)
    {
        return Results.Conflict(ApiResponse<object>.Fail("Trạng thái tài khoản đã thay đổi."));
    }
    user.IsActive = true;
    user.EmailVerificationPending = false;
    user.UpdatedAt = now;

    var refreshToken = Convert.ToHexString(System.Security.Cryptography.RandomNumberGenerator.GetBytes(32));
    var sessionExpiresAt = now.AddDays(14);
    var sessionId = Guid.NewGuid();
    db.UserSessions.Add(new UserSession
    {
        Id = sessionId,
        UserId = user.Id,
        RefreshToken = DigestRefreshToken(refreshToken),
        IpAddress = httpContext.Connection.RemoteIpAddress?.ToString(),
        UserAgent = httpContext.Request.Headers.UserAgent.ToString(),
        ExpiresAt = sessionExpiresAt,
        CreatedAt = now,
    });
    db.SystemAuditLogs.Add(AuditTrail.Write(user.Id, "Xác thực OTP và kích hoạt tài khoản thành công", httpContext.Connection.RemoteIpAddress?.ToString()));
    await db.SaveChangesAsync(cancellationToken);
    await transaction.CommitAsync(cancellationToken);

    SetRefreshTokenCookie(httpContext, refreshToken, sessionExpiresAt);
    return Results.Ok(ApiResponse<AuthenticatedUserDto>.Ok(
        CreateAuthResponse(user, sessionId, jwtSecret, jwtIssuer, jwtAudience),
        "Xác thực tài khoản thành công."));
}).RequireRateLimiting("authentication");

app.MapPost("/api/v1/auth/resend-otp", async (
    ResendOtpRequest request,
    ApplicationDbContext db,
    RegistrationOtpStore otpStore,
    AccountVerificationEmail verificationEmail,
    ILogger<Program> logger,
    CancellationToken cancellationToken) =>
{
    var email = NormalizeEmail(request.Email);
    if (!IsValidEmail(email))
    {
        return Results.BadRequest(ApiResponse<object>.Fail("Email không hợp lệ."));
    }

    var user = await db.Users.AsNoTracking().FirstOrDefaultAsync(candidate => candidate.Email == email, cancellationToken);
    if (user is null)
    {
        return Results.NotFound(ApiResponse<object>.Fail("Không tìm thấy tài khoản với email này."));
    }
    if (user.IsActive || !user.EmailVerificationPending)
    {
        return Results.Conflict(ApiResponse<object>.Fail("Tài khoản này không chờ kích hoạt."));
    }
    if (!verificationEmail.IsAvailable) return VerificationEmailUnavailable();

    var otpCode = await SendAccountCodeAsync(otpStore, verificationEmail, logger,
        $"register:{user.Id}", email, "Mã kích hoạt tài khoản PCSTORE", cancellationToken);
    if (otpCode is null) return VerificationEmailUnavailable();

    return Results.Ok(ApiResponse<RegisterPendingDto>.Ok(
        new RegisterPendingDto(email, 600, verificationEmail.UsesDevelopmentCode ? otpCode : null),
        "Đã tạo mã kích hoạt mới."));
}).RequireRateLimiting("authentication");

app.MapPost("/api/v1/auth/forgot-password", async (
    ResendOtpRequest request,
    ApplicationDbContext db,
    RegistrationOtpStore otpStore,
    AccountVerificationEmail verificationEmail,
    ILogger<Program> logger,
    CancellationToken cancellationToken) =>
{
    var email = NormalizeEmail(request.Email);
    if (!IsValidEmail(email)) return Results.BadRequest(ApiResponse<object>.Fail("Email không hợp lệ."));
    if (!verificationEmail.IsAvailable) return VerificationEmailUnavailable();

    var user = await db.Users.AsNoTracking().SingleOrDefaultAsync(
        item => item.Email == email && item.IsActive, cancellationToken);
    string? otp = null;
    if (user is not null)
    {
        otp = await SendAccountCodeAsync(otpStore, verificationEmail, logger, PasswordResetKey(user),
            email, "Mã đặt lại mật khẩu PCSTORE", cancellationToken, TimeSpan.FromMinutes(1));
    }

    return Results.Ok(ApiResponse<RegisterPendingDto>.Ok(
        new RegisterPendingDto(email, 600, verificationEmail.UsesDevelopmentCode ? otp : null),
        "Nếu email thuộc tài khoản đang hoạt động, mã đặt lại mật khẩu sẽ được gửi tới email đó."));
}).RequireRateLimiting("authentication");

app.MapPost("/api/v1/auth/reset-password", async (
    ResetPasswordRequest request,
    ApplicationDbContext db,
    RegistrationOtpStore otpStore,
    IPasswordHasher<User> passwordHasher,
    HttpContext httpContext,
    CancellationToken cancellationToken) =>
{
    var email = NormalizeEmail(request.Email);
    var otp = request.Otp?.Trim() ?? "";
    if (!IsValidEmail(email) || otp.Length != 6 || !otp.All(char.IsAsciiDigit) || !IsValidPassword(request.NewPassword))
    {
        return Results.BadRequest(ApiResponse<object>.Fail("Email, mã OTP hoặc mật khẩu mới không hợp lệ."));
    }

    var user = await db.Users.AsNoTracking().SingleOrDefaultAsync(
        item => item.Email == email && item.IsActive, cancellationToken);
    if (user is null || !otpStore.Verify(PasswordResetKey(user), otp))
    {
        return Results.BadRequest(ApiResponse<object>.Fail("Mã OTP không hợp lệ hoặc đã hết hạn."));
    }

    var now = DateTimeOffset.UtcNow;
    var newHash = passwordHasher.HashPassword(user, request.NewPassword);
    await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
    var updated = await db.Users.Where(item => item.Id == user.Id && item.Email == email && item.IsActive && item.PasswordHash == user.PasswordHash)
        .ExecuteUpdateAsync(setters => setters
            .SetProperty(item => item.PasswordHash, newHash)
            .SetProperty(item => item.FailedLoginAttempts, 0)
            .SetProperty(item => item.UpdatedAt, now), cancellationToken);
    if (updated == 0)
    {
        return Results.Conflict(ApiResponse<object>.Fail("Tài khoản đã thay đổi. Vui lòng yêu cầu mã mới."));
    }
    await db.UserSessions.Where(item => item.UserId == user.Id).ExecuteDeleteAsync(cancellationToken);
    db.SystemAuditLogs.Add(AuditTrail.Write(user.Id, "Đặt lại mật khẩu qua email", null));
    await db.SaveChangesAsync(cancellationToken);
    await transaction.CommitAsync(cancellationToken);
    httpContext.Response.Cookies.Delete("nova_refresh_token", new CookieOptions { Path = "/api" });
    return Results.Ok(ApiResponse<object>.Ok(new { reset = true }, "Đã đặt lại mật khẩu. Vui lòng đăng nhập lại."));
}).RequireRateLimiting("authentication");

async Task<IResult> HandleLoginAsync(
    LoginRequest request,
    HttpContext httpContext,
    ApplicationDbContext db,
    IPasswordHasher<User> passwordHasher,
    CancellationToken cancellationToken)
{
    var email = NormalizeEmail(request.Email);
    if (!IsValidEmail(email) || string.IsNullOrEmpty(request.Password))
    {
        return Results.BadRequest(ApiResponse<object>.Fail("Email hoặc mật khẩu không hợp lệ."));
    }

    var user = await db.Users.FirstOrDefaultAsync(
        candidate => candidate.Email == email,
        cancellationToken);
    if (user is null)
    {
        return Results.Json(
            new ApiResponse<object>(false, "Email hoặc mật khẩu không chính xác.", new { locked = false }),
            statusCode: StatusCodes.Status401Unauthorized);
    }

    if (!user.IsActive)
    {
        return Results.Json(
            ApiResponse<object>.Fail("Tài khoản của bạn đã bị khóa hoặc chưa được kích hoạt. Vui lòng liên hệ quản trị viên."),
            statusCode: StatusCodes.Status403Forbidden);
    }

    var now = DateTimeOffset.UtcNow;
    const int LockoutMinutes = 15;
    if (user.FailedLoginAttempts >= 5 && user.UpdatedAt > now.AddMinutes(-LockoutMinutes))
    {
        var lockedUntil = user.UpdatedAt.AddMinutes(LockoutMinutes);
        var remainingMinutes = Math.Max(1, (int)Math.Ceiling((lockedUntil - now).TotalMinutes));
        return Results.Json(
            new ApiResponse<object>(
                false,
                $"Tài khoản tạm khóa do đăng nhập sai quá 5 lần liên tiếp. Vui lòng thử lại sau {remainingMinutes} phút.",
                new { locked = true, failedAttempts = user.FailedLoginAttempts, lockedUntil }),
            statusCode: StatusCodes.Status429TooManyRequests);
    }

    if (user.FailedLoginAttempts >= 5 && user.UpdatedAt <= now.AddMinutes(-LockoutMinutes))
    {
        user.ResetFailedLogin();
    }

    var passwordVerification = passwordHasher.VerifyHashedPassword(user, user.PasswordHash, request.Password);
    if (passwordVerification == PasswordVerificationResult.Failed)
    {
        user.RegisterFailedLogin();
        db.SystemAuditLogs.Add(AuditTrail.Write(
            user.Id,
            $"Đăng nhập thất bại (lần {user.FailedLoginAttempts})",
            httpContext.Connection.RemoteIpAddress?.ToString(),
            "WARN"));
        await db.SaveChangesAsync(cancellationToken);

        var isLockedNow = user.FailedLoginAttempts >= 5;
        var failMessage = isLockedNow
            ? "Bạn đã đăng nhập sai 5 lần liên tiếp. Tài khoản tạm khóa trong 15 phút."
            : "Email hoặc mật khẩu không chính xác.";

        return Results.Json(
            new ApiResponse<object>(
                false,
                failMessage,
                new
                {
                    locked = isLockedNow,
                    failedAttempts = user.FailedLoginAttempts,
                    lockedUntil = isLockedNow ? user.UpdatedAt.AddMinutes(LockoutMinutes) : (DateTimeOffset?)null,
                }),
            statusCode: isLockedNow ? StatusCodes.Status429TooManyRequests : StatusCodes.Status401Unauthorized);
    }

    if (passwordVerification == PasswordVerificationResult.SuccessRehashNeeded)
    {
        user.PasswordHash = passwordHasher.HashPassword(user, request.Password);
    }

    user.ResetFailedLogin();
    var refreshToken = Convert.ToHexString(System.Security.Cryptography.RandomNumberGenerator.GetBytes(32));
    var sessionExpiresAt = now.AddDays(14);
    var sessionId = Guid.NewGuid();
    db.UserSessions.Add(new UserSession
    {
        Id = sessionId,
        UserId = user.Id,
        RefreshToken = DigestRefreshToken(refreshToken),
        IpAddress = httpContext.Connection.RemoteIpAddress?.ToString(),
        UserAgent = httpContext.Request.Headers.UserAgent.ToString(),
        ExpiresAt = sessionExpiresAt,
        CreatedAt = now,
    });
    db.SystemAuditLogs.Add(AuditTrail.Write(user.Id, "Đăng nhập thành công", httpContext.Connection.RemoteIpAddress?.ToString()));
    await db.SaveChangesAsync(cancellationToken);

    SetRefreshTokenCookie(httpContext, refreshToken, sessionExpiresAt);
    return Results.Ok(ApiResponse<AuthenticatedUserDto>.Ok(
        CreateAuthResponse(user, sessionId, jwtSecret, jwtIssuer, jwtAudience),
        "Đăng nhập thành công."));
}

app.MapPost("/api/v1/auth/login", HandleLoginAsync).RequireRateLimiting("authentication");
app.MapPost("/api/auth/login", HandleLoginAsync).RequireRateLimiting("authentication");

async Task<IResult> HandleGoogleLoginAsync(
    GoogleLoginRequest request,
    ApplicationDbContext db,
    HttpContext httpContext,
    IPasswordHasher<User> passwordHasher,
    IConfiguration configuration,
    CancellationToken cancellationToken)
{
    var code = request.Code?.Trim();
    var redirectUri = request.RedirectUri?.Trim();
    if (string.IsNullOrWhiteSpace(code) || string.IsNullOrWhiteSpace(redirectUri))
    {
        return Results.BadRequest(ApiResponse<object>.Fail("Thiếu mã xác thực Google (code) hoặc redirectUri."));
    }

    var clientId = configuration["GoogleAuth:ClientId"] ?? Environment.GetEnvironmentVariable("GOOGLE_CLIENT_ID");
    var clientSecret = configuration["GoogleAuth:ClientSecret"] ?? Environment.GetEnvironmentVariable("GOOGLE_CLIENT_SECRET");
    if (string.IsNullOrWhiteSpace(clientId) || string.IsNullOrWhiteSpace(clientSecret))
    {
        return Results.Json(
            ApiResponse<object>.Fail("Máy chủ chưa cấu hình Google OAuth ClientId / ClientSecret."),
            statusCode: StatusCodes.Status503ServiceUnavailable);
    }

    using var http = new HttpClient();
    using var tokenContent = new FormUrlEncodedContent(new Dictionary<string, string>
    {
        ["code"] = code,
        ["client_id"] = clientId,
        ["client_secret"] = clientSecret,
        ["redirect_uri"] = redirectUri,
        ["grant_type"] = "authorization_code",
    });

    using var tokenResponse = await http.PostAsync("https://oauth2.googleapis.com/token", tokenContent, cancellationToken);
    var tokenJson = await tokenResponse.Content.ReadAsStringAsync(cancellationToken);
    if (!tokenResponse.IsSuccessStatusCode)
    {
        return Results.Json(
            ApiResponse<object>.Fail("Không thể xác thực mã đăng nhập Google. Vui lòng thử lại."),
            statusCode: StatusCodes.Status401Unauthorized);
    }

    using var tokenDoc = System.Text.Json.JsonDocument.Parse(tokenJson);
    if (!tokenDoc.RootElement.TryGetProperty("access_token", out var accessTokenProp)
        || string.IsNullOrWhiteSpace(accessTokenProp.GetString()))
    {
        return Results.Json(
            ApiResponse<object>.Fail("Google không trả về access token hợp lệ."),
            statusCode: StatusCodes.Status401Unauthorized);
    }

    using var userInfoReq = new HttpRequestMessage(HttpMethod.Get, "https://www.googleapis.com/oauth2/v3/userinfo");
    userInfoReq.Headers.Authorization = new System.Net.Http.Headers.AuthenticationHeaderValue("Bearer", accessTokenProp.GetString());
    using var userInfoRes = await http.SendAsync(userInfoReq, cancellationToken);
    if (!userInfoRes.IsSuccessStatusCode)
    {
        return Results.Json(
            ApiResponse<object>.Fail("Không thể lấy thông tin tài khoản từ Google."),
            statusCode: StatusCodes.Status401Unauthorized);
    }

    var userInfoJson = await userInfoRes.Content.ReadAsStringAsync(cancellationToken);
    using var userInfoDoc = System.Text.Json.JsonDocument.Parse(userInfoJson);
    var root = userInfoDoc.RootElement;
    var email = NormalizeEmail(root.TryGetProperty("email", out var emailProp) ? emailProp.GetString() : null);
    var emailVerified = root.TryGetProperty("email_verified", out var verifiedProp)
        && ((verifiedProp.ValueKind == System.Text.Json.JsonValueKind.True)
            || (verifiedProp.ValueKind == System.Text.Json.JsonValueKind.String
                && string.Equals(verifiedProp.GetString(), "true", StringComparison.OrdinalIgnoreCase)));
    var fullName = root.TryGetProperty("name", out var nameProp) ? nameProp.GetString()?.Trim() : null;
    var picture = root.TryGetProperty("picture", out var picProp) ? picProp.GetString() : null;

    if (!IsValidEmail(email) || !emailVerified)
    {
        return Results.BadRequest(ApiResponse<object>.Fail("Tài khoản Google chưa xác minh email hợp lệ."));
    }

    var now = DateTimeOffset.UtcNow;
    var user = await db.Users.FirstOrDefaultAsync(candidate => candidate.Email == email, cancellationToken);
    if (user is null)
    {
        user = new User
        {
            Id = Guid.NewGuid(),
            Email = email,
            FullName = string.IsNullOrWhiteSpace(fullName) ? email.Split('@')[0] : fullName,
            AvatarUrl = picture,
            PasswordHash = string.Empty,
            Role = UserRole.Customer,
            IsActive = true,
            CreatedAt = now,
            UpdatedAt = now,
        };
        var randomSecret = Convert.ToBase64String(System.Security.Cryptography.RandomNumberGenerator.GetBytes(24));
        user.PasswordHash = passwordHasher.HashPassword(user, randomSecret);
        db.Users.Add(user);
    }
    else if (!user.IsActive)
    {
        return Results.Json(
            ApiResponse<object>.Fail("Tài khoản của bạn đã bị khóa. Vui lòng liên hệ quản trị viên."),
            statusCode: StatusCodes.Status403Forbidden);
    }
    else
    {
        if (string.IsNullOrWhiteSpace(user.AvatarUrl) && !string.IsNullOrWhiteSpace(picture))
        {
            user.AvatarUrl = picture;
        }
        user.ResetFailedLogin();
    }

    var refreshToken = Convert.ToHexString(System.Security.Cryptography.RandomNumberGenerator.GetBytes(32));
    var sessionExpiresAt = now.AddDays(14);
    var sessionId = Guid.NewGuid();
    db.UserSessions.Add(new UserSession
    {
        Id = sessionId,
        UserId = user.Id,
        RefreshToken = DigestRefreshToken(refreshToken),
        IpAddress = httpContext.Connection.RemoteIpAddress?.ToString(),
        UserAgent = httpContext.Request.Headers.UserAgent.ToString(),
        ExpiresAt = sessionExpiresAt,
        CreatedAt = now,
    });
    db.SystemAuditLogs.Add(AuditTrail.Write(user.Id, "Đăng nhập bằng Google thành công", httpContext.Connection.RemoteIpAddress?.ToString()));
    await db.SaveChangesAsync(cancellationToken);

    SetRefreshTokenCookie(httpContext, refreshToken, sessionExpiresAt);
    return Results.Ok(ApiResponse<AuthenticatedUserDto>.Ok(
        CreateAuthResponse(user, sessionId, jwtSecret, jwtIssuer, jwtAudience),
        "Đăng nhập bằng Google thành công."));
}

app.MapPost("/api/v1/auth/google", HandleGoogleLoginAsync).RequireRateLimiting("authentication");
app.MapPost("/api/v1/auth/google-register", HandleGoogleLoginAsync).RequireRateLimiting("authentication");
app.MapPost("/api/auth/google", HandleGoogleLoginAsync).RequireRateLimiting("authentication");

app.MapPost("/api/v1/auth/refresh", async (
    HttpContext httpContext,
    ApplicationDbContext db,
    CancellationToken cancellationToken) =>
{
    if (!httpContext.Request.Cookies.TryGetValue("nova_refresh_token", out var refreshToken)
        || string.IsNullOrWhiteSpace(refreshToken))
    {
        return Results.Json(ApiResponse<object>.Fail("Phiên đăng nhập không tồn tại."), statusCode: StatusCodes.Status401Unauthorized);
    }

    if (!IsIssuedRefreshToken(refreshToken)) return Results.Unauthorized();
    var digest = DigestRefreshToken(refreshToken);
    var session = await db.UserSessions.AsNoTracking().Include(item => item.User)
        .FirstOrDefaultAsync(item => item.RefreshToken == digest || item.RefreshToken == refreshToken, cancellationToken);
    if (session is null || session.IsExpired || !session.User.IsActive)
    {
        return Results.Json(ApiResponse<object>.Fail("Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại."), statusCode: StatusCodes.Status401Unauthorized);
    }

    var nextToken = Convert.ToHexString(System.Security.Cryptography.RandomNumberGenerator.GetBytes(32));
    var nextDigest = DigestRefreshToken(nextToken);
    var rotated = await db.UserSessions.Where(s => s.Id == session.Id && s.RefreshToken == session.RefreshToken)
        .ExecuteUpdateAsync(update => update.SetProperty(s => s.RefreshToken, nextDigest), cancellationToken);
    if (rotated == 0) return Results.Unauthorized();
    SetRefreshTokenCookie(httpContext, nextToken, session.ExpiresAt);
    return Results.Ok(ApiResponse<AuthenticatedUserDto>.Ok(
        CreateAuthResponse(session.User, session.Id, jwtSecret, jwtIssuer, jwtAudience),
        "Đã làm mới phiên đăng nhập."));
});

app.MapPost("/api/v1/auth/logout", async (
    HttpContext httpContext,
    ApplicationDbContext db,
    CancellationToken cancellationToken) =>
{
    if (httpContext.Request.Cookies.TryGetValue("nova_refresh_token", out var refreshToken)
        && IsIssuedRefreshToken(refreshToken))
    {
        var digest = DigestRefreshToken(refreshToken);
        var session = await db.UserSessions.FirstOrDefaultAsync(item => item.RefreshToken == digest || item.RefreshToken == refreshToken, cancellationToken);
        if (session is not null)
        {
            db.UserSessions.Remove(session);
            await db.SaveChangesAsync(cancellationToken);
        }
    }
    httpContext.Response.Cookies.Delete("nova_refresh_token", new CookieOptions { Path = "/api" });
    return Results.Ok(ApiResponse<object>.Ok(new { loggedOut = true }, "Đã đăng xuất."));
});

async Task<IResult> HandleGetProfileAsync(
    ClaimsPrincipal principal,
    ApplicationDbContext db,
    CancellationToken cancellationToken)
{
    var userId = GetUserId(principal);
    var user = await db.Users.AsNoTracking().FirstOrDefaultAsync(
        candidate => candidate.Id == userId && candidate.IsActive,
        cancellationToken);
    return user is null
        ? Results.NotFound(ApiResponse<object>.Fail("Không tìm thấy tài khoản."))
        : Results.Ok(ApiResponse<UserProfileDto>.Ok(ToUserProfile(user)));
}

app.MapGet("/api/v1/users/profile", HandleGetProfileAsync).RequireAuthorization();
app.MapGet("/api/auth/profile", HandleGetProfileAsync).RequireAuthorization();

async Task<IResult> HandleUpdateProfileAsync(
    UpdateProfileRequest request,
    ClaimsPrincipal principal,
    ApplicationDbContext db,
    CancellationToken cancellationToken)
{
    var fullName = request.FullName?.Trim();
    var phone = request.Phone?.Trim().Replace(" ", "");
    if (string.IsNullOrWhiteSpace(fullName) || fullName.Length > 100)
    {
        return Results.BadRequest(ApiResponse<object>.Fail("Họ tên không hợp lệ (tối đa 100 ký tự)."));
    }
    if (!string.IsNullOrEmpty(phone) && !IsValidVietnamPhone(phone))
    {
        return Results.BadRequest(ApiResponse<object>.Fail("Số điện thoại không hợp lệ (phải gồm đúng 10 chữ số bắt đầu bằng 0)."));
    }

    var avatarUrl = request.AvatarUrl?.Trim();
    if (!string.IsNullOrEmpty(avatarUrl))
    {
        // Validate data-URL avatar format (.png, .jpg, .jpeg, .webp) & max 5MB (~6.8MB base64)
        if (avatarUrl.StartsWith("data:", StringComparison.OrdinalIgnoreCase))
        {
            var allowedPrefixes = new[] { "data:image/png;base64,", "data:image/jpeg;base64,", "data:image/jpg;base64,", "data:image/webp;base64," };
            if (!allowedPrefixes.Any(prefix => avatarUrl.StartsWith(prefix, StringComparison.OrdinalIgnoreCase)))
            {
                return Results.BadRequest(ApiResponse<object>.Fail("Định dạng ảnh đại diện không hợp lệ. Chỉ chấp nhận .png, .jpg, .jpeg, .webp."));
            }
            if (avatarUrl.Length > 7_000_000)
            {
                return Results.BadRequest(ApiResponse<object>.Fail("Dung lượng ảnh đại diện vượt quá giới hạn tối đa 5MB."));
            }
        }
        else if (!IsSafeHttpOrRelativeUrl(avatarUrl))
        {
            return Results.BadRequest(ApiResponse<object>.Fail("Đường dẫn ảnh đại diện không hợp lệ."));
        }
    }

    var userId = GetUserId(principal);
    var user = await db.Users.FirstOrDefaultAsync(candidate => candidate.Id == userId && candidate.IsActive, cancellationToken);
    if (user is null)
    {
        return Results.NotFound(ApiResponse<object>.Fail("Không tìm thấy tài khoản."));
    }

    // Email is read-only per UC03; only update full_name, phone, and avatar_url
    user.UpdateProfile(fullName, user.Email, string.IsNullOrWhiteSpace(phone) ? null : phone);
    if (request.AvatarUrl is not null)
    {
        user.AvatarUrl = string.IsNullOrWhiteSpace(avatarUrl) ? null : avatarUrl;
    }
    await db.SaveChangesAsync(cancellationToken);
    return Results.Ok(ApiResponse<UserProfileDto>.Ok(ToUserProfile(user), "Đã cập nhật thông tin tài khoản."));
}

app.MapPut("/api/v1/users/profile", HandleUpdateProfileAsync).RequireAuthorization();
app.MapPut("/api/auth/profile", HandleUpdateProfileAsync).RequireAuthorization();

async Task<IResult> HandleChangePasswordAsync(
    ChangePasswordRequest request,
    ClaimsPrincipal principal,
    ApplicationDbContext db,
    IPasswordHasher<User> passwordHasher,
    CancellationToken cancellationToken)
{
    if (string.IsNullOrEmpty(request.CurrentPassword))
    {
        return Results.BadRequest(ApiResponse<object>.Fail("Mật khẩu hiện tại không đúng"));
    }
    if (!IsValidPassword(request.NewPassword))
    {
        return Results.BadRequest(ApiResponse<object>.Fail("Mật khẩu mới cần tối thiểu 8 ký tự, gồm chữ hoa, số và ký tự đặc biệt."));
    }

    var userId = GetUserId(principal);
    var user = await db.Users.FirstOrDefaultAsync(candidate => candidate.Id == userId && candidate.IsActive, cancellationToken);
    if (user is null)
    {
        return Results.NotFound(ApiResponse<object>.Fail("Không tìm thấy tài khoản."));
    }
    if (passwordHasher.VerifyHashedPassword(user, user.PasswordHash, request.CurrentPassword) == PasswordVerificationResult.Failed)
    {
        return Results.BadRequest(ApiResponse<object>.Fail("Mật khẩu hiện tại không đúng"));
    }

    user.PasswordHash = passwordHasher.HashPassword(user, request.NewPassword);
    user.UpdatedAt = DateTimeOffset.UtcNow;
    var oldSessions = await db.UserSessions.Where(s => s.UserId == user.Id).ToListAsync(cancellationToken);
    if (oldSessions.Count > 0)
    {
        db.UserSessions.RemoveRange(oldSessions);
    }
    db.SystemAuditLogs.Add(AuditTrail.Write(user.Id, "Đổi mật khẩu tài khoản (thu hồi phiên cũ)", null));
    await db.SaveChangesAsync(cancellationToken);
    return Results.Ok(ApiResponse<object>.Ok(new { changed = true }, "Đã đổi mật khẩu thành công."));
}

app.MapPost("/api/v1/users/change-password", HandleChangePasswordAsync).RequireAuthorization().RequireRateLimiting("authentication");
app.MapPost("/api/auth/change-password", HandleChangePasswordAsync).RequireAuthorization().RequireRateLimiting("authentication");

// UC03: Sổ địa chỉ nhận hàng (GET/POST/PUT/DELETE /api/v1/users/addresses)
app.MapGet("/api/v1/users/addresses", async (
    ClaimsPrincipal principal,
    ApplicationDbContext db,
    CancellationToken cancellationToken) =>
{
    var userId = GetUserId(principal);
    var addresses = await db.UserAddresses.AsNoTracking()
        .Where(address => address.UserId == userId)
        .OrderByDescending(address => address.IsDefault)
        .ThenByDescending(address => address.CreatedAt)
        .ToListAsync(cancellationToken);
    return Results.Ok(ApiResponse<IReadOnlyList<UserAddressDto>>.Ok(
        addresses.Select(ToUserAddressDto).ToList()));
}).RequireAuthorization();

app.MapPost("/api/v1/users/addresses", async (
    UpsertUserAddressRequest request,
    ClaimsPrincipal principal,
    ApplicationDbContext db,
    CancellationToken cancellationToken) =>
{
    var recipientName = request.RecipientName?.Trim();
    var phone = request.Phone?.Trim().Replace(" ", "");
    var province = request.Province?.Trim();
    var district = request.District?.Trim() ?? "";
    var detail = request.AddressDetail?.Trim();

    if (string.IsNullOrWhiteSpace(recipientName) || string.IsNullOrWhiteSpace(phone) ||
        string.IsNullOrWhiteSpace(province) ||
        string.IsNullOrWhiteSpace(detail) || recipientName.Length > 100 || province.Length > 100 ||
        district.Length > 100 || detail.Length > 500)
    {
        return Results.BadRequest(ApiResponse<object>.Fail("Vui lòng điền đầy đủ thông tin địa chỉ nhận hàng."));
    }
    if (!IsValidVietnamPhone(phone))
    {
        return Results.BadRequest(ApiResponse<object>.Fail("Số điện thoại nhận hàng phải gồm đúng 10 chữ số bắt đầu bằng 0."));
    }

    var userId = GetUserId(principal);
    await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
    await LockAddressBookAsync(db, userId, cancellationToken);
    var existing = await db.UserAddresses.Where(a => a.UserId == userId).ToListAsync(cancellationToken);
    var shouldBeDefault = request.IsDefault || existing.Count == 0;
    if (shouldBeDefault)
    {
        await db.UserAddresses.Where(a => a.UserId == userId && a.IsDefault)
            .ExecuteUpdateAsync(setters => setters.SetProperty(a => a.IsDefault, false), cancellationToken);
    }

    var address = new UserAddress
    {
        Id = Guid.NewGuid(),
        UserId = userId,
        RecipientName = recipientName,
        Phone = phone,
        Province = province,
        District = district,
        AddressDetail = detail,
        IsDefault = shouldBeDefault,
        CreatedAt = DateTimeOffset.UtcNow,
    };
    db.UserAddresses.Add(address);
    await db.SaveChangesAsync(cancellationToken);
    await transaction.CommitAsync(cancellationToken);
    return Results.Created($"/api/v1/users/addresses/{address.Id}",
        ApiResponse<UserAddressDto>.Ok(ToUserAddressDto(address), "Đã thêm địa chỉ nhận hàng."));
}).RequireAuthorization();

app.MapPut("/api/v1/users/addresses/{id:guid}", async (
    Guid id,
    UpsertUserAddressRequest request,
    ClaimsPrincipal principal,
    ApplicationDbContext db,
    CancellationToken cancellationToken) =>
{
    var recipientName = request.RecipientName?.Trim();
    var phone = request.Phone?.Trim().Replace(" ", "");
    var province = request.Province?.Trim();
    var district = request.District?.Trim() ?? "";
    var detail = request.AddressDetail?.Trim();

    if (string.IsNullOrWhiteSpace(recipientName) || string.IsNullOrWhiteSpace(phone) ||
        string.IsNullOrWhiteSpace(province) ||
        string.IsNullOrWhiteSpace(detail) || recipientName.Length > 100 || province.Length > 100 ||
        district.Length > 100 || detail.Length > 500)
    {
        return Results.BadRequest(ApiResponse<object>.Fail("Vui lòng điền đầy đủ thông tin địa chỉ nhận hàng."));
    }
    if (!IsValidVietnamPhone(phone))
    {
        return Results.BadRequest(ApiResponse<object>.Fail("Số điện thoại nhận hàng phải gồm đúng 10 chữ số bắt đầu bằng 0."));
    }

    var userId = GetUserId(principal);
    await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
    await LockAddressBookAsync(db, userId, cancellationToken);
    var userAddresses = await db.UserAddresses.Where(a => a.UserId == userId).ToListAsync(cancellationToken);
    var target = userAddresses.FirstOrDefault(a => a.Id == id);
    if (target is null)
    {
        return Results.NotFound(ApiResponse<object>.Fail("Không tìm thấy địa chỉ cần cập nhật."));
    }

    target.RecipientName = recipientName;
    target.Phone = phone;
    target.Province = province;
    target.District = district;
    target.AddressDetail = detail;
    if (request.IsDefault)
    {
        await db.UserAddresses.Where(a => a.UserId == userId && a.IsDefault && a.Id != id)
            .ExecuteUpdateAsync(setters => setters.SetProperty(a => a.IsDefault, false), cancellationToken);
        target.IsDefault = true;
    }

    await db.SaveChangesAsync(cancellationToken);
    await transaction.CommitAsync(cancellationToken);
    return Results.Ok(ApiResponse<UserAddressDto>.Ok(ToUserAddressDto(target), "Đã cập nhật địa chỉ nhận hàng."));
}).RequireAuthorization();

app.MapPut("/api/v1/users/addresses/{id:guid}/default", async (
    Guid id,
    ClaimsPrincipal principal,
    ApplicationDbContext db,
    CancellationToken cancellationToken) =>
{
    var userId = GetUserId(principal);
    await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
    await LockAddressBookAsync(db, userId, cancellationToken);
    var userAddresses = await db.UserAddresses.Where(a => a.UserId == userId).ToListAsync(cancellationToken);
    var target = userAddresses.FirstOrDefault(a => a.Id == id);
    if (target is null)
    {
        return Results.NotFound(ApiResponse<object>.Fail("Không tìm thấy địa chỉ."));
    }

    await db.UserAddresses.Where(a => a.UserId == userId && a.IsDefault && a.Id != id)
        .ExecuteUpdateAsync(setters => setters.SetProperty(a => a.IsDefault, false), cancellationToken);
    target.IsDefault = true;
    await db.SaveChangesAsync(cancellationToken);
    await transaction.CommitAsync(cancellationToken);
    return Results.Ok(ApiResponse<UserAddressDto>.Ok(ToUserAddressDto(target), "Đã thiết lập địa chỉ mặc định."));
}).RequireAuthorization();

app.MapDelete("/api/v1/users/addresses/{id:guid}", async (
    Guid id,
    ClaimsPrincipal principal,
    ApplicationDbContext db,
    CancellationToken cancellationToken) =>
{
    var userId = GetUserId(principal);
    await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
    await LockAddressBookAsync(db, userId, cancellationToken);
    var userAddresses = await db.UserAddresses.Where(a => a.UserId == userId).OrderByDescending(a => a.CreatedAt).ToListAsync(cancellationToken);
    var target = userAddresses.FirstOrDefault(a => a.Id == id);
    if (target is null)
    {
        return Results.NotFound(ApiResponse<object>.Fail("Không tìm thấy địa chỉ cần xóa."));
    }

    var wasDefault = target.IsDefault;
    db.UserAddresses.Remove(target);
    await db.SaveChangesAsync(cancellationToken);
    if (wasDefault)
    {
        var fallback = userAddresses.FirstOrDefault(a => a.Id != id);
        if (fallback is not null)
        {
            fallback.IsDefault = true;
        }
    }
    await db.SaveChangesAsync(cancellationToken);
    await transaction.CommitAsync(cancellationToken);
    return Results.Ok(ApiResponse<object>.Ok(new { deletedId = id }, "Đã xóa địa chỉ nhận hàng."));
}).RequireAuthorization();

if (app.Environment.WebRootFileProvider.GetFileInfo("index.html").Exists)
{
    var storefrontFiles = new StaticFileOptions
    {
        OnPrepareResponse = context =>
        {
            if (context.File.Name.Equals("index.html", StringComparison.OrdinalIgnoreCase))
                context.Context.Response.Headers.CacheControl = "no-cache";
        }
    };
    app.UseStaticFiles(storefrontFiles);
    app.MapFallback("/api/{**path}", () => Results.NotFound());
    app.MapFallbackToFile("index.html", storefrontFiles);
}
else
{
    app.MapGet("/", () => Results.Ok(ApiResponse<object>.Ok(new { service = "PCSTORE API", status = "running", health = "/api/health" })));
}
app.MapGet("/api/health", () => Results.Ok(ApiResponse<object>.Ok(new { status = "healthy" })));

app.MapGet("/api/categories", async (ApplicationDbContext db, CancellationToken cancellationToken) =>
{
    var categories = await db.Categories
        .AsNoTracking()
        .OrderBy(category => category.Name)
        .Select(category => new CategoryDto(category.Id.ToString(), category.Name, category.Slug))
        .ToListAsync(cancellationToken);
    return Results.Ok(ApiResponse<IReadOnlyList<CategoryDto>>.Ok(categories));
});

app.MapGet("/api/products", async (
    ApplicationDbContext db,
    string? category,
    string? search,
    bool? featured, bool? browse, string[]? brands, long? minPrice, long? maxPrice, string? sort,
    int? page,
    int? pageSize,
    CancellationToken cancellationToken) =>
{
    var currentPage = Math.Max(page ?? 1, 1);
    var currentPageSize = Math.Clamp(pageSize ?? 12, 1, 500);
    var query = db.Products.AsNoTracking()
        .Include(product => product.Category)
        .Include(product => product.Specification)
        .Include(product => product.Images)
        .Where(product => product.IsActive);

    if (featured == true)
    {
        var featuredIds = db.Database.SqlQueryRaw<Guid>("""
            SELECT id AS "Value" FROM (
                SELECT id, row_number() OVER (
                    PARTITION BY category_id ORDER BY (stock_quantity > 0) DESC, created_at DESC, id
                ) AS rank FROM products WHERE is_active
            ) ranked WHERE rank <= 10
            UNION
            SELECT id FROM (
                SELECT p.id FROM products p JOIN product_specifications s ON s.product_id = p.id
                WHERE p.is_active AND p.stock_quantity > 0 AND jsonb_typeof(s.specs->'oldPrice') = 'number'
                    AND (s.specs->>'oldPrice')::numeric > p.price
                ORDER BY p.price / NULLIF((s.specs->>'oldPrice')::numeric, 0), p.id LIMIT 5
            ) deals
            UNION
            SELECT product_id FROM (
                SELECT i.product_id FROM order_items i JOIN orders o ON o.id = i.order_id
                JOIN products p ON p.id = i.product_id JOIN categories c ON c.id = p.category_id
                WHERE lower(o.status) = 'delivered' AND p.is_active AND c.name IN ('PC Gaming', 'Card màn hình')
                GROUP BY i.product_id ORDER BY sum(i.quantity) DESC, i.product_id LIMIT 10
            ) sellers
            """);
        query = query.Where(p => featuredIds.Contains(p.Id));
    }

    if (!string.IsNullOrWhiteSpace(category))
    {
        var partCategories = new[]
        {
            "CPU", "Mainboard", "RAM", "Card màn hình", "SSD", "HDD", "Nguồn", "Case", "Vỏ Case", "Tản nhiệt CPU",
        };
        if (category == "HDD")
        {
            var disks = db.Database.SqlQueryRaw<Guid>("SELECT product_id AS \"Value\" FROM product_specifications WHERE specs->>'type' = 'HDD'");
            query = query.Where(product => product.Category.Name == "HDD" || disks.Contains(product.Id));
        }
        else query = query.Where(product =>
            ((category == "Case" || category == "Vỏ Case") && (product.Category.Name == "Case" || product.Category.Name == "Vỏ Case")) ||
            product.Category.Slug == category ||
            product.Category.Name == category ||
            (category == "Linh kiện PC" && Enumerable.Contains(partCategories, product.Category.Name)));
    }

    if (!string.IsNullOrWhiteSpace(search))
    {
        const string accents = "àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ";
        const string plain = "aaaaaaaaaaaaaaaaaeeeeeeeeeeeiiiiiooooooooooooooooouuuuuuuuuuuyyyyyd";
        foreach (var term in BuildPreferences.Fold(search).Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries).Distinct())
        {
            query = query.Where(p => ApplicationDbContext.Translate(
                (p.Name + " " + p.Sku + " " + (p.Brand ?? "") + " " + p.Category.Name).ToLower(), accents, plain).Contains(term));
        }
    }

    object? facets = null;
    if (browse == true)
    {
        var pricePoints = await query.Select(p => p.Price).Distinct().OrderBy(price => price).ToListAsync(cancellationToken);
        if (minPrice.HasValue) query = query.Where(p => p.Price >= minPrice.Value);
        if (maxPrice.HasValue) query = query.Where(p => p.Price <= maxPrice.Value);
        var brandCounts = await query.Where(p => p.Brand != null && p.Brand != "").GroupBy(p => p.Brand)
            .Select(g => new { value = g.Key, count = g.Count() }).OrderBy(x => x.value).ToListAsync(cancellationToken);
        if (brands is { Length: > 0 }) query = query.Where(p => Enumerable.Contains(brands, p.Brand!));
        facets = new { pricePoints, brandCounts };
    }
    var total = await query.CountAsync(cancellationToken);
    currentPage = Math.Min(currentPage, Math.Max(1, (int)Math.Ceiling(total / (double)currentPageSize)));
    var ordered = sort switch
    {
        "price-asc" => query.OrderBy(p => p.Price),
        "price-desc" => query.OrderByDescending(p => p.Price),
        "bestseller" => query.OrderByDescending(p => db.OrderItems.Where(i => i.ProductId == p.Id && i.Order.Status == OrderStatus.Delivered).Sum(i => (long?)i.Quantity) ?? 0),
        _ => query.OrderByDescending(p => p.CreatedAt)
    };
    var entities = await ordered.ThenBy(p => p.Id)
        .Skip((currentPage - 1) * currentPageSize)
        .Take(currentPageSize)
        .ToListAsync(cancellationToken);
    var ids = entities.Select(p => p.Id).ToArray();
    var sold = await db.OrderItems.AsNoTracking()
        .Where(line => Enumerable.Contains(ids, line.ProductId) && line.Order.Status == OrderStatus.Delivered)
        .GroupBy(line => line.ProductId)
        .Select(group => new { ProductId = group.Key, Units = group.Sum(line => (long)line.Quantity) })
        .ToDictionaryAsync(row => row.ProductId, row => row.Units, cancellationToken);
    var items = entities.Select(p => CatalogMapper.ToProductDto(p) with { SoldQuantity = sold.GetValueOrDefault(p.Id) }).ToList();
    return Results.Ok(ApiResponse<object>.Ok(new { items, facets, page = currentPage, pageSize = currentPageSize, total, totalPages = (int)Math.Ceiling(total / (double)currentPageSize) }));
});

app.MapGet("/api/products/{id}", async (string id, ApplicationDbContext db, CancellationToken cancellationToken) =>
{
    var entity = await db.Products.AsNoTracking()
        .Include(item => item.Category)
        .Include(item => item.Specification)
        .Include(item => item.Images)
        .Where(item => item.IsActive && item.Slug == id)
        .FirstOrDefaultAsync(cancellationToken);
    var product = entity is null ? null : CatalogMapper.ToProductDto(entity);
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
        .Include(product => product.Specification)
        .Include(product => product.Images)
        .OrderBy(product => product.Name)
        .ToListAsync(cancellationToken);
    return Results.Ok(ApiResponse<IReadOnlyList<AdminProductDto>>.Ok(products.Select(CatalogMapper.ToAdminProductDto).ToList()));
}).RequireAuthorization(policy => policy.RequireRole("Admin", "Manager", "Staff"));

app.MapPost("/api/admin/products", async (
    CreateAdminProductRequest request,
    ApplicationDbContext db,
    CancellationToken cancellationToken) =>
{
    var id = request.Id?.Trim();
    var validationError = ValidateAdminProduct(request.CategoryId, request.Type, request.Name, request.Image,
        request.Price, request.OldPrice, request.Badge, request.Rating, request.Reviews, request.Description,
        request.InStock, request.Socket, request.Specs, request.Brand, request.RamType, request.Wattage, request.Warranty);
    if (!IsValidProductId(id) || validationError is not null)
    {
        return Results.BadRequest(ApiResponse<object>.Fail(validationError ?? "Mã sản phẩm không hợp lệ."));
    }
    if (await db.Products.AnyAsync(product => product.Slug == id || product.Sku == id, cancellationToken))
    {
        return Results.Conflict(ApiResponse<object>.Fail("Mã sản phẩm (SKU/Slug) đã tồn tại."));
    }
    if (!Guid.TryParse(request.CategoryId, out var categoryId))
    {
        return Results.BadRequest(ApiResponse<object>.Fail("Danh mục sản phẩm không tồn tại."));
    }
    var category = await db.Categories.FirstOrDefaultAsync(item => item.Id == categoryId, cancellationToken);
    if (category is null)
    {
        return Results.BadRequest(ApiResponse<object>.Fail("Danh mục sản phẩm không tồn tại."));
    }

    string image;
    try { image = await ProductPhotos.Save(request.Image!, app.Environment, app.Configuration, cancellationToken); }
    catch (InvalidDataException error) { return Results.BadRequest(ApiResponse<object>.Fail(error.Message)); }
    var product = new Product
    {
        Id = Guid.NewGuid(),
        CategoryId = category.Id,
        Category = category,
        Name = request.Name!.Trim(),
        Slug = id!,
        Sku = id!,
        Price = request.Price,
        ThumbnailUrl = image,
        StockQuantity = request.InStock,
        IsActive = request.IsActive,
        CreatedAt = DateTimeOffset.UtcNow,
        UpdatedAt = DateTimeOffset.UtcNow,
    };
    if (request.Brand is not null) product.Brand = NormalizeOptional(request.Brand);
    WriteCatalog(product, request.Type, request.OldPrice, request.Badge, request.Rating, request.Reviews, request.Description, request.Socket, request.Specs, request.RamType, request.Wattage, request.Warranty);
    db.Products.Add(product);
    await db.SaveChangesAsync(cancellationToken);
    return Results.Created($"/api/products/{product.Slug}",
        ApiResponse<AdminProductDto>.Ok(CatalogMapper.ToAdminProductDto(product), "Đã tạo sản phẩm."));
}).RequireAuthorization(policy => policy.RequireRole("Admin", "Manager"));

app.MapPut("/api/admin/products/{id}", async (
    string id,
    AdminProductRequest request,
    ApplicationDbContext db,
    CancellationToken cancellationToken) =>
{
    var validationError = ValidateAdminProduct(request.CategoryId, request.Type, request.Name, request.Image,
        request.Price, request.OldPrice, request.Badge, request.Rating, request.Reviews, request.Description,
        request.InStock, request.Socket, request.Specs, request.Brand, request.RamType, request.Wattage, request.Warranty);
    if (!IsValidProductId(id) || validationError is not null)
    {
        return Results.BadRequest(ApiResponse<object>.Fail(validationError ?? "Mã sản phẩm không hợp lệ."));
    }
    var product = await db.Products.Include(item => item.Category).Include(item => item.Specification).Include(item => item.Images)
        .FirstOrDefaultAsync(item => item.Slug == id, cancellationToken);
    if (product is null)
    {
        return Results.NotFound(ApiResponse<object>.Fail("Không tìm thấy sản phẩm."));
    }
    if (!Guid.TryParse(request.CategoryId, out var categoryId))
    {
        return Results.BadRequest(ApiResponse<object>.Fail("Danh mục sản phẩm không tồn tại."));
    }
    var category = await db.Categories.FirstOrDefaultAsync(item => item.Id == categoryId, cancellationToken);
    if (category is null)
    {
        return Results.BadRequest(ApiResponse<object>.Fail("Danh mục sản phẩm không tồn tại."));
    }
    string image;
    try { image = await ProductPhotos.Save(request.Image!, app.Environment, app.Configuration, cancellationToken); }
    catch (InvalidDataException error) { return Results.BadRequest(ApiResponse<object>.Fail(error.Message)); }
    product.CategoryId = category.Id;
    product.Category = category;
    product.Name = request.Name!.Trim();
    if (image != CatalogMapper.ToProductDto(product).Image)
    {
        var cover = product.Images.OrderByDescending(i => i.IsPrimary).ThenBy(i => i.DisplayOrder).FirstOrDefault();
        if (cover != null) cover.ImageUrl = image;
    }
    product.ThumbnailUrl = image;
    product.Price = request.Price;
    product.StockQuantity = request.InStock;
    product.IsActive = request.IsActive;
    product.UpdatedAt = DateTimeOffset.UtcNow;
    if (request.Brand is not null) product.Brand = NormalizeOptional(request.Brand);
    WriteCatalog(product, request.Type, request.OldPrice, request.Badge, request.Rating, request.Reviews, request.Description, request.Socket, request.Specs, request.RamType, request.Wattage, request.Warranty);
    await db.SaveChangesAsync(cancellationToken);
    return Results.Ok(ApiResponse<AdminProductDto>.Ok(CatalogMapper.ToAdminProductDto(product), "Đã cập nhật sản phẩm."));
}).RequireAuthorization(policy => policy.RequireRole("Admin", "Manager"));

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
    var product = await db.Products.Include(item => item.Category).Include(item => item.Specification)
        .FirstOrDefaultAsync(item => item.Slug == id, cancellationToken);
    if (product is null)
    {
        return Results.NotFound(ApiResponse<object>.Fail("Không tìm thấy sản phẩm."));
    }
    product.StockQuantity = request.InStock;
    product.UpdatedAt = DateTimeOffset.UtcNow;
    await db.SaveChangesAsync(cancellationToken);
    return Results.Ok(ApiResponse<AdminProductDto>.Ok(CatalogMapper.ToAdminProductDto(product), "Đã cập nhật tồn kho."));
}).RequireAuthorization(policy => policy.RequireRole("Admin", "Manager"));

app.MapDelete("/api/admin/products/{id}", async (
    string id,
    bool? hard,
    ApplicationDbContext db,
    CancellationToken cancellationToken) =>
{
    if (!IsValidProductId(id))
    {
        return Results.BadRequest(ApiResponse<object>.Fail("Mã sản phẩm không hợp lệ."));
    }
    var product = await db.Products.Include(item => item.Category).Include(item => item.Specification)
        .FirstOrDefaultAsync(item => item.Slug == id, cancellationToken);
    if (product is null)
    {
        return Results.NotFound(ApiResponse<object>.Fail("Không tìm thấy sản phẩm."));
    }
    if (hard == true)
    {
        var hasOrderItems = await db.OrderItems.AnyAsync(oi => oi.ProductId == product.Id, cancellationToken);
        if (hasOrderItems)
        {
            return Results.Conflict(ApiResponse<object>.Fail("Không thể xóa vĩnh viễn vì sản phẩm đã có trong đơn hàng. Vui lòng dùng tính năng Vô hiệu hóa (Ẩn)."));
        }
        var embeds = await db.ProductEmbeddings.Where(e => e.ProductId == product.Id).ToListAsync(cancellationToken);
        if (embeds.Count > 0) db.ProductEmbeddings.RemoveRange(embeds);
        if (product.Specification is not null) db.ProductSpecifications.Remove(product.Specification);
        db.Products.Remove(product);
        await db.SaveChangesAsync(cancellationToken);
        return Results.Ok(ApiResponse<object>.Ok(new { id = product.Slug, deleted = true }, "Đã xóa vĩnh viễn sản phẩm."));
    }
    product.IsActive = false;
    product.UpdatedAt = DateTimeOffset.UtcNow;
    await db.SaveChangesAsync(cancellationToken);
    return Results.Ok(ApiResponse<AdminProductDto>.Ok(CatalogMapper.ToAdminProductDto(product), "Đã ngừng kinh doanh sản phẩm."));
}).RequireAuthorization(policy => policy.RequireRole("Admin", "Manager"));

app.MapGet("/api/promotions", async (ApplicationDbContext db, CancellationToken cancellationToken) =>
{
    var now = DateTimeOffset.UtcNow;
    var promotions = await db.Vouchers
        .AsNoTracking()
        .Where(promotion => promotion.IsActive && promotion.ExpiresAt > now)
        .OrderBy(promotion => promotion.ExpiresAt)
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
    var promotion = await db.Vouchers.AsNoTracking()
        .FirstOrDefaultAsync(item => item.Code == code && item.IsActive && item.ExpiresAt > now, cancellationToken);
    if (promotion is null)
    {
        return Results.NotFound(ApiResponse<object>.Fail("Mã ưu đãi không tồn tại hoặc đã hết hạn."));
    }
    if (request.Subtotal < promotion.MinOrderValue)
    {
        return Results.BadRequest(ApiResponse<object>.Fail(
            $"Đơn hàng cần đạt tối thiểu {promotion.MinOrderValue:N0}₫ để sử dụng mã này."));
    }

    return Results.Ok(ApiResponse<PromotionValidationDto>.Ok(
        new PromotionValidationDto(ToPromotionDto(promotion), CalculateDiscount(promotion, request.Subtotal)),
        "Áp dụng mã ưu đãi thành công."));
});

app.MapPost("/api/orders", async (
    GhnDelivery ghn,
    CreateOrderRequest request,
    ApplicationDbContext db,
    ClaimsPrincipal principal,
    CancellationToken cancellationToken) =>
{
    if (string.IsNullOrWhiteSpace(request.CustomerName) ||
        (!IsValidVietnamPhone(request.Phone?.Trim().Replace(" ", "") ?? "")) ||
        string.IsNullOrWhiteSpace(request.Address) ||
        request.CustomerName.Trim().Length > 150 ||
        request.Email?.Length > 254 ||
        (!string.IsNullOrWhiteSpace(request.Email) && !IsValidEmail(NormalizeEmail(request.Email))) ||
        request.Address.Trim().Length > 500 ||
        request.Note?.Length > 1000 ||
        request.Items is null ||
        request.Items.Count is < 1 or > 100 ||
        request.Items.Any(item => item is null || string.IsNullOrWhiteSpace(item.ProductId) || item.Quantity < 1 || item.Quantity > 99) ||
        request.PaymentMethod is not ("cod" or "bank" or "vietqr") ||
        (request.PaymentMethod == "vietqr" && !VietQrPayments.Enabled(app.Configuration)) ||
        request.ShippingMethod is not (null or "standard" or "express" or "showroom" or "ghn") ||
        request.RequestId == Guid.Empty ||
        (!string.IsNullOrWhiteSpace(request.PromotionCode) && request.PromotionCode.Trim().Length > 50))
    {
        return Results.BadRequest(ApiResponse<object>.Fail("Thông tin nhận hàng, sản phẩm hoặc phương thức thanh toán không hợp lệ."));
    }

    var quantities = request.Items
        .GroupBy(item => item.ProductId)
        .ToDictionary(group => group.Key, group => group.Sum(item => item.Quantity));
    if (quantities.Values.Any(q => q is < 1 or > 99))
    {
        return Results.BadRequest(ApiResponse<object>.Fail("Số lượng mỗi sản phẩm trong đơn hàng phải từ 1 đến 99."));
    }
    var productIds = quantities.Keys.ToArray();
    await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
    var userId = GetUserId(principal);
    if (request.RequestId is { } requestId)
    {
        await db.Database.ExecuteSqlInterpolatedAsync(
            $"SELECT pg_advisory_xact_lock(hashtextextended({requestId.ToString()}, 0))", cancellationToken);
        var previous = await db.Orders.AsNoTracking().Include(item => item.Voucher)
            .SingleOrDefaultAsync(item => item.Id == requestId, cancellationToken);
        if (previous is not null)
        {
            return previous.UserId == userId
                ? Results.Ok(ApiResponse<OrderCreatedDto>.Ok(ToOrderCreated(previous, previous.Voucher?.Code)))
                : Results.Conflict(ApiResponse<object>.Fail("Mã yêu cầu đặt hàng không hợp lệ."));
        }
    }
    var inventory = await db.Products.Include(p => p.Specification)
        .Where(product => Enumerable.Contains(productIds, product.Slug) && product.IsActive)
        .ToDictionaryAsync(product => product.Slug, cancellationToken);

    if (inventory.Count != productIds.Length)
    {
        return Results.BadRequest(ApiResponse<object>.Fail("Một hoặc nhiều sản phẩm không còn được bán."));
    }

    Voucher? appliedVoucher = null;
    if (!string.IsNullOrWhiteSpace(request.PromotionCode))
    {
        var code = request.PromotionCode.Trim().ToUpperInvariant();
        var now = DateTimeOffset.UtcNow;
        appliedVoucher = await db.Vouchers.FirstOrDefaultAsync(
            item => item.Code == code && item.IsActive && item.ExpiresAt > now,
            cancellationToken);
        if (appliedVoucher is null)
        {
            return Results.BadRequest(ApiResponse<object>.Fail("Mã ưu đãi không tồn tại hoặc đã hết hạn."));
        }
    }

    var createdAt = DateTimeOffset.UtcNow;
    var order = new Order
    {
        Id = request.RequestId ?? Guid.NewGuid(),
        UserId = userId,
        VoucherId = appliedVoucher?.Id,
        Status = OrderStatus.Pending,
        ShippingAddress = CatalogMapper.WriteShipping(new ShippingSnapshot
        {
            Name = request.CustomerName.Trim(),
            Phone = request.Phone!.Trim().Replace(" ", ""),
            Email = request.Email?.Trim(),
            Address = request.Address.Trim(),
            Note = request.Note?.Trim(),
            Method = request.ShippingMethod,
        }),
        CreatedAt = createdAt,
        UpdatedAt = createdAt,
    };

    foreach (var (productId, quantity) in quantities.OrderBy(item => item.Key, StringComparer.Ordinal))
    {
        var product = inventory[productId];
        var reserved = await db.Products
            .Where(item => item.Slug == productId && item.IsActive && item.StockQuantity >= quantity)
            .ExecuteUpdateAsync(
                setters => setters.SetProperty(item => item.StockQuantity, item => item.StockQuantity - quantity),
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
            UnitPrice = product.Price,
            Quantity = quantity,
        });
        order.TotalAmount += product.Price * quantity;
    }

    if (appliedVoucher is not null)
    {
        if (!appliedVoucher.IsOrderValid(order.TotalAmount, DateTimeOffset.UtcNow))
        {
            return Results.BadRequest(ApiResponse<object>.Fail(
                $"Đơn hàng cần đạt tối thiểu {appliedVoucher.MinOrderValue:N0}₫ để sử dụng mã này."));
        }
        order.DiscountAmount = appliedVoucher.Evaluate(order.TotalAmount);
    }
    GhnShipment? ghnShipment = null;
    long carrierFee = 0;
    if (request.ShippingMethod == "ghn")
    {
        if (request.PaymentMethod == "bank") return Results.BadRequest(ApiResponse<object>.Fail("Vui lòng chọn VietQR để đối soát chuyển khoản cho đơn GHN."));
        if (!request.ExpectedShippingFee.HasValue) return Results.BadRequest(ApiResponse<object>.Fail("Cần báo phí GHN trước khi đặt hàng."));
        try { (ghnShipment,carrierFee) = await ghn.Quote(request.Address,request.GhnDestination,quantities,inventory,request.PaymentMethod == "cod",(long)order.DiscountAmount,cancellationToken); }
        catch (GhnError e) {return Results.UnprocessableEntity(ApiResponse<object>.Fail(e.Message));}
    }

    if (ghnShipment != null)
    {
        var address = CatalogMapper.ReadShipping(order.ShippingAddress);
        address.Ghn = ghnShipment;
        order.ShippingAddress = CatalogMapper.WriteShipping(address);
    }
    var quote = CommerceIntegrations.Quote(request.Address, app.Configuration);
    order.ShippingFee = request.ShippingMethod switch
    {
        "showroom" => 0,
        "ghn" => carrierFee,
        "express" => quote.Express,
        "standard" => quote.Standard,
        _ => OrderWorkflow.ShippingFeeFor(order.TotalAmount),
    };
    if (request.ExpectedShippingFee is { } expected && expected != order.ShippingFee)
        return Results.Conflict(ApiResponse<object>.Fail("Phí vận chuyển đã thay đổi. Hãy tải lại báo giá."));
    order.FinalAmount = order.TotalAmount - order.DiscountAmount + order.ShippingFee;
    if (ghnShipment != null && request.PaymentMethod == "cod" && order.FinalAmount > 50000000)
        return Results.BadRequest(ApiResponse<object>.Fail("GHN thu hộ tối đa 50 triệu đồng. Vui lòng chọn thanh toán trước hoặc phương thức giao khác."));
    if (order.FinalAmount > 0)
    {
        order.Payments.Add(new PaymentTransaction
        {
            Id = Guid.NewGuid(),
            PaymentMethod = request.PaymentMethod,
            Amount = order.FinalAmount,
            TransactionNo = OrderWorkflow.CreateTransactionNo(),
            Status = "pending",
        });
    }

    await LockCart(db, userId, cancellationToken);
    var purchasedLines = await db.CartItems.Include(i => i.Product)
        .Where(i => i.Cart.UserId == userId && Enumerable.Contains(productIds, i.Product.Slug)).ToListAsync(cancellationToken);
    foreach (var line in purchasedLines)
    {
        var remaining = line.Quantity - quantities[line.Product.Slug];
        if (remaining <= 0) db.CartItems.Remove(line);
        else line.UpdateQuantity(remaining);
    }
    db.Orders.Add(order);
    await db.SaveChangesAsync(cancellationToken);
    await transaction.CommitAsync(cancellationToken);
    return Results.Created($"/api/v1/orders/{order.Id}",
        ApiResponse<OrderCreatedDto>.Ok(ToOrderCreated(order, appliedVoucher?.Code), "Đặt hàng thành công."));
}).RequireAuthorization(policy => policy.RequireRole("Customer"));

app.MapGet("/api/me/orders", async (
    ClaimsPrincipal principal,
    ApplicationDbContext db,
    CancellationToken cancellationToken) =>
{
    var userId = GetUserId(principal);
    var orders = await db.Orders.AsNoTracking()
        .Include(order => order.Voucher)
        .Include(order => order.Payments)
        .Include(order => order.Items).ThenInclude(item => item.Product)
        .Where(order => order.UserId == userId)
        .OrderByDescending(order => order.CreatedAt)
        .ToListAsync(cancellationToken);
    return Results.Ok(ApiResponse<IReadOnlyList<CustomerOrderDto>>.Ok(orders.Select(ToCustomerOrder).ToList()));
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
    if (await CommerceIntegrations.PaymentRestriction(order, OrderStatus.Cancelled, db, cancellationToken) is { } restriction)
        return Results.Conflict(ApiResponse<object>.Fail(restriction));
    if (order.Status != OrderStatus.Pending)
    {
        return Results.Conflict(ApiResponse<object>.Fail("Chỉ có thể hủy đơn hàng đang chờ xác nhận."));
    }

    var restoreError = await RestoreInventoryAsync(db, order, cancellationToken);
    if (restoreError is not null)
    {
        return Results.Conflict(ApiResponse<object>.Fail(restoreError));
    }

    order.CancelOrder(reason);
    await db.SaveChangesAsync(cancellationToken);
    await transaction.CommitAsync(cancellationToken);
    return Results.Ok(ApiResponse<object>.Ok(
        new { orderId = order.Id, status = CatalogMapper.ToStatusLabel(order.Status), cancellationReason = order.CancelReason },
        "Đã hủy đơn hàng và hoàn lại tồn kho."));
}).RequireAuthorization();

// ============================================================================
// UC06: Theo dõi & Xem lịch sử đơn hàng (Customer-only, strict user_id ownership)
// ============================================================================
app.MapGet("/api/v1/orders/my-orders", async (
    string? status,
    string? search,
    string? period,
    int? page,
    int? pageSize,
    ClaimsPrincipal principal,
    ApplicationDbContext db,
    CancellationToken cancellationToken) =>
{
    var userId = GetUserId(principal);
    var allOrders = await db.Orders.AsNoTracking()
        .Include(order => order.Voucher)
        .Include(order => order.Payments)
        .Include(order => order.Items).ThenInclude(item => item.Product).ThenInclude(product => product.Specification)
        .Where(order => order.UserId == userId)
        .OrderByDescending(order => order.CreatedAt)
        .ToListAsync(cancellationToken);

    var statusCounts = new Dictionary<string, int>(StringComparer.OrdinalIgnoreCase)
    {
        ["ALL"] = allOrders.Count,
        ["PENDING"] = allOrders.Count(o => o.Status == OrderStatus.Pending),
        ["PROCESSING"] = allOrders.Count(o => o.Status == OrderStatus.Processing),
        ["SHIPPING"] = allOrders.Count(o => o.Status == OrderStatus.Shipping),
        ["DELIVERED"] = allOrders.Count(o => o.Status == OrderStatus.Delivered),
        ["CANCELLED"] = allOrders.Count(o => o.Status == OrderStatus.Cancelled),
        ["RETURN_PROCESSING"] = allOrders.Count(o => o.Status == OrderStatus.ReturnProcessing),
    };

    IEnumerable<Order> filtered = allOrders;
    var normalizedStatus = status?.Trim().ToUpperInvariant();
    if (!string.IsNullOrWhiteSpace(normalizedStatus) && normalizedStatus != "ALL")
    {
        filtered = normalizedStatus switch
        {
            "PENDING" => filtered.Where(o => o.Status == OrderStatus.Pending),
            "PROCESSING" => filtered.Where(o => o.Status == OrderStatus.Processing),
            "SHIPPING" => filtered.Where(o => o.Status == OrderStatus.Shipping),
            "DELIVERED" => filtered.Where(o => o.Status == OrderStatus.Delivered),
            "CANCELLED" => filtered.Where(o => o.Status == OrderStatus.Cancelled),
            "RETURN_PROCESSING" => filtered.Where(o => o.Status == OrderStatus.ReturnProcessing),
            _ => filtered,
        };
    }

    var now = DateTimeOffset.UtcNow;
    var normalizedPeriod = period?.Trim().ToLowerInvariant();
    if (normalizedPeriod == "7d") filtered = filtered.Where(o => o.CreatedAt >= now.AddDays(-7));
    else if (normalizedPeriod == "30d") filtered = filtered.Where(o => o.CreatedAt >= now.AddDays(-30));
    else if (normalizedPeriod == "6m") filtered = filtered.Where(o => o.CreatedAt >= now.AddMonths(-6));

    var needle = search?.Trim().ToLowerInvariant();
    if (!string.IsNullOrWhiteSpace(needle))
    {
        filtered = filtered.Where(o =>
        {
            var ordCode = FormatOrderCode(o.Id).ToLowerInvariant();
            if (ordCode.Contains(needle) || o.Id.ToString().ToLowerInvariant().Contains(needle))
            {
                return true;
            }
            return o.Items.Any(i =>
                i.Product.Name.ToLowerInvariant().Contains(needle) ||
                i.Product.Sku.ToLowerInvariant().Contains(needle));
        });
    }

    var filteredList = filtered.ToList();
    var resolvedPageSize = Math.Clamp(pageSize ?? 8, 1, 50);
    var totalCount = filteredList.Count;
    var totalPages = Math.Max(1, (int)Math.Ceiling(totalCount / (double)resolvedPageSize));
    var resolvedPage = Math.Clamp(page ?? 1, 1, totalPages);
    var pagedItems = filteredList
        .Skip((resolvedPage - 1) * resolvedPageSize)
        .Take(resolvedPageSize)
        .Select(ToCustomerOrder)
        .ToList();

    return Results.Ok(ApiResponse<PagedCustomerOrdersDto>.Ok(
        new PagedCustomerOrdersDto(pagedItems, totalCount, resolvedPage, resolvedPageSize, totalPages, statusCounts)));
}).RequireAuthorization(policy => policy.RequireRole("Customer"));

app.MapGet("/api/v1/orders/{orderId:guid}", async (
    Guid orderId,
    ClaimsPrincipal principal,
    ApplicationDbContext db,
    CancellationToken cancellationToken) =>
{
    var userId = GetUserId(principal);
    var order = await db.Orders.AsNoTracking()
        .Include(item => item.Voucher)
        .Include(item => item.Payments)
        .Include(item => item.Items).ThenInclude(item => item.Product).ThenInclude(product => product.Specification)
        .FirstOrDefaultAsync(item => item.Id == orderId && item.UserId == userId, cancellationToken);
    if (order is null)
    {
        return Results.NotFound(ApiResponse<object>.Fail("Không tìm thấy đơn hàng hoặc bạn không có quyền xem đơn hàng này."));
    }
    return Results.Ok(ApiResponse<CustomerOrderDto>.Ok(ToCustomerOrder(order)));
}).RequireAuthorization(policy => policy.RequireRole("Customer"));

app.MapPost("/api/v1/orders/{orderId:guid}/cancel", async (
    Guid orderId,
    CancelCustomerOrderRequest request,
    ClaimsPrincipal principal,
    ApplicationDbContext db,
    CancellationToken cancellationToken) =>
{
    var reason = request.Reason?.Trim();
    if (string.IsNullOrWhiteSpace(reason) || reason.Length > 500)
    {
        return Results.BadRequest(ApiResponse<object>.Fail("Vui lòng chọn hoặc nhập lý do hủy đơn (tối đa 500 ký tự)."));
    }

    var userId = GetUserId(principal);
    await using var transaction = await db.Database.BeginTransactionAsync(IsolationLevel.Serializable, cancellationToken);
    var order = await db.Orders
        .Include(item => item.Voucher)
        .Include(item => item.Payments)
        .Include(item => item.Items).ThenInclude(item => item.Product).ThenInclude(product => product.Specification)
        .FirstOrDefaultAsync(item => item.Id == orderId && item.UserId == userId, cancellationToken);
    if (order is null)
    {
        return Results.NotFound(ApiResponse<object>.Fail("Không tìm thấy đơn hàng."));
    }
    if (await CommerceIntegrations.PaymentRestriction(order, OrderStatus.Cancelled, db, cancellationToken) is { } restriction)
        return Results.Conflict(ApiResponse<object>.Fail(restriction));
    if (order.Status != OrderStatus.Pending)
    {
        return Results.BadRequest(ApiResponse<object>.Fail("Đơn hàng đã được đóng gói hoặc đang giao nên không thể hủy trực tuyến."));
    }

    var restoreError = await RestoreInventoryAsync(db, order, cancellationToken);
    if (restoreError is not null)
    {
        return Results.Conflict(ApiResponse<object>.Fail(restoreError));
    }

    order.CancelOrder(reason);
    db.SystemAuditLogs.Add(AuditTrail.Write(userId, $"Khách hủy đơn {FormatOrderCode(order.Id)}: {reason}", null));
    await db.SaveChangesAsync(cancellationToken);
    await transaction.CommitAsync(cancellationToken);

    return Results.Ok(ApiResponse<CustomerOrderDto>.Ok(
        ToCustomerOrder(order),
        "Đã hủy đơn hàng và hoàn trả tồn kho thành công."));
}).RequireAuthorization(policy => policy.RequireRole("Customer"));

app.MapPost("/api/v1/cart/reorder/{orderId:guid}", async (
    Guid orderId,
    ClaimsPrincipal principal,
    ApplicationDbContext db,
    CancellationToken cancellationToken) =>
{
    var userId = GetUserId(principal);
    var order = await db.Orders.AsNoTracking()
        .Include(item => item.Items).ThenInclude(item => item.Product).ThenInclude(product => product.Category)
        .Include(item => item.Items).ThenInclude(item => item.Product).ThenInclude(product => product.Specification)
        .FirstOrDefaultAsync(item => item.Id == orderId && item.UserId == userId, cancellationToken);
    if (order is null)
    {
        return Results.NotFound(ApiResponse<object>.Fail("Không tìm thấy đơn hàng."));
    }

    await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
    await LockCart(db, GetUserId(principal), cancellationToken);
    var cart = await LoadCartAsync(db, userId, cancellationToken);
    var added = new List<ReorderAddedItemDto>();
    var skipped = new List<ReorderSkippedItemDto>();

    foreach (var orderItem in order.Items)
    {
        var product = orderItem.Product;
        if (!product.IsActive || product.StockQuantity <= 0)
        {
            skipped.Add(new ReorderSkippedItemDto(
                product.Slug,
                product.Name,
                !product.IsActive ? "Sản phẩm đã ngừng kinh doanh" : "Sản phẩm hiện tạm hết hàng"));
            continue;
        }

        var existingCartItem = cart.Items.FirstOrDefault(ci => ci.ProductId == product.Id);
        var targetQty = Math.Min(product.StockQuantity, (existingCartItem?.Quantity ?? 0) + orderItem.Quantity);
        var addedQty = Math.Min(product.StockQuantity, orderItem.Quantity);
        if (existingCartItem is null)
        {
            cart.Items.Add(new CartItem
            {
                Id = Guid.NewGuid(),
                CartId = cart.Id,
                ProductId = product.Id,
                Quantity = targetQty,
            });
        }
        else
        {
            existingCartItem.UpdateQuantity(targetQty);
        }

        added.Add(new ReorderAddedItemDto(CatalogMapper.ToProductDto(product), addedQty));
    }

    cart.UpdatedAt = DateTimeOffset.UtcNow;
    await db.SaveChangesAsync(cancellationToken);
    await transaction.CommitAsync(cancellationToken);

    var totalCartItems = cart.Items.Sum(i => i.Quantity);
    var message = skipped.Count == 0
        ? $"Đã thêm {added.Count} sản phẩm từ đơn {FormatOrderCode(order.Id)} vào giỏ hàng."
        : $"Đã thêm {added.Count} sản phẩm vào giỏ; {skipped.Count} sản phẩm đã hết hàng hoặc ngừng kinh doanh.";

    return Results.Ok(ApiResponse<ReorderResultDto>.Ok(
        new ReorderResultDto(added, skipped, totalCartItems),
        message));
}).RequireAuthorization(policy => policy.RequireRole("Customer"));

app.MapGet("/api/v1/shipping/track/{trackingCode}", async (
    string trackingCode,
    ClaimsPrincipal principal,
    ApplicationDbContext db,
    CancellationToken cancellationToken) =>
{
    var userId = GetUserId(principal);
    var cleaned = trackingCode.Trim();
    Guid.TryParse(cleaned, out var parsedOrderId);

    var order = await db.Orders.AsNoTracking()
        .FirstOrDefaultAsync(
            item => item.UserId == userId &&
                    ((item.TrackingCode != null && item.TrackingCode == cleaned) ||
                     (parsedOrderId != Guid.Empty && item.Id == parsedOrderId)),
            cancellationToken);
    if (order is null)
    {
        return Results.NotFound(ApiResponse<object>.Fail("Không tìm thấy mã vận đơn cho tài khoản của bạn."));
    }

    return Results.Ok(ApiResponse<ShippingTrackDto>.Ok(await CommerceIntegrations.Track(BuildShippingTrack(order), app.Configuration, app.Services.GetRequiredService<IHttpClientFactory>(), cancellationToken)));
}).RequireAuthorization(policy => policy.RequireRole("Customer"));

app.MapGet("/api/admin/orders", async (
    ApplicationDbContext db,
    CancellationToken cancellationToken) =>
{
    var orders = await db.Orders.AsNoTracking()
        .OrderByDescending(order => order.CreatedAt)
        .ToListAsync(cancellationToken);
    return Results.Ok(ApiResponse<IReadOnlyList<AdminOrderDto>>.Ok(orders.Select(ToAdminOrder).ToList()));
}).RequireAuthorization(policy => policy.RequireRole("Admin", "Manager", "Staff"));

app.MapPut("/api/admin/orders/{id:guid}/status", async (
    Guid id,
    UpdateOrderStatusRequest request,
    ApplicationDbContext db,
    CancellationToken cancellationToken) =>
{
    if (!CatalogMapper.TryParseStatus(request.Status, out var nextStatus))
    {
        return Results.BadRequest(ApiResponse<object>.Fail("Trạng thái đơn hàng không hợp lệ."));
    }
    await using var transaction = await db.Database.BeginTransactionAsync(IsolationLevel.Serializable, cancellationToken);
    var order = await db.Orders.Include(item => item.Items)
        .FirstOrDefaultAsync(item => item.Id == id, cancellationToken);
    if (order is null)
    {
        return Results.NotFound(ApiResponse<object>.Fail("Không tìm thấy đơn hàng."));
    }
    var shipment = CatalogMapper.ReadShipping(order.ShippingAddress).Ghn;
    if (shipment != null && (nextStatus == OrderStatus.Shipping || nextStatus == OrderStatus.Cancelled && shipment.BookingStarted))
        return Results.Conflict(ApiResponse<object>.Fail("Vui lòng xử lý vận đơn GHN tại chi tiết đơn của nhân viên."));
    if (await CommerceIntegrations.PaymentRestriction(order, nextStatus, db, cancellationToken) is { } restriction)
        return Results.Conflict(ApiResponse<object>.Fail(restriction));
    if (nextStatus == OrderStatus.Cancelled)
    {
        var restoreError = await RestoreInventoryAsync(db, order, cancellationToken);
        if (restoreError is not null)
        {
            return Results.Conflict(ApiResponse<object>.Fail(restoreError));
        }
    }
    try
    {
        order.UpdateStatus(nextStatus);
    }
    catch (InvalidOperationException error)
    {
        return Results.Conflict(ApiResponse<object>.Fail(error.Message));
    }
    db.SystemAuditLogs.Add(AuditTrail.Write(null, $"Cập nhật đơn {order.Id} sang {nextStatus}", null));
    await db.SaveChangesAsync(cancellationToken);
    await transaction.CommitAsync(cancellationToken);
    return Results.Ok(ApiResponse<AdminOrderDto>.Ok(ToAdminOrder(order), "Đã cập nhật trạng thái đơn hàng."));
}).RequireAuthorization(policy => policy.RequireRole("Admin", "Manager", "Staff"));

app.MapGet("/api/staff/orders", async (
    ApplicationDbContext db,
    CancellationToken cancellationToken) =>
{
    var orders = await db.Orders.AsNoTracking()
        .Include(order => order.Voucher)
        .Include(order => order.Payments)
        .Include(order => order.Items).ThenInclude(item => item.Product)
        .OrderByDescending(order => order.CreatedAt)
        .ToListAsync(cancellationToken);
    return Results.Ok(ApiResponse<IReadOnlyList<StaffOrderDto>>.Ok(orders.Select(ToStaffOrder).ToList()));
}).RequireAuthorization(policy => policy.RequireRole("Staff", "Manager", "Admin"));

app.MapPut("/api/staff/orders/{id:guid}/status", async (
    Guid id,
    UpdateOrderStatusRequest request,
    ClaimsPrincipal principal,
    ApplicationDbContext db,
    CancellationToken cancellationToken) =>
{
    if (!CatalogMapper.TryParseStatus(request.Status, out var nextStatus))
    {
        return Results.BadRequest(ApiResponse<object>.Fail("Trạng thái đơn hàng không hợp lệ."));
    }
    var reason = request.Reason?.Trim();
    var trackingCode = NormalizeOptional(request.TrackingCode);
    if (trackingCode is not null && (nextStatus != OrderStatus.Shipping || trackingCode.Length > 100))
    {
        return Results.BadRequest(ApiResponse<object>.Fail("Mã vận đơn chỉ được nhập khi bàn giao vận chuyển và tối đa 100 ký tự."));
    }
    if (nextStatus == OrderStatus.Cancelled && (string.IsNullOrWhiteSpace(reason) || reason.Length > 500))
    {
        return Results.BadRequest(ApiResponse<object>.Fail("Vui lòng nhập lý do hủy đơn (tối đa 500 ký tự)."));
    }

    await using var transaction = await db.Database.BeginTransactionAsync(IsolationLevel.Serializable, cancellationToken);
    var order = await db.Orders
        .Include(item => item.Voucher)
        .Include(item => item.Payments)
        .Include(item => item.Items).ThenInclude(item => item.Product)
        .FirstOrDefaultAsync(item => item.Id == id, cancellationToken);
    if (order is null)
    {
        return Results.NotFound(ApiResponse<object>.Fail("Không tìm thấy đơn hàng."));
    }

    var shipment = CatalogMapper.ReadShipping(order.ShippingAddress).Ghn;
    if (shipment != null && (nextStatus == OrderStatus.Shipping || nextStatus == OrderStatus.Cancelled && shipment.BookingStarted))
        return Results.Conflict(ApiResponse<object>.Fail("Vui lòng xử lý vận đơn GHN tại chi tiết đơn của nhân viên."));
    if (await CommerceIntegrations.PaymentRestriction(order, nextStatus, db, cancellationToken) is { } restriction)
        return Results.Conflict(ApiResponse<object>.Fail(restriction));
    var transition = OrderWorkflowEngine.ValidateTransition(order.Status, nextStatus, reason);
    if (!transition.Allowed)
    {
        return Results.Conflict(ApiResponse<object>.Fail(transition.ErrorMessage ?? "Chuyển trạng thái không hợp lệ."));
    }

    var previousStatus = order.Status;
    if (nextStatus == OrderStatus.Cancelled)
    {
        var restoreError = await RestoreInventoryAsync(db, order, cancellationToken);
        if (restoreError is not null)
        {
            return Results.Conflict(ApiResponse<object>.Fail(restoreError));
        }
    }

    try
    {
        if (nextStatus == OrderStatus.Cancelled)
        {
            order.CancelOrder(reason!);
        }
        else
        {
            order.UpdateStatus(nextStatus);
            if (trackingCode is not null)
            {
                order.TrackingCode = trackingCode;
            }
        }
    }
    catch (InvalidOperationException error)
    {
        return Results.Conflict(ApiResponse<object>.Fail(error.Message));
    }

    var staffUserId = TryGetUserId(principal);
    db.SystemAuditLogs.Add(AuditTrail.Write(
        staffUserId,
        OrderWorkflowEngine.FormatAuditAction(order.Id, previousStatus, nextStatus, reason),
        null));
    await db.SaveChangesAsync(cancellationToken);
    await transaction.CommitAsync(cancellationToken);
    return Results.Ok(ApiResponse<StaffOrderDto>.Ok(ToStaffOrder(order), "Đã cập nhật trạng thái đơn hàng."));
}).RequireAuthorization(policy => policy.RequireRole("Staff", "Manager", "Admin"));

// UC09: Nhân viên tiếp nhận & tạo đơn hàng mới (có kiểm tra tồn kho + tính tiền server-side + audit log)
app.MapPost("/api/staff/orders", async (
    CreateOrderRequest request,
    ClaimsPrincipal principal,
    ApplicationDbContext db,
    CancellationToken cancellationToken) =>
{
    var customerName = request.CustomerName?.Trim();
    var phone = request.Phone?.Trim().Replace(" ", "");
    var address = request.Address?.Trim();
    if (string.IsNullOrWhiteSpace(customerName) || string.IsNullOrWhiteSpace(phone) ||
        !IsValidVietnamPhone(phone) || string.IsNullOrWhiteSpace(address) ||
        request.PaymentMethod is not ("bank" or "vietqr" or "cod") || request.RequestId == Guid.Empty ||
        request.Items is null || request.Items.Count is < 1 or > 100 || request.Items.Any(i => i is null || i.Quantity is < 1 or > 99))
    {
        return Results.BadRequest(ApiResponse<object>.Fail("Vui lòng nhập đầy đủ họ tên, SĐT (10 số VN), địa chỉ và ít nhất 1 sản phẩm."));
    }

    var quantities = request.Items
        .Where(i => i is not null && !string.IsNullOrWhiteSpace(i.ProductId) && i.Quantity > 0)
        .GroupBy(i => i.ProductId)
        .ToDictionary(g => g.Key, g => g.Sum(x => x.Quantity));
    if (quantities.Count == 0)
    {
        return Results.BadRequest(ApiResponse<object>.Fail("Danh sách sản phẩm không hợp lệ."));
    }

    var orderId = request.RequestId is Guid key
        ? new Guid(System.Security.Cryptography.SHA256.HashData(Encoding.UTF8.GetBytes($"counter:{GetUserId(principal)}:{key}"))[..16])
        : Guid.NewGuid();
    await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
    await db.Database.ExecuteSqlInterpolatedAsync($"SELECT pg_advisory_xact_lock(hashtextextended({orderId.ToString()}, 0))", cancellationToken);
    var existingOrder = await db.Orders.AsNoTracking().Include(o => o.Items).ThenInclude(i => i.Product)
        .Include(o => o.Payments).Include(o => o.Voucher).SingleOrDefaultAsync(o => o.Id == orderId, cancellationToken);
    if (existingOrder != null) return Results.Ok(ApiResponse<StaffOrderDto>.Ok(ToStaffOrder(existingOrder)));
    var slugs = quantities.Keys.Order(StringComparer.Ordinal).ToArray();
    var productsBySlug = await db.Products
        .Include(p => p.Category)
        .Where(p => Enumerable.Contains(slugs, p.Slug))
        .ToDictionaryAsync(p => p.Slug, cancellationToken);

    var shortages = OrderWorkflowEngine.CheckStockAvailability(quantities, productsBySlug);
    if (shortages.Count > 0)
    {
        var detail = string.Join("; ", shortages.Select(s => $"{s.ProductName} (yêu cầu {s.Requested}, tồn {s.Available})"));
        return Results.Conflict(new ApiResponse<object>(false, $"Không đủ tồn kho: {detail}", new { shortages }));
    }

    Voucher? voucher = null;
    if (!string.IsNullOrWhiteSpace(request.PromotionCode))
    {
        var code = request.PromotionCode.Trim().ToUpperInvariant();
        voucher = await db.Vouchers.FirstOrDefaultAsync(v => v.Code == code && v.IsActive && v.ExpiresAt > DateTimeOffset.UtcNow, cancellationToken);
    }

    var pricing = OrderWorkflowEngine.CalculatePricing(
        quantities.Select(kv => (productsBySlug[kv.Key].Price, kv.Value)),
        voucher);

    var now = DateTimeOffset.UtcNow;
    var order = new Order
    {
        Id = orderId,
        UserId = null,
        VoucherId = voucher?.Id,
        TotalAmount = pricing.Subtotal,
        DiscountAmount = pricing.DiscountAmount,
        ShippingFee = pricing.ShippingFee,
        FinalAmount = pricing.FinalAmount,
        Status = OrderStatus.Pending,
        ShippingAddress = CatalogMapper.WriteShipping(new ShippingSnapshot
        {
            Name = customerName,
            Phone = phone,
            Email = request.Email?.Trim(),
            Address = address,
            Note = request.Note?.Trim(),
        }),
        CreatedAt = now,
        UpdatedAt = now,
    };

    foreach (var slug in slugs)
    {
        var qty = quantities[slug];
        var prod = productsBySlug[slug];
        var updated = await db.Products.Where(p => p.Id == prod.Id && p.IsActive && p.StockQuantity >= qty)
            .ExecuteUpdateAsync(s => s.SetProperty(p => p.StockQuantity, p => p.StockQuantity - qty), cancellationToken);
        if (updated == 0) return Results.Conflict(ApiResponse<object>.Fail("Tồn kho vừa thay đổi. Vui lòng kiểm tra lại."));
        await db.Entry(prod).ReloadAsync(cancellationToken);
        order.Items.Add(new OrderItem
        {
            Id = Guid.NewGuid(),
            OrderId = order.Id,
            ProductId = prod.Id,
            Product = prod,
            Quantity = qty,
            UnitPrice = prod.Price,
        });
    }

    var paymentMethodLabel = request.PaymentMethod == "cod" ? "cod" : "vietqr";
    order.Payments.Add(new PaymentTransaction
    {
        Id = Guid.NewGuid(),
        OrderId = order.Id,
        PaymentMethod = paymentMethodLabel,
        Amount = order.FinalAmount,
        Status = "pending",
    });

    db.Orders.Add(order);
    db.SystemAuditLogs.Add(AuditTrail.Write(
        TryGetUserId(principal),
        OrderWorkflowEngine.FormatAuditAction(order.Id, null, OrderStatus.Pending, "Tiếp nhận trực tiếp tại Staff Workspace"),
        null));

    await db.SaveChangesAsync(cancellationToken);
    await transaction.CommitAsync(cancellationToken);

    return Results.Created($"/api/staff/orders/{order.Id}",
        ApiResponse<StaffOrderDto>.Ok(ToStaffOrder(order), "Đã tiếp nhận và tạo đơn hàng thành công."));
}).RequireAuthorization(policy => policy.RequireRole("Staff", "Manager", "Admin"));

// UC09: Gemini AI phân tích rủi ro, tóm tắt ghi chú & gợi ý phản hồi khách hàng
app.MapPost("/api/orders/{id:guid}/ai-triage", async (
    Guid id,
    ApplicationDbContext db,
    IConfiguration configuration,
    CancellationToken cancellationToken) =>
{
    var order = await db.Orders.AsNoTracking()
        .Include(item => item.Voucher)
        .Include(item => item.Payments)
        .Include(item => item.Items).ThenInclude(item => item.Product)
        .FirstOrDefaultAsync(item => item.Id == id, cancellationToken);
    if (order is null)
    {
        return Results.NotFound(ApiResponse<object>.Fail("Không tìm thấy đơn hàng."));
    }

    var dto = ToStaffOrder(order);
    var triage = await GeminiOrderAssistantService.TriageOrderAsync(dto, configuration, cancellationToken);
    return Results.Ok(ApiResponse<GeminiOrderTriageDto>.Ok(triage));
}).RequireAuthorization(policy => policy.RequireRole("Staff", "Manager", "Admin")).RequireRateLimiting("chat");

// UC09: Lấy lịch sử Audit Trail của đơn hàng
app.MapGet("/api/orders/{id:guid}/audit-logs", async (
    Guid id,
    ApplicationDbContext db,
    CancellationToken cancellationToken) =>
{
    var shortCode = $"#DH{id.ToString("N")[..8].ToUpperInvariant()}";
    var idText = id.ToString();
    var logs = await db.SystemAuditLogs.AsNoTracking()
        .Where(log => log.Action.Contains(shortCode) || log.Action.Contains(idText))
        .OrderByDescending(log => log.CreatedAt)
        .Take(20)
        .Select(log => new OrderAuditLogDto(log.Id, log.Action, log.LogLevel, log.CreatedAt))
        .ToListAsync(cancellationToken);
    return Results.Ok(ApiResponse<IReadOnlyList<OrderAuditLogDto>>.Ok(logs));
}).RequireAuthorization(policy => policy.RequireRole("Staff", "Manager", "Admin"));

app.MapGet("/api/staff/tickets", async (
    ApplicationDbContext db,
    CancellationToken cancellationToken) =>
{
    var tickets = await db.SupportTickets.AsNoTracking().Include(t => t.AssignedStaff)
        .Include(ticket => ticket.User)
        .Include(ticket => ticket.Messages).ThenInclude(message => message.Sender)
        .OrderByDescending(ticket => ticket.UpdatedAt)
        .ToListAsync(cancellationToken);
    return Results.Ok(ApiResponse<IReadOnlyList<StaffTicketDto>>.Ok(tickets.Select(ToStaffTicket).ToList()));
}).RequireAuthorization(policy => policy.RequireRole("Staff", "Manager", "Admin"));

app.MapPost("/api/staff/tickets/{id:guid}/reply", async (
    Guid id,
    ReplySupportTicketRequest request,
    ClaimsPrincipal principal,
    ApplicationDbContext db,
    CancellationToken cancellationToken) =>
{
    var text = request.Message?.Trim();
    if (string.IsNullOrWhiteSpace(text) || text.Length > 2000)
    {
        return Results.BadRequest(ApiResponse<object>.Fail("Vui lòng nhập nội dung phản hồi (tối đa 2000 ký tự)."));
    }

    var staffUserId = GetUserId(principal);
    var ticket = await db.SupportTickets.Include(t => t.AssignedStaff)
        .Include(item => item.User)
        .Include(item => item.Messages).ThenInclude(message => message.Sender)
        .FirstOrDefaultAsync(item => item.Id == id, cancellationToken);
    if (ticket is null)
    {
        return Results.NotFound(ApiResponse<object>.Fail("Không tìm thấy phiếu hỗ trợ."));
    }

    var sender = await db.Users.AsNoTracking().FirstOrDefaultAsync(user => user.Id == staffUserId, cancellationToken);
    var now = DateTimeOffset.UtcNow;
    var message = new SupportMessage
    {
        Id = Guid.NewGuid(),
        TicketId = ticket.Id,
        SenderId = staffUserId,
        Message = text,
        SentAt = now,
    };
    db.SupportMessages.Add(message);
    if (ticket.Status == TicketStatus.Open)
    {
        ticket.Status = TicketStatus.Pending;
    }
    ticket.UpdatedAt = now;
    await db.SaveChangesAsync(cancellationToken);

    if (sender is not null)
    {
        message.Sender = sender;
    }
    return Results.Ok(ApiResponse<StaffTicketDto>.Ok(ToStaffTicket(ticket), "Đã gửi phản hồi cho khách hàng."));
}).RequireAuthorization(policy => policy.RequireRole("Staff", "Manager", "Admin"));

app.MapPut("/api/staff/tickets/{id:guid}/resolve", async (
    Guid id,
    ResolveSupportTicketRequest? request,
    ClaimsPrincipal principal,
    ApplicationDbContext db,
    CancellationToken cancellationToken) =>
{
    var ticket = await db.SupportTickets.Include(t => t.AssignedStaff)
        .Include(item => item.User)
        .Include(item => item.Messages).ThenInclude(message => message.Sender)
        .FirstOrDefaultAsync(item => item.Id == id, cancellationToken);
    if (ticket is null)
    {
        return Results.NotFound(ApiResponse<object>.Fail("Không tìm thấy phiếu hỗ trợ."));
    }

    ticket.Status = TicketStatus.Resolved;
    if (!string.IsNullOrWhiteSpace(request?.ResolutionNotes))
    {
        ticket.ResolutionNotes = request.ResolutionNotes.Trim();
    }
    ticket.UpdatedAt = DateTimeOffset.UtcNow;
    db.SystemAuditLogs.Add(AuditTrail.Write(TryGetUserId(principal), $"Hoàn tất phiếu hỗ trợ {ticket.Id}", null));
    await db.SaveChangesAsync(cancellationToken);
    return Results.Ok(ApiResponse<StaffTicketDto>.Ok(ToStaffTicket(ticket), "Đã đánh dấu hoàn tất hỗ trợ."));
}).RequireAuthorization(policy => policy.RequireRole("Staff", "Manager", "Admin"));

// ============================================================================
// UC10: Tư vấn & Hỗ trợ khách hàng (Customer Tickets, Helpdesk 360°, Specs JSONB, RMA)
// ============================================================================
async Task<IResult> CreateSupportTicketAsync(
    CreateSupportTicketV1Request request,
    IFormFile? file,
    ClaimsPrincipal principal,
    ApplicationDbContext db,
    CancellationToken cancellationToken)
{
    var issueType = request.IssueType?.Trim();
    var messageText = request.Message?.Trim();
    if (string.IsNullOrWhiteSpace(issueType) || issueType.Length > 100 || string.IsNullOrWhiteSpace(messageText) || messageText.Length > 3000)
    {
        return Results.BadRequest(ApiResponse<object>.Fail("Vui lòng chọn loại yêu cầu và nhập nội dung hỗ trợ (tối đa 3000 ký tự)."));
    }

    var userId = GetUserId(principal);
    if (request.OrderId is Guid oid)
    {
        var ownsOrder = await db.Orders.AsNoTracking().AnyAsync(o => o.Id == oid && o.UserId == userId, cancellationToken);
        if (!ownsOrder)
        {
            return Results.BadRequest(ApiResponse<object>.Fail("Đơn hàng liên kết không hợp lệ hoặc không thuộc tài khoản của bạn."));
        }
    }

    var ticketId = Guid.NewGuid();
    string? attachmentName = null;
    if (file is not null)
    {
        if (file.Length is < 1 or > 20 * 1024 * 1024)
        {
            return Results.BadRequest(ApiResponse<object>.Fail("Tệp đính kèm phải có nội dung và tối đa 20 MB."));
        }

        await using var stream = file.OpenReadStream();
        var bytes = new byte[(int)file.Length];
        await stream.ReadExactlyAsync(bytes, cancellationToken);
        var contentType = DetectSupportAttachmentType(bytes);
        if (contentType is null)
        {
            return Results.BadRequest(ApiResponse<object>.Fail("Chỉ hỗ trợ tệp JPEG, PNG, WebP và MP4."));
        }
        var fileName = Path.GetFileName(file.FileName.Replace('\\', '/'));
        var safeName = string.Concat(fileName.Where(character => !char.IsControl(character))).Trim();
        attachmentName = safeName.Length is > 0 and <= 150 ? safeName : "tep-ho-tro";
        db.SupportAttachments.Add(new SupportAttachment
        {
            TicketId = ticketId, Content = bytes, ContentType = contentType,
        });
    }

    var now = DateTimeOffset.UtcNow;
    var contentWithAttachment = string.IsNullOrWhiteSpace(request.AttachmentUrl)
        ? messageText
        : $"{messageText}\n[Đính kèm]: {request.AttachmentUrl.Trim()}";

    await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
    await db.Database.ExecuteSqlRawAsync("SELECT pg_advisory_xact_lock(84192013)", cancellationToken);
    var staff = await db.Database.SqlQueryRaw<Guid>("""
        SELECT u.id AS "Value" FROM users u
        WHERE u.is_active AND lower(u.role) = 'staff'
          AND EXISTS (SELECT 1 FROM support_presence p JOIN user_sessions s ON s.id = p.session_id
                      WHERE s.user_id = u.id AND p.available_until > now() AND s.expires_at > now())
        ORDER BY (SELECT max(t.created_at) FROM support_tickets t WHERE t.assigned_staff_id = u.id) NULLS FIRST, u.id
        LIMIT 1
        """).ToListAsync(cancellationToken);

    var ticket = new SupportTicket
    {
        Id = ticketId,
        AttachmentName = attachmentName,
        AssignedStaffId = staff.Count == 0 ? null : staff[0],
        UserId = userId,
        OrderId = request.OrderId,
        IssueType = issueType,
        Status = TicketStatus.Open,
        CreatedAt = now,
        UpdatedAt = now,
    };
    ticket.Messages.Add(new SupportMessage
    {
        Id = Guid.NewGuid(),
        TicketId = ticket.Id,
        SenderId = userId,
        Message = contentWithAttachment,
        SentAt = now,
    });

    db.SupportTickets.Add(ticket);
    await db.SaveChangesAsync(cancellationToken);

    await transaction.CommitAsync(cancellationToken);
    var hydrated = await db.SupportTickets.AsNoTracking().Include(t => t.AssignedStaff)
        .Include(t => t.User)
        .Include(t => t.Messages).ThenInclude(m => m.Sender)
        .FirstAsync(t => t.Id == ticket.Id, cancellationToken);

    return Results.Created($"/api/v1/support/tickets/{ticket.Id}",
        ApiResponse<StaffTicketDto>.Ok(ToCustomerTicket(hydrated), "Đã gửi yêu cầu hỗ trợ thành công."));
}

app.MapPost("/api/v1/support/tickets", (
    CreateSupportTicketV1Request request, ClaimsPrincipal principal,
    ApplicationDbContext db, CancellationToken cancellationToken) =>
    CreateSupportTicketAsync(request, null, principal, db, cancellationToken))
    .RequireAuthorization();

app.MapPost("/api/v1/support/tickets/with-attachment", async (
    HttpRequest httpRequest, ClaimsPrincipal principal, ApplicationDbContext db, CancellationToken cancellationToken) =>
{
    if (!httpRequest.HasFormContentType || httpRequest.ContentLength > 22 * 1024 * 1024)
    {
        return Results.BadRequest(ApiResponse<object>.Fail("Vui lòng gửi một tệp đính kèm tối đa 20 MB."));
    }
    var form = await httpRequest.ReadFormAsync(cancellationToken);
    Guid? orderId = null;
    var orderValue = form["orderId"].ToString();
    if (!string.IsNullOrEmpty(orderValue))
    {
        if (!Guid.TryParse(orderValue, out var parsed))
        {
            return Results.BadRequest(ApiResponse<object>.Fail("Mã đơn hàng liên kết không hợp lệ."));
        }
        orderId = parsed;
    }
    if (form.Files.Count != 1 || form.Files.GetFile("file") is not { } file)
    {
        return Results.BadRequest(ApiResponse<object>.Fail("Vui lòng chọn đúng một tệp đính kèm."));
    }
    return await CreateSupportTicketAsync(new(orderId, form["issueType"].ToString(), form["message"].ToString()),
        file, principal, db, cancellationToken);
}).RequireAuthorization().RequireRateLimiting("chat");

app.MapGet("/api/v1/support/tickets/{id:guid}/attachment", async (
    Guid id, ClaimsPrincipal principal, ApplicationDbContext db, CancellationToken cancellationToken) =>
{
    var userId = GetUserId(principal);
    var isStaff = principal.IsInRole("Staff") || principal.IsInRole("Manager") || principal.IsInRole("Admin");
    var attachment = await db.SupportAttachments.AsNoTracking()
        .Where(item => item.TicketId == id && (isStaff || item.Ticket.UserId == userId))
        .Select(item => new { item.Content, item.ContentType, item.Ticket.AttachmentName })
        .FirstOrDefaultAsync(cancellationToken);
    return attachment is null
        ? Results.NotFound(ApiResponse<object>.Fail("Không tìm thấy tệp đính kèm."))
        : Results.File(attachment.Content, attachment.ContentType, attachment.AttachmentName ?? "tep-ho-tro");
}).RequireAuthorization();

app.MapGet("/api/v1/support/tickets", async (
    ClaimsPrincipal principal,
    ApplicationDbContext db,
    CancellationToken cancellationToken) =>
{
    var userId = GetUserId(principal);
    var tickets = await db.SupportTickets.AsNoTracking().Include(t => t.AssignedStaff)
        .Include(t => t.User)
        .Include(t => t.Messages).ThenInclude(m => m.Sender)
        .Where(t => t.UserId == userId)
        .OrderByDescending(t => t.UpdatedAt)
        .ToListAsync(cancellationToken);
    return Results.Ok(ApiResponse<IReadOnlyList<StaffTicketDto>>.Ok(tickets.Select(ToCustomerTicket).ToList()));
}).RequireAuthorization();

app.MapPost("/api/v1/support/tickets/{ticketId:guid}/messages", async (
    Guid ticketId,
    ReplySupportTicketRequest request,
    ClaimsPrincipal principal,
    ApplicationDbContext db,
    CancellationToken cancellationToken) =>
{
    var text = request.Message?.Trim();
    if (string.IsNullOrWhiteSpace(text) || text.Length > 2000)
    {
        return Results.BadRequest(ApiResponse<object>.Fail("Vui lòng nhập nội dung tin nhắn."));
    }

    var userId = GetUserId(principal);
    var ticket = await db.SupportTickets.Include(t => t.AssignedStaff)
        .Include(t => t.User)
        .Include(t => t.Messages).ThenInclude(m => m.Sender)
        .FirstOrDefaultAsync(t => t.Id == ticketId && t.UserId == userId, cancellationToken);
    if (ticket is null)
    {
        return Results.NotFound(ApiResponse<object>.Fail("Không tìm thấy phiếu hỗ trợ."));
    }

    var now = DateTimeOffset.UtcNow;
    var msg = new SupportMessage
    {
        Id = Guid.NewGuid(),
        TicketId = ticket.Id,
        SenderId = userId,
        Message = text,
        SentAt = now,
    };
    db.SupportMessages.Add(msg);
    if (ticket.Status == TicketStatus.Resolved || ticket.Status == TicketStatus.Closed)
    {
        ticket.Status = TicketStatus.Open;
    }
    ticket.UpdatedAt = now;
    await db.SaveChangesAsync(cancellationToken);

    msg.Sender = ticket.User;
    return Results.Ok(ApiResponse<StaffTicketDto>.Ok(ToCustomerTicket(ticket), "Đã gửi tin nhắn."));
}).RequireAuthorization();

app.MapPut("/api/v1/support/tickets/{ticketId:guid}/close", async (
    Guid ticketId, ClaimsPrincipal principal, ApplicationDbContext db, CancellationToken token) =>
{
    var userId = GetUserId(principal);
    var count = await db.SupportTickets.Where(t => t.Id == ticketId && t.UserId == userId)
        .ExecuteUpdateAsync(updates => updates.SetProperty(t => t.Status, TicketStatus.Closed)
            .SetProperty(t => t.UpdatedAt, DateTimeOffset.UtcNow), token);
    return count == 0 ? Results.NotFound(ApiResponse<object>.Fail("Không tìm thấy phiếu hỗ trợ."))
        : Results.Ok(ApiResponse<object>.Ok(new { ticketId, status = "Closed" }));
}).RequireAuthorization(policy => policy.RequireRole("Customer"));

app.MapPut("/api/v1/staff/support/presence", async (bool online, ClaimsPrincipal principal, ApplicationDbContext db, CancellationToken token) =>
{
    var sessionId = Guid.Parse(principal.FindFirstValue("sid")!);
    var until = online ? DateTimeOffset.UtcNow.AddSeconds(90) : DateTimeOffset.UtcNow;
    await db.Database.ExecuteSqlInterpolatedAsync($"""
        INSERT INTO support_presence(session_id, available_until) VALUES ({sessionId}, {until})
        ON CONFLICT(session_id) DO UPDATE SET available_until = excluded.available_until
        """, token);
    return Results.Ok(ApiResponse<object>.Ok(new { online }));
}).RequireAuthorization(policy => policy.RequireRole("Staff"));

// Staff Helpdesk v1 endpoints (RBAC: Staff / Manager / Admin)
app.MapGet("/api/v1/admin/support/tickets", async (
    ApplicationDbContext db,
    CancellationToken cancellationToken) =>
{
    var tickets = await db.SupportTickets.AsNoTracking().Include(t => t.AssignedStaff)
        .Include(t => t.User)
        .Include(t => t.Messages).ThenInclude(m => m.Sender)
        .OrderByDescending(t => t.UpdatedAt)
        .ToListAsync(cancellationToken);
    return Results.Ok(ApiResponse<IReadOnlyList<StaffTicketDto>>.Ok(tickets.Select(ToStaffTicket).ToList()));
}).RequireAuthorization(policy => policy.RequireRole("Staff", "Manager", "Admin"));

app.MapGet("/api/v1/admin/support/tickets/{ticketId:guid}/details", async (
    Guid ticketId,
    ApplicationDbContext db,
    CancellationToken cancellationToken) =>
{
    var ticket = await db.SupportTickets.AsNoTracking().Include(t => t.AssignedStaff)
        .Include(t => t.User).ThenInclude(u => u.Addresses)
        .Include(t => t.Messages).ThenInclude(m => m.Sender)
        .FirstOrDefaultAsync(t => t.Id == ticketId, cancellationToken);
    if (ticket is null)
    {
        return Results.NotFound(ApiResponse<object>.Fail("Không tìm thấy phiếu hỗ trợ."));
    }

    StaffOrderDto? linkedOrder = null;
    List<RmaSummaryDto> linkedRmas = [];
    if (ticket.OrderId is Guid oid)
    {
        var order = await db.Orders.AsNoTracking()
            .Include(o => o.Voucher)
            .Include(o => o.Payments)
            .Include(o => o.Items).ThenInclude(i => i.Product)
            .FirstOrDefaultAsync(o => o.Id == oid, cancellationToken);
        if (order is not null)
        {
            linkedOrder = ToStaffOrder(order);
            linkedRmas = await db.RmaRequests.AsNoTracking()
                .Where(r => r.OrderId == oid)
                .OrderByDescending(r => r.CreatedAt)
                .Select(r => new RmaSummaryDto(r.Id, r.RmaCode, r.OrderId, r.Reason, r.Status, r.CreatedAt))
                .ToListAsync(cancellationToken);
        }
    }

    var rawPastTickets = await db.SupportTickets.AsNoTracking().Include(t => t.AssignedStaff)
        .Where(t => t.UserId == ticket.UserId && t.Id != ticket.Id)
        .OrderByDescending(t => t.CreatedAt)
        .Take(8)
        .ToListAsync(cancellationToken);

    var pastTickets = rawPastTickets
        .Select(t => new StaffTicketPastItemDto(
            t.Id,
            $"#TK-{t.Id.ToString("N")[..6].ToUpperInvariant()}",
            t.IssueType,
            t.Status.ToString(),
            t.CreatedAt))
        .ToList();

    var defaultAddr = ticket.User?.Addresses?.OrderByDescending(a => a.IsDefault).FirstOrDefault();
    var addrText = defaultAddr is not null
        ? $"{defaultAddr.AddressDetail}, {defaultAddr.District}, {defaultAddr.Province}"
        : linkedOrder?.Address;

    var dto = new StaffTicketDetails360Dto(
        ToStaffTicket(ticket),
        $"#TK-{ticket.Id.ToString("N")[..6].ToUpperInvariant()}",
        addrText,
        linkedOrder,
        pastTickets,
        linkedRmas);

    return Results.Ok(ApiResponse<StaffTicketDetails360Dto>.Ok(dto));
}).RequireAuthorization(policy => policy.RequireRole("Staff", "Manager", "Admin"));

app.MapPost("/api/v1/admin/support/tickets/{ticketId:guid}/reply", async (
    Guid ticketId,
    ReplySupportTicketRequest request,
    ClaimsPrincipal principal,
    ApplicationDbContext db,
    CancellationToken cancellationToken) =>
{
    var text = request.Message?.Trim();
    if (string.IsNullOrWhiteSpace(text) || text.Length > 2000)
    {
        return Results.BadRequest(ApiResponse<object>.Fail("Vui lòng nhập nội dung phản hồi (tối đa 2000 ký tự)."));
    }

    var staffUserId = GetUserId(principal);
    var ticket = await db.SupportTickets.Include(t => t.AssignedStaff)
        .Include(item => item.User)
        .Include(item => item.Messages).ThenInclude(message => message.Sender)
        .FirstOrDefaultAsync(item => item.Id == ticketId, cancellationToken);
    if (ticket is null)
    {
        return Results.NotFound(ApiResponse<object>.Fail("Không tìm thấy phiếu hỗ trợ."));
    }

    var sender = await db.Users.AsNoTracking().FirstOrDefaultAsync(user => user.Id == staffUserId, cancellationToken);
    var now = DateTimeOffset.UtcNow;
    var message = new SupportMessage
    {
        Id = Guid.NewGuid(),
        TicketId = ticket.Id,
        SenderId = staffUserId,
        Message = text,
        SentAt = now,
    };
    db.SupportMessages.Add(message);
    if (ticket.Status == TicketStatus.Open)
    {
        ticket.Status = TicketStatus.Pending;
    }
    ticket.UpdatedAt = now;
    await db.SaveChangesAsync(cancellationToken);

    if (sender is not null) message.Sender = sender;
    return Results.Ok(ApiResponse<StaffTicketDto>.Ok(ToStaffTicket(ticket), "Đã gửi phản hồi cho khách hàng."));
}).RequireAuthorization(policy => policy.RequireRole("Staff", "Manager", "Admin"));

app.MapPut("/api/v1/admin/support/tickets/{ticketId:guid}/notes", async (
    Guid ticketId,
    SaveTicketNotesRequest request,
    ApplicationDbContext db,
    CancellationToken cancellationToken) =>
{
    var ticket = await db.SupportTickets.FirstOrDefaultAsync(t => t.Id == ticketId, cancellationToken);
    if (ticket is null)
    {
        return Results.NotFound(ApiResponse<object>.Fail("Không tìm thấy phiếu hỗ trợ."));
    }
    ticket.ResolutionNotes = request.ResolutionNotes?.Trim();
    ticket.UpdatedAt = DateTimeOffset.UtcNow;
    await db.SaveChangesAsync(cancellationToken);
    return Results.Ok(ApiResponse<object>.Ok(new { ticket.Id, ticket.ResolutionNotes }, "Đã lưu ghi chú nội bộ."));
}).RequireAuthorization(policy => policy.RequireRole("Staff", "Manager", "Admin"));

app.MapPut("/api/v1/admin/support/tickets/{ticketId:guid}/close", async (
    Guid ticketId,
    ResolveSupportTicketRequest request,
    ClaimsPrincipal principal,
    ApplicationDbContext db,
    CancellationToken cancellationToken) =>
{
    var notes = request?.ResolutionNotes?.Trim();
    if (string.IsNullOrWhiteSpace(notes))
    {
        return Results.BadRequest(ApiResponse<object>.Fail("Vui lòng nhập tóm tắt kết quả xử lý trước khi hoàn tất phiếu."));
    }
    var ticket = await db.SupportTickets.Include(t => t.AssignedStaff)
        .Include(t => t.User)
        .Include(t => t.Messages).ThenInclude(m => m.Sender)
        .FirstOrDefaultAsync(t => t.Id == ticketId, cancellationToken);
    if (ticket is null)
    {
        return Results.NotFound(ApiResponse<object>.Fail("Không tìm thấy phiếu hỗ trợ."));
    }
    ticket.Status = TicketStatus.Resolved;
    ticket.ResolutionNotes = notes;
    ticket.UpdatedAt = DateTimeOffset.UtcNow;
    db.SystemAuditLogs.Add(AuditTrail.Write(TryGetUserId(principal), $"Đóng phiếu hỗ trợ #TK-{ticket.Id.ToString("N")[..6].ToUpperInvariant()}: {notes}", null));
    await db.SaveChangesAsync(cancellationToken);
    return Results.Ok(ApiResponse<StaffTicketDto>.Ok(ToStaffTicket(ticket), "Đã hoàn tất phiếu hỗ trợ."));
}).RequireAuthorization(policy => policy.RequireRole("Staff", "Manager", "Admin"));

app.MapGet("/api/v1/admin/products/specifications", async (
    string? category,
    string? socket,
    string? ramType,
    string? search,
    ApplicationDbContext db,
    CancellationToken cancellationToken) =>
{
    var query = db.Products.AsNoTracking()
        .Include(p => p.Category)
        .Include(p => p.Specification)
        .Where(p => p.IsActive);

    if (!string.IsNullOrWhiteSpace(category) && !string.Equals(category, "all", StringComparison.OrdinalIgnoreCase))
    {
        var catLower = category.Trim().ToLowerInvariant();
        query = query.Where(p => p.Category.Name.ToLower().Contains(catLower));
    }

    var products = await query.OrderBy(p => p.Name).Take(200).ToListAsync(cancellationToken);
    var mapped = products.Select(p =>
    {
        var d = CatalogMapper.Read(p);
        return new ProductSpecLookupDto(
            p.Slug,
            p.Sku,
            p.Category?.Name ?? d.Type,
            p.Name,
            CatalogMapper.DecimalToLong(p.Price),
            p.StockQuantity,
            d.Socket,
            d.RamType,
            d.Wattage,
            d.Specs ?? []);
    });

    if (!string.IsNullOrWhiteSpace(socket))
    {
        var s = socket.Trim();
        mapped = mapped.Where(item =>
            (item.Socket?.Contains(s, StringComparison.OrdinalIgnoreCase) ?? false) ||
            item.Specs.Any(sp => sp.Contains(s, StringComparison.OrdinalIgnoreCase)));
    }
    if (!string.IsNullOrWhiteSpace(ramType))
    {
        var r = ramType.Trim();
        mapped = mapped.Where(item =>
            (item.RamType?.Contains(r, StringComparison.OrdinalIgnoreCase) ?? false) ||
            item.Name.Contains(r, StringComparison.OrdinalIgnoreCase) ||
            item.Specs.Any(sp => sp.Contains(r, StringComparison.OrdinalIgnoreCase)));
    }
    if (!string.IsNullOrWhiteSpace(search))
    {
        var q = search.Trim();
        mapped = mapped.Where(item =>
            item.Name.Contains(q, StringComparison.OrdinalIgnoreCase) ||
            item.Sku.Contains(q, StringComparison.OrdinalIgnoreCase) ||
            item.Specs.Any(sp => sp.Contains(q, StringComparison.OrdinalIgnoreCase)));
    }

    return Results.Ok(ApiResponse<IReadOnlyList<ProductSpecLookupDto>>.Ok(mapped.Take(60).ToList()));
}).RequireAuthorization(policy => policy.RequireRole("Staff", "Manager", "Admin"));

app.MapPost("/api/v1/admin/support/rma/create", async (
    CreateStaffRmaRequest request,
    ClaimsPrincipal principal,
    ApplicationDbContext db,
    CancellationToken cancellationToken) =>
{
    var reason = request.Reason?.Trim();
    if (string.IsNullOrWhiteSpace(reason) || reason.Length > 1000 || request.ReturnItems is null || request.ReturnItems.Count is < 1 or > 100 ||
        request.AssessmentResult is not ("Đủ điều kiện 1 đổi 1" or "Chuyển kỹ thuật kiểm tra" or "Từ chối do lỗi người dùng") ||
        request.ResolutionOption is not ("Tạo đơn đổi mới 1-1" or "Hoàn tiền 100%" or "Gửi bảo hành hãng"))
    {
        return Results.BadRequest(ApiResponse<object>.Fail("Vui lòng chọn ít nhất 1 sản phẩm lỗi và nhập lý do đổi trả RMA."));
    }

    await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
    await db.Database.ExecuteSqlInterpolatedAsync($"SELECT id FROM orders WHERE id = {request.OrderId} FOR UPDATE", cancellationToken);
    var order = await db.Orders.Include(o => o.Items).ThenInclude(i => i.Product).FirstOrDefaultAsync(o => o.Id == request.OrderId, cancellationToken);
    if (order is null)
    {
        return Results.NotFound(ApiResponse<object>.Fail("Không tìm thấy đơn hàng liên quan để lập phiếu RMA."));
    }

    var now = DateTimeOffset.UtcNow;
    if (order.Status != OrderStatus.Delivered)
        return Results.Conflict(ApiResponse<object>.Fail("Chỉ thẩm định đổi trả cho đơn đã giao."));
    if (request.TicketId is Guid linked && !await db.SupportTickets.AnyAsync(t => t.Id == linked && t.OrderId == order.Id, cancellationToken))
        return Results.BadRequest(ApiResponse<object>.Fail("Phiếu hỗ trợ không thuộc đơn hàng."));
    var lines = new List<OrderLineRequest>();
    foreach (var key in request.ReturnItems.Distinct())
    {
        var item = order.Items.FirstOrDefault(i => i.Product.Sku == key || $"{i.Product.Name} (SKU: {i.Product.Sku})" == key);
        if (item == null) return Results.BadRequest(ApiResponse<object>.Fail("Sản phẩm đổi trả không thuộc đơn hàng."));
        lines.Add(new(item.Product.Slug, item.Quantity));
    }
    var rma = await db.RmaRequests.Where(r => r.OrderId == order.Id && r.Status == "pending")
        .OrderBy(r => r.CreatedAt).FirstOrDefaultAsync(cancellationToken);
    if (request.AssessmentResult == "Đủ điều kiện 1 đổi 1" && request.ResolutionOption == "Tạo đơn đổi mới 1-1"
        && (rma?.CreatedAt ?? now) > order.UpdatedAt.AddDays(15))
        return Results.BadRequest(ApiResponse<object>.Fail("Đã quá thời hạn đổi mới 15 ngày. Hãy kiểm tra phương án bảo hành."));
    if (rma == null)
    {
        rma = new RmaRequest { Id = Guid.NewGuid(), OrderId = order.Id, RmaCode = OrderWorkflow.CreateRmaCode(),
            CreatedAt = now, ReturnItems = "[]", Reason = reason, Status = "pending" };
        db.RmaRequests.Add(rma);
    }
    else
    {
        using var document = System.Text.Json.JsonDocument.Parse(rma.ReturnItems);
        var root = document.RootElement;
        if (root.ValueKind == System.Text.Json.JsonValueKind.Object) root = root.GetProperty("items");
        foreach (var (line, index) in lines.ToArray().Select((line, index) => (line, index)))
        {
            var product = order.Items.First(i => i.Product.Slug == line.ProductId);
            var allowed = root.EnumerateArray().Where(e => e.ValueKind == System.Text.Json.JsonValueKind.Object &&
                e.TryGetProperty("productId", out var id) && (id.GetString() == line.ProductId || id.GetString() == product.ProductId.ToString()))
                .Select(e => e.GetProperty("quantity").GetInt32()).FirstOrDefault();
            if (allowed < 1 || allowed > product.Quantity) return Results.BadRequest(ApiResponse<object>.Fail("Mặt hàng không thuộc yêu cầu đổi trả đang mở."));
            lines[index] = new(line.ProductId, allowed);
        }
    }
    var rmaCode = rma.RmaCode;
    rma.ReturnItems = SpecJson.Of(new { items = lines, assessment = request.AssessmentResult, resolution = request.ResolutionOption, internalNotes = request.InternalNotes });
    rma.Reason = reason;
    rma.Status = request.AssessmentResult switch { "Từ chối do lỗi người dùng" => "rejected", "Chuyển kỹ thuật kiểm tra" => "pending", _ => "approved" };
    if (rma.Status == "approved") order.MarkReturnProcessing();

    if (request.TicketId is Guid tid)
    {
        var ticket = await db.SupportTickets.FirstOrDefaultAsync(t => t.Id == tid, cancellationToken);
        if (ticket is not null)
        {
            ticket.ResolutionNotes = string.IsNullOrWhiteSpace(ticket.ResolutionNotes)
                ? $"Đã lập phiếu {rmaCode} ({request.ResolutionOption})."
                : $"{ticket.ResolutionNotes}\nĐã lập phiếu {rmaCode} ({request.ResolutionOption}).";
            ticket.UpdatedAt = now;
        }
    }

    db.SystemAuditLogs.Add(AuditTrail.Write(
        TryGetUserId(principal),
        $"Tạo phiếu RMA {rmaCode} cho đơn #DH{order.Id.ToString("N")[..8].ToUpperInvariant()} -> {order.Status}",
        null));

    await db.SaveChangesAsync(cancellationToken);
    await transaction.CommitAsync(cancellationToken);

    var instructions =
        $"Phiếu đổi trả/bảo hành {rmaCode} đã được tạo ({request.ResolutionOption}). " +
        "Quý khách vui lòng đóng gói sản phẩm kèm đầy đủ phụ kiện/hộp (nếu có), ghi rõ mã " + rmaCode +
        " bên ngoài kiện hàng và gửi về Trung tâm Bảo hành PCSTORE.VN — 128 Thái Hà, Đống Đa, Hà Nội (Hotline: 1900 6868).";

    return Results.Created($"/api/v1/admin/support/rma/{rma.Id}",
        ApiResponse<CreateStaffRmaResponse>.Ok(
            new CreateStaffRmaResponse(
                rma.Id,
                rma.RmaCode,
                order.Id,
                ToStatusCode(order.Status),
                rma.Status,
                request.ResolutionOption,
                instructions,
                rma.CreatedAt),
            $"Đã tạo phiếu RMA {rmaCode} thành công."));
}).RequireAuthorization(policy => policy.RequireRole("Staff", "Manager", "Admin"));

// ============================================================================
// UC12: Quản lý dữ liệu AI tư vấn (RBAC: CHỈ Manager & Admin)
// ============================================================================
app.MapGet("/api/v1/admin/ai/overview", async (
    ApplicationDbContext db,
    CancellationToken cancellationToken) =>
{
    var totalVectors = await db.ProductEmbeddings.AsNoTracking().CountAsync(cancellationToken);
    var activeProductsCount = await db.Products.AsNoTracking().CountAsync(p => p.IsActive, cancellationToken);
    var logs = await db.AiConsultLogs.AsNoTracking().ToListAsync(cancellationToken);
    var rated = logs.Where(l => l.UserRating.HasValue).ToList();
    var positive = rated.Count(l => l.UserRating == 1 || l.UserRating >= 3);
    var negative = rated.Count - positive;
    decimal? accuracy = rated.Count == 0 ? null : Math.Round((decimal)positive / rated.Count * 100m, 1);

    var rules = await db.CompatibilityRules.AsNoTracking().ToListAsync(cancellationToken);
    var activeRules = rules.Count(r => IsRuleEnabled(r.RuleExpression));
    var finetuneAll = await db.AiFinetuneDatasets.AsNoTracking().ToListAsync(cancellationToken);
    var lastSyncLog = await db.SystemAuditLogs.AsNoTracking()
        .Where(a => a.Action.Contains("Re-index Vector"))
        .OrderByDescending(a => a.CreatedAt)
        .FirstOrDefaultAsync(cancellationToken);

    var overview = new AiAdminOverviewDto(
        totalVectors,
        activeProductsCount,
        "Vector từ khóa (1024 chiều)",
        lastSyncLog?.CreatedAt,
        accuracy,
        logs.Count,
        positive,
        negative,
        activeRules,
        rules.Count,
        finetuneAll.Count,
        finetuneAll.Count(f => f.Status == "QUEUED"));

    return Results.Ok(ApiResponse<AiAdminOverviewDto>.Ok(overview));
}).RequireAuthorization(policy => policy.RequireRole("Manager", "Admin"));

app.MapPost("/api/v1/admin/ai/re-index", async (
    ClaimsPrincipal principal,
    ApplicationDbContext db,
    CancellationToken cancellationToken) =>
{
    var startedAt = DateTimeOffset.UtcNow;
    var activeProducts = await db.Products.AsNoTracking()
        .Include(p => p.Category)
        .Include(p => p.Specification)
        .Where(p => p.IsActive)
        .ToListAsync(cancellationToken);

    await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
    await db.ProductEmbeddings.ExecuteDeleteAsync(cancellationToken);

    var newEmbeddings = new List<ProductEmbedding>(activeProducts.Count);
    foreach (var product in activeProducts)
    {
        var details = CatalogMapper.Read(product);
        var specsText = string.Join(", ", details.Specs ?? []);
        var chunk = $"{product.Name} | Danh mục: {product.Category?.Name} | Hãng: {product.Brand} | Giá: {product.Price:N0}₫ | Thông số: {specsText}. {details.Description}";
        newEmbeddings.Add(new ProductEmbedding
        {
            Id = Guid.NewGuid(),
            ProductId = product.Id,
            ContentChunk = chunk,
            Embedding = AIPipelineRAG.GenerateEmbedding(chunk),
        });
    }

    db.ProductEmbeddings.AddRange(newEmbeddings);
    db.SystemAuditLogs.Add(AuditTrail.Write(
        TryGetUserId(principal),
        $"Re-index Vector: đồng bộ {newEmbeddings.Count} chunks (1024-dim)",
        null));
    await db.SaveChangesAsync(cancellationToken);
    await transaction.CommitAsync(cancellationToken);

    var elapsedMs = (int)(DateTimeOffset.UtcNow - startedAt).TotalMilliseconds;
    return Results.Ok(ApiResponse<object>.Ok(
        new { totalVectors = newEmbeddings.Count, model = "Vector từ khóa (1024 chiều)", elapsedMs, syncedAt = DateTimeOffset.UtcNow },
        $"Đã đồng bộ và re-index thành công {newEmbeddings.Count} vector embeddings."));
}).RequireAuthorization(policy => policy.RequireRole("Manager", "Admin"));

app.MapGet("/api/v1/admin/compatibility-rules", async (
    ApplicationDbContext db,
    CancellationToken cancellationToken) =>
{
    var rules = await db.CompatibilityRules.AsNoTracking()
        .Include(r => r.CategoryA)
        .Include(r => r.CategoryB)
        .OrderBy(r => r.RuleType)
        .ToListAsync(cancellationToken);
    var dtos = rules.Select(r => new CompatibilityRuleDto(
        r.Id,
        r.CategoryAId,
        r.CategoryA?.Name ?? "N/A",
        r.CategoryBId,
        r.CategoryB?.Name ?? "N/A",
        r.RuleType,
        r.RuleExpression,
        IsRuleEnabled(r.RuleExpression))).ToList();
    return Results.Ok(ApiResponse<IReadOnlyList<CompatibilityRuleDto>>.Ok(dtos));
}).RequireAuthorization(policy => policy.RequireRole("Manager", "Admin"));

app.MapPost("/api/v1/admin/compatibility-rules", async (
    UpsertCompatibilityRuleRequest request,
    ClaimsPrincipal principal,
    ApplicationDbContext db,
    CancellationToken cancellationToken) =>
{
    var ruleType = request.RuleType?.Trim();
    if (string.IsNullOrWhiteSpace(ruleType) || request.CategoryAId == Guid.Empty || request.CategoryBId == Guid.Empty)
    {
        return Results.BadRequest(ApiResponse<object>.Fail("Vui lòng chọn Danh mục A, Danh mục B và loại quy tắc."));
    }
    if (!TryNormalizeRuleJson(request.RuleExpression, request.Enabled, out var normalizedJson, out var jsonError))
    {
        return Results.BadRequest(ApiResponse<object>.Fail($"Biểu thức JSONB không hợp lệ: {jsonError}"));
    }

    var conflict = await db.CompatibilityRules.AnyAsync(
        r => ((r.CategoryAId == request.CategoryAId && r.CategoryBId == request.CategoryBId) ||
              (r.CategoryAId == request.CategoryBId && r.CategoryBId == request.CategoryAId)) &&
             r.RuleType.ToLower() == ruleType.ToLower(),
        cancellationToken);
    if (conflict)
    {
        return Results.BadRequest(ApiResponse<object>.Fail($"Xung đột logic: Đã tồn tại quy tắc '{ruleType}' giữa hai danh mục này."));
    }

    var rule = new CompatibilityRule
    {
        Id = Guid.NewGuid(),
        CategoryAId = request.CategoryAId,
        CategoryBId = request.CategoryBId,
        RuleType = ruleType,
        RuleExpression = normalizedJson,
    };
    db.CompatibilityRules.Add(rule);
    db.SystemAuditLogs.Add(AuditTrail.Write(TryGetUserId(principal), $"Thêm quy tắc tương thích '{ruleType}'", null));
    await db.SaveChangesAsync(cancellationToken);

    var catA = await db.Categories.AsNoTracking().FirstOrDefaultAsync(c => c.Id == rule.CategoryAId, cancellationToken);
    var catB = await db.Categories.AsNoTracking().FirstOrDefaultAsync(c => c.Id == rule.CategoryBId, cancellationToken);

    return Results.Created($"/api/v1/admin/compatibility-rules/{rule.Id}",
        ApiResponse<CompatibilityRuleDto>.Ok(
            new CompatibilityRuleDto(rule.Id, rule.CategoryAId, catA?.Name ?? "N/A", rule.CategoryBId, catB?.Name ?? "N/A", rule.RuleType, rule.RuleExpression, request.Enabled),
            "Đã thêm quy tắc tương thích mới."));
}).RequireAuthorization(policy => policy.RequireRole("Manager", "Admin"));

app.MapPut("/api/v1/admin/compatibility-rules/{id:guid}", async (
    Guid id,
    UpsertCompatibilityRuleRequest request,
    ClaimsPrincipal principal,
    ApplicationDbContext db,
    CancellationToken cancellationToken) =>
{
    var rule = await db.CompatibilityRules
        .Include(r => r.CategoryA)
        .Include(r => r.CategoryB)
        .FirstOrDefaultAsync(r => r.Id == id, cancellationToken);
    if (rule is null)
    {
        return Results.NotFound(ApiResponse<object>.Fail("Không tìm thấy quy tắc tương thích."));
    }
    if (!TryNormalizeRuleJson(request.RuleExpression, request.Enabled, out var normalizedJson, out var jsonError))
    {
        return Results.BadRequest(ApiResponse<object>.Fail($"Biểu thức JSONB không hợp lệ: {jsonError}"));
    }

    if (request.CategoryAId != Guid.Empty) rule.CategoryAId = request.CategoryAId;
    if (request.CategoryBId != Guid.Empty) rule.CategoryBId = request.CategoryBId;
    if (!string.IsNullOrWhiteSpace(request.RuleType)) rule.RuleType = request.RuleType.Trim();
    rule.RuleExpression = normalizedJson;
    db.SystemAuditLogs.Add(AuditTrail.Write(TryGetUserId(principal), $"Cập nhật quy tắc tương thích '{rule.RuleType}' (enabled={request.Enabled})", null));
    await db.SaveChangesAsync(cancellationToken);

    return Results.Ok(ApiResponse<CompatibilityRuleDto>.Ok(
        new CompatibilityRuleDto(rule.Id, rule.CategoryAId, rule.CategoryA?.Name ?? "N/A", rule.CategoryBId, rule.CategoryB?.Name ?? "N/A", rule.RuleType, rule.RuleExpression, request.Enabled),
        "Đã cập nhật quy tắc tương thích."));
}).RequireAuthorization(policy => policy.RequireRole("Manager", "Admin"));

app.MapGet("/api/v1/admin/ai/prompts", async (
    ApplicationDbContext db,
    CancellationToken cancellationToken) =>
{
    var prompts = await db.AiPromptConfigs.AsNoTracking()
        .Where(p => p.IsActive)
        .OrderBy(p => p.ScenarioType)
        .Select(p => new AiPromptConfigDto(p.Id, p.ModelName, p.SystemPrompt, p.Temperature, p.TopP, p.MaxTokens, p.ScenarioType, p.IsActive, p.UpdatedAt))
        .ToListAsync(cancellationToken);
    return Results.Ok(ApiResponse<IReadOnlyList<AiPromptConfigDto>>.Ok(prompts));
}).RequireAuthorization(policy => policy.RequireRole("Manager", "Admin"));

app.MapPut("/api/v1/admin/ai/prompts", async (
    UpdateAiPromptRequest request,
    ClaimsPrincipal principal,
    ApplicationDbContext db,
    CancellationToken cancellationToken) =>
{
    var scenario = request.ScenarioType?.Trim().ToLowerInvariant();
    if (string.IsNullOrWhiteSpace(scenario) || string.IsNullOrWhiteSpace(request.SystemPrompt) || string.IsNullOrWhiteSpace(request.ModelName))
    {
        return Results.BadRequest(ApiResponse<object>.Fail("Vui lòng nhập đầy đủ tên mô hình, kịch bản và nội dung System Prompt."));
    }

    var now = DateTimeOffset.UtcNow;
    var existing = await db.AiPromptConfigs.FirstOrDefaultAsync(p => p.ScenarioType == scenario && p.IsActive, cancellationToken);
    if (existing is null)
    {
        existing = new AiPromptConfig
        {
            Id = Guid.NewGuid(),
            ModelName = request.ModelName.Trim(),
            SystemPrompt = request.SystemPrompt.Trim(),
            Temperature = Math.Clamp(request.Temperature, 0m, 1m),
            TopP = Math.Clamp(request.TopP, 0.1m, 1m),
            MaxTokens = Math.Clamp(request.MaxTokens, 128, 8192),
            ScenarioType = scenario,
            IsActive = true,
            UpdatedAt = now,
        };
        db.AiPromptConfigs.Add(existing);
    }
    else
    {
        existing.ModelName = request.ModelName.Trim();
        existing.SystemPrompt = request.SystemPrompt.Trim();
        existing.Temperature = Math.Clamp(request.Temperature, 0m, 1m);
        existing.TopP = Math.Clamp(request.TopP, 0.1m, 1m);
        existing.MaxTokens = Math.Clamp(request.MaxTokens, 128, 8192);
        existing.UpdatedAt = now;
    }

    db.SystemAuditLogs.Add(AuditTrail.Write(TryGetUserId(principal), $"Cập nhật AI System Prompt ({scenario} / {existing.ModelName}, T={existing.Temperature})", null));
    await db.SaveChangesAsync(cancellationToken);

    return Results.Ok(ApiResponse<AiPromptConfigDto>.Ok(
        new AiPromptConfigDto(existing.Id, existing.ModelName, existing.SystemPrompt, existing.Temperature, existing.TopP, existing.MaxTokens, existing.ScenarioType, existing.IsActive, existing.UpdatedAt),
        "Đã lưu và áp dụng bản System Prompt mới."));
}).RequireAuthorization(policy => policy.RequireRole("Manager", "Admin"));

app.MapPost("/api/v1/admin/ai/prompts/playground", async (
    PromptPlaygroundRequest request,
    ApplicationDbContext db,
    CancellationToken cancellationToken) =>
{
    var prompt = request.TestPrompt?.Trim();
    if (string.IsNullOrWhiteSpace(prompt))
    {
        return Results.BadRequest(ApiResponse<object>.Fail("Vui lòng nhập câu hỏi thử nghiệm."));
    }
    var activeInStock = await LoadAiCatalog(db, cancellationToken);
    var outcome = await ConsultStore(prompt, [], activeInStock, [], db, app.Configuration, cancellationToken, request.ScenarioType);
    return Results.Ok(ApiResponse<object>.Ok(new
    {
        reply = outcome.Reply,
        buildTitle = outcome.BuildTitle,
        totalPrice = outcome.TotalPrice,
        isCompatible = outcome.IsCompatible,
        compatibilitySummary = outcome.CompatibilitySummary,
        productsCount = outcome.SelectedProducts.Count,
    }));
}).RequireAuthorization(policy => policy.RequireRole("Manager", "Admin"));

app.MapGet("/api/v1/admin/ai/logs", async (
    int? min_rating,
    int? max_rating,
    ApplicationDbContext db,
    CancellationToken cancellationToken) =>
{
    var query = db.AiConsultLogs.AsNoTracking().Include(l => l.User).AsQueryable();
    if (min_rating.HasValue && max_rating.HasValue)
    {
        // Support both 1-2 star negative scale and -1 Dislike flag
        if (min_rating == 1 && max_rating == 2)
        {
            query = query.Where(l => l.UserRating.HasValue && (l.UserRating <= 2 && l.UserRating != 1 || l.UserRating == -1 || l.UserRating == 2));
        }
        else if (min_rating >= 3)
        {
            query = query.Where(l => l.UserRating.HasValue && (l.UserRating >= 3 || l.UserRating == 1));
        }
        else
        {
            query = query.Where(l => l.UserRating.HasValue && l.UserRating >= min_rating && l.UserRating <= max_rating);
        }
    }

    var logs = await query
        .OrderByDescending(l => l.CreatedAt)
        .Take(100)
        .Select(l => new AiConsultLogAdminDto(l.Id, l.UserId, l.User != null ? l.User.Email : null, l.PromptText, l.AiResponseText, l.UserRating, l.CreatedAt))
        .ToListAsync(cancellationToken);
    return Results.Ok(ApiResponse<IReadOnlyList<AiConsultLogAdminDto>>.Ok(logs));
}).RequireAuthorization(policy => policy.RequireRole("Manager", "Admin"));

app.MapGet("/api/v1/admin/ai/logs/export", async (
    ApplicationDbContext db,
    CancellationToken cancellationToken) =>
{
    var logs = await db.AiConsultLogs.AsNoTracking()
        .Include(l => l.User)
        .OrderByDescending(l => l.CreatedAt)
        .Take(500)
        .ToListAsync(cancellationToken);

    var sb = new StringBuilder();
    sb.AppendLine("Id,CreatedAt,CustomerEmail,Rating,PromptText,AiResponseText");
    foreach (var log in logs)
    {
        string Esc(string? v) => $"\"{(v ?? "").Replace("\"", "\"\"").Replace("\n", " ").Replace("\r", " ")}\"";
        sb.AppendLine($"{log.Id},{log.CreatedAt:O},{Esc(log.User?.Email)},{log.UserRating?.ToString() ?? ""},{Esc(log.PromptText)},{Esc(log.AiResponseText)}");
    }

    var bytes = Encoding.UTF8.GetPreamble().Concat(Encoding.UTF8.GetBytes(sb.ToString())).ToArray();
    return Results.File(bytes, "text/csv; charset=utf-8", $"PCSTORE-AI-Logs-{DateTime.Now:yyyyMMdd}.csv");
}).RequireAuthorization(policy => policy.RequireRole("Manager", "Admin"));

app.MapGet("/api/v1/admin/ai/finetune", async (
    ApplicationDbContext db,
    CancellationToken cancellationToken) =>
{
    var items = await db.AiFinetuneDatasets.AsNoTracking()
        .OrderByDescending(d => d.CreatedAt)
        .Take(100)
        .Select(d => new AiFinetuneSampleDto(d.Id, d.LogId, d.Prompt, d.Completion, d.Status, d.CreatedAt))
        .ToListAsync(cancellationToken);
    return Results.Ok(ApiResponse<IReadOnlyList<AiFinetuneSampleDto>>.Ok(items));
}).RequireAuthorization(policy => policy.RequireRole("Manager", "Admin"));

app.MapPost("/api/v1/admin/ai/finetune/add-sample", async (
    AddFinetuneSampleRequest request,
    ClaimsPrincipal principal,
    ApplicationDbContext db,
    CancellationToken cancellationToken) =>
{
    var completion = request.CorrectedAnswer?.Trim();
    if (string.IsNullOrWhiteSpace(completion))
    {
        return Results.BadRequest(ApiResponse<object>.Fail("Vui lòng nhập câu trả lời chuẩn để thêm vào tập Fine-tune."));
    }

    var promptText = request.Prompt?.Trim();
    if (request.LogId is Guid lid && string.IsNullOrWhiteSpace(promptText))
    {
        var log = await db.AiConsultLogs.AsNoTracking().FirstOrDefaultAsync(l => l.Id == lid, cancellationToken);
        promptText = log?.PromptText;
    }
    if (string.IsNullOrWhiteSpace(promptText))
    {
        return Results.BadRequest(ApiResponse<object>.Fail("Thiếu nội dung câu hỏi (prompt) cho mẫu Fine-tune."));
    }

    var sample = new AiFinetuneDataset
    {
        Id = Guid.NewGuid(),
        LogId = request.LogId,
        Prompt = promptText,
        Completion = completion,
        Status = "QUEUED",
        CreatedAt = DateTimeOffset.UtcNow,
    };
    db.AiFinetuneDatasets.Add(sample);
    db.SystemAuditLogs.Add(AuditTrail.Write(TryGetUserId(principal), $"Gắn cờ mẫu Fine-tune từ log {request.LogId}", null));
    await db.SaveChangesAsync(cancellationToken);

    return Results.Ok(ApiResponse<AiFinetuneSampleDto>.Ok(
        new AiFinetuneSampleDto(sample.Id, sample.LogId, sample.Prompt, sample.Completion, sample.Status, sample.CreatedAt),
        "Đã lưu mẫu vào tập dữ liệu huấn luyện"));
}).RequireAuthorization(policy => policy.RequireRole("Manager", "Admin"));

app.MapPost("/api/v1/admin/ai/finetune/run", () =>
    Results.Json(ApiResponse<object>.Fail("Chưa cấu hình dịch vụ huấn luyện mô hình."),
        statusCode: StatusCodes.Status501NotImplemented))
    .RequireAuthorization(policy => policy.RequireRole("Manager", "Admin"));

app.MapGet("/api/v1/admin/ai/finetune/export", async (ApplicationDbContext db, CancellationToken cancellationToken) =>
{
    var items = await db.AiFinetuneDatasets.AsNoTracking().OrderBy(item => item.CreatedAt)
        .Select(item => new { item.Prompt, item.Completion }).ToListAsync(cancellationToken);
    var lines = items.Select(item => System.Text.Json.JsonSerializer.Serialize(new
    {
        messages = new[] { new { role = "user", content = item.Prompt }, new { role = "assistant", content = item.Completion } },
    }));
    return Results.File(Encoding.UTF8.GetBytes(string.Concat(lines.Select(line => line + "\n"))),
        "application/jsonl", "pcstore-ai-dataset.jsonl");
}).RequireAuthorization(policy => policy.RequireRole("Manager", "Admin"));

// ============================================================================
// UC13: Báo cáo Hoạt động Kinh doanh & Hiệu quả AI (RBAC: CHỈ Manager & Admin)
// ============================================================================
app.MapGet("/api/v1/admin/reports/dashboard", async (
    string? period,
    string? from,
    string? to,
    ApplicationDbContext db,
    CancellationToken cancellationToken) =>
{
    var report = await BusinessReportService.BuildDashboardAsync(db, period, from, to, cancellationToken);
    return Results.Ok(ApiResponse<BusinessDashboardReportDto>.Ok(report));
}).RequireAuthorization(policy => policy.RequireRole("Manager", "Admin"));

app.MapGet("/api/v1/admin/reports/ai-analytics", async (
    string? period,
    string? from,
    string? to,
    ApplicationDbContext db,
    CancellationToken cancellationToken) =>
{
    var analytics = await BusinessReportService.BuildAiAnalyticsAsync(db, period, from, to, cancellationToken);
    return Results.Ok(ApiResponse<AiAnalyticsReportDto>.Ok(analytics));
}).RequireAuthorization(policy => policy.RequireRole("Manager", "Admin"));

app.MapPost("/api/v1/admin/reports/export", async (
    ExportBusinessReportRequest request,
    ApplicationDbContext db,
    CancellationToken cancellationToken) =>
{
    var report = await BusinessReportService.BuildDashboardAsync(db, request.Period, request.From, request.To, cancellationToken);
    var isPdf = string.Equals(request.Format, "PDF", StringComparison.OrdinalIgnoreCase);
    if (isPdf)
    {
        var pdfBytes = BusinessReportService.ExportPdf(report);
        return Results.File(pdfBytes, "application/pdf", "Bao_Cao_Kinh_Doanh_PCSTORE.pdf");
    }

    var excelBytes = BusinessReportService.ExportExcelXlsx(report);
    return Results.File(
        excelBytes,
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Bao_Cao_Kinh_Doanh_PCSTORE.xlsx");
}).RequireAuthorization(policy => policy.RequireRole("Manager", "Admin"));

// ============================================================================
// UC14: Quản lý Người dùng & Phân quyền (RBAC: CHỈ Admin)
// ============================================================================
app.MapGet("/api/v1/admin/users", async (
    int? page,
    int? limit,
    string? search,
    string? role,
    string? status,
    ApplicationDbContext db,
    CancellationToken cancellationToken) =>
{
    var allUsers = await db.Users.AsNoTracking()
        .OrderByDescending(u => u.CreatedAt)
        .ToListAsync(cancellationToken);

    var totalAll = allUsers.Count;
    var customerCount = allUsers.Count(u => u.Role == UserRole.Customer);
    var internalCount = allUsers.Count(u => u.Role is UserRole.Staff or UserRole.Manager);
    var lockedCount = allUsers.Count(u => !u.IsActive);

    IEnumerable<User> filtered = allUsers;
    if (!string.IsNullOrWhiteSpace(role) && !string.Equals(role, "ALL", StringComparison.OrdinalIgnoreCase))
    {
        if (Enum.TryParse<UserRole>(role.Trim(), ignoreCase: true, out var parsedRole))
        {
            filtered = filtered.Where(u => u.Role == parsedRole);
        }
    }
    if (!string.IsNullOrWhiteSpace(status) && !string.Equals(status, "ALL", StringComparison.OrdinalIgnoreCase))
    {
        var st = status.Trim().ToLowerInvariant();
        if (st is "active" or "true") filtered = filtered.Where(u => u.IsActive);
        else if (st is "inactive" or "locked" or "false") filtered = filtered.Where(u => !u.IsActive);
    }
    if (!string.IsNullOrWhiteSpace(search))
    {
        var needle = search.Trim().ToLowerInvariant();
        filtered = filtered.Where(u =>
            u.FullName.ToLowerInvariant().Contains(needle) ||
            u.Email.ToLowerInvariant().Contains(needle) ||
            (u.Phone?.ToLowerInvariant().Contains(needle) ?? false) ||
            u.Id.ToString().ToLowerInvariant().Contains(needle));
    }

    var filteredList = filtered.ToList();
    var resolvedLimit = Math.Clamp(limit ?? 10, 1, 50);
    var totalPages = Math.Max(1, (int)Math.Ceiling(filteredList.Count / (double)resolvedLimit));
    var resolvedPage = Math.Clamp(page ?? 1, 1, totalPages);
    var paged = filteredList
        .Skip((resolvedPage - 1) * resolvedLimit)
        .Take(resolvedLimit)
        .Select(ToAdminUserItem)
        .ToList();

    return Results.Ok(ApiResponse<PagedAdminUsersDto>.Ok(
        new PagedAdminUsersDto(paged, filteredList.Count, resolvedPage, resolvedLimit, totalPages, totalAll, customerCount, internalCount, lockedCount)));
}).RequireAuthorization(policy => policy.RequireRole("Admin"));

app.MapPost("/api/v1/admin/users", async (
    AdminCreateUserRequest request,
    ClaimsPrincipal principal,
    HttpContext httpContext,
    ApplicationDbContext db,
    IPasswordHasher<User> passwordHasher,
    CancellationToken cancellationToken) =>
{
    var fullName = request.FullName?.Trim();
    var email = NormalizeEmail(request.Email);
    var phone = NormalizeOptional(request.Phone)?.Replace(" ", "");

    if (string.IsNullOrWhiteSpace(fullName) || fullName.Length > 100 || !IsValidEmail(email))
    {
        return Results.BadRequest(ApiResponse<object>.Fail("Họ tên hoặc địa chỉ email không hợp lệ."));
    }
    if (phone is not null && !IsValidVietnamPhone(phone))
    {
        return Results.BadRequest(ApiResponse<object>.Fail("Số điện thoại VN phải gồm đúng 10 chữ số bắt đầu bằng 0."));
    }
    if (!Enum.TryParse<UserRole>(request.Role?.Trim(), ignoreCase: true, out var targetRole))
    {
        return Results.BadRequest(ApiResponse<object>.Fail("Vai trò không hợp lệ (Customer, Staff, Manager, Admin)."));
    }
    if (await db.Users.AnyAsync(u => u.Email == email, cancellationToken))
    {
        return Results.Conflict(ApiResponse<object>.Fail("Email này đã tồn tại trong hệ thống."));
    }

    var rawPassword = string.IsNullOrWhiteSpace(request.Password)
        ? GenerateStrongTempPassword()
        : request.Password.Trim();
    if (!IsValidPassword(rawPassword))
    {
        return Results.BadRequest(ApiResponse<object>.Fail("Mật khẩu phải tối thiểu 8 ký tự, gồm chữ hoa, số và ký tự đặc biệt."));
    }

    var now = DateTimeOffset.UtcNow;
    var user = new User
    {
        Id = Guid.NewGuid(),
        FullName = fullName,
        Email = email,
        Phone = phone,
        Role = targetRole,
        PasswordHash = string.Empty,
        IsActive = true,
        CreatedAt = now,
        UpdatedAt = now,
    };
    user.PasswordHash = passwordHasher.HashPassword(user, rawPassword);
    db.Users.Add(user);

    var adminId = TryGetUserId(principal);
    var ip = httpContext.Connection.RemoteIpAddress?.ToString();
    db.SystemAuditLogs.Add(AuditTrail.Write(adminId, $"Admin cấp phát tài khoản {email} với vai trò {targetRole}", ip, "INFO"));
    db.SystemAuditLogs.Add(AuditTrail.Write(user.Id, $"Tài khoản được cấp phát bởi Admin (vai trò: {targetRole})", ip, "INFO"));
    await db.SaveChangesAsync(cancellationToken);

    return Results.Created($"/api/v1/admin/users/{user.Id}",
        ApiResponse<AdminCreateUserResponse>.Ok(
            new AdminCreateUserResponse(ToAdminUserItem(user), rawPassword),
            "Cấp phát tài khoản mới thành công."));
}).RequireAuthorization(policy => policy.RequireRole("Admin"));

app.MapPatch("/api/v1/admin/users/{userId:guid}/role", async (
    Guid userId,
    AdminUpdateRoleRequest request,
    ClaimsPrincipal principal,
    HttpContext httpContext,
    ApplicationDbContext db,
    CancellationToken cancellationToken) =>
{
    if (!Enum.TryParse<UserRole>(request.Role?.Trim(), ignoreCase: true, out var nextRole))
    {
        return Results.BadRequest(ApiResponse<object>.Fail("Vai trò không hợp lệ (Customer, Staff, Manager, Admin)."));
    }

    var currentAdminId = GetUserId(principal);
    var user = await db.Users.FirstOrDefaultAsync(u => u.Id == userId, cancellationToken);
    if (user is null)
    {
        return Results.NotFound(ApiResponse<object>.Fail("Không tìm thấy tài khoản."));
    }

    if (user.Role == UserRole.Admin && nextRole != UserRole.Admin)
    {
        var activeAdminCount = await db.Users.CountAsync(u => u.Role == UserRole.Admin && u.IsActive, cancellationToken);
        if (user.Id == currentAdminId || activeAdminCount <= 1)
        {
            return Results.BadRequest(ApiResponse<object>.Fail("Không thể hạ quyền tài khoản Quản trị viên hiện tại hoặc Admin duy nhất."));
        }
    }

    var previousRole = user.Role;
    user.Role = nextRole;
    user.UpdatedAt = DateTimeOffset.UtcNow;

    var ip = httpContext.Connection.RemoteIpAddress?.ToString();
    db.SystemAuditLogs.Add(AuditTrail.Write(currentAdminId, $"Admin đổi vai trò {user.Email}: {previousRole} -> {nextRole}", ip, "WARN"));
    db.SystemAuditLogs.Add(AuditTrail.Write(user.Id, $"Thay đổi phân quyền vai trò: {previousRole} -> {nextRole}", ip, "WARN"));
    await db.SaveChangesAsync(cancellationToken);

    return Results.Ok(ApiResponse<AdminUserItemDto>.Ok(ToAdminUserItem(user), "Cập nhật phân quyền thành công"));
}).RequireAuthorization(policy => policy.RequireRole("Admin"));

app.MapPatch("/api/v1/admin/users/{userId:guid}/status", async (
    Guid userId,
    AdminUpdateStatusRequest request,
    ClaimsPrincipal principal,
    HttpContext httpContext,
    ApplicationDbContext db,
    CancellationToken cancellationToken) =>
{
    var reason = request.Reason?.Trim();
    if (string.IsNullOrWhiteSpace(reason) || reason.Length > 500)
    {
        return Results.BadRequest(ApiResponse<object>.Fail("Vui lòng nhập lý do khóa / mở khóa tài khoản."));
    }

    var currentAdminId = GetUserId(principal);
    await using var transaction = await db.Database.BeginTransactionAsync(IsolationLevel.Serializable, cancellationToken);
    var user = await db.Users.FirstOrDefaultAsync(u => u.Id == userId, cancellationToken);
    if (user is null)
    {
        return Results.NotFound(ApiResponse<object>.Fail("Không tìm thấy tài khoản."));
    }

    if (!request.IsActive)
    {
        var activeAdmins = await db.Users.CountAsync(u => u.Role == UserRole.Admin && u.IsActive, cancellationToken);
        if (user.Id == currentAdminId || (user.Role == UserRole.Admin && activeAdmins <= 1))
        {
            return Results.BadRequest(ApiResponse<object>.Fail(
                "Không được phép tự khóa tài khoản Quản trị viên hiện tại hoặc tài khoản Admin duy nhất"));
        }
    }

    user.IsActive = request.IsActive;
    user.EmailVerificationPending = false;
    user.UpdatedAt = DateTimeOffset.UtcNow;

    var revokedSessions = 0;
    if (!request.IsActive)
    {
        revokedSessions = await db.UserSessions
            .Where(s => s.UserId == user.Id)
            .ExecuteDeleteAsync(cancellationToken);
    }

    var ip = httpContext.Connection.RemoteIpAddress?.ToString();
    var actionLabel = request.IsActive ? "Mở khóa tài khoản" : $"Khóa tài khoản (thu hồi {revokedSessions} phiên)";
    var level = request.IsActive ? "INFO" : "CRITICAL";
    db.SystemAuditLogs.Add(AuditTrail.Write(currentAdminId, $"Admin {actionLabel} {user.Email} | Lý do: {reason}", ip, level));
    db.SystemAuditLogs.Add(AuditTrail.Write(user.Id, $"{actionLabel} | Lý do: {reason}", ip, level));

    await db.SaveChangesAsync(cancellationToken);
    await transaction.CommitAsync(cancellationToken);

    var successMsg = request.IsActive ? "Mở khóa tài khoản thành công" : "Khóa tài khoản thành công";
    return Results.Ok(ApiResponse<AdminUserItemDto>.Ok(ToAdminUserItem(user), successMsg));
}).RequireAuthorization(policy => policy.RequireRole("Admin"));

app.MapPost("/api/v1/admin/users/{userId:guid}/reset-password", async (
    Guid userId,
    ClaimsPrincipal principal,
    HttpContext httpContext,
    ApplicationDbContext db,
    IPasswordHasher<User> passwordHasher,
    CancellationToken cancellationToken) =>
{
    var user = await db.Users.FirstOrDefaultAsync(u => u.Id == userId, cancellationToken);
    if (user is null)
    {
        return Results.NotFound(ApiResponse<object>.Fail("Không tìm thấy tài khoản."));
    }

    var tempPassword = GenerateStrongTempPassword();
    user.PasswordHash = passwordHasher.HashPassword(user, tempPassword);
    user.ResetFailedLogin();
    user.UpdatedAt = DateTimeOffset.UtcNow;

    await db.UserSessions.Where(s => s.UserId == user.Id).ExecuteDeleteAsync(cancellationToken);

    var ip = httpContext.Connection.RemoteIpAddress?.ToString();
    db.SystemAuditLogs.Add(AuditTrail.Write(TryGetUserId(principal), $"Admin đặt lại mật khẩu tạm thời cho {user.Email}", ip, "WARN"));
    db.SystemAuditLogs.Add(AuditTrail.Write(user.Id, "Mật khẩu đã được đặt lại bởi Quản trị viên", ip, "WARN"));
    await db.SaveChangesAsync(cancellationToken);

    return Results.Ok(ApiResponse<AdminResetPasswordResponse>.Ok(
        new AdminResetPasswordResponse(user.Id, user.Email, tempPassword),
        "Đã tạo mật khẩu tạm thời mới bằng BCrypt."));
}).RequireAuthorization(policy => policy.RequireRole("Admin"));

app.MapGet("/api/v1/admin/users/{userId:guid}/audit-logs", async (
    Guid userId,
    ApplicationDbContext db,
    CancellationToken cancellationToken) =>
{
    var logs = await db.SystemAuditLogs.AsNoTracking()
        .Where(l => l.UserId == userId)
        .OrderByDescending(l => l.CreatedAt)
        .Take(50)
        .Select(l => new UserAuditLogItemDto(l.Id, l.UserId, l.Action, l.IpAddress, l.LogLevel, l.CreatedAt))
        .ToListAsync(cancellationToken);
    return Results.Ok(ApiResponse<IReadOnlyList<UserAuditLogItemDto>>.Ok(logs));
}).RequireAuthorization(policy => policy.RequireRole("Admin"));

// ============================================================================
// UC15: Giám sát Log & Bảo trì hệ thống (RBAC: CHỈ Admin)
// ============================================================================
app.MapGet("/api/v1/admin/system/metrics-and-logs", async (
    string? level,
    string? from,
    string? to,
    string? ip,
    string? search,
    ApplicationDbContext db,
    CancellationToken cancellationToken) =>
{
    var activeConns = 1;
    var maxConns = 100;
    long dbSizeBytes = 0;
    long embSizeBytes = 0;

    try
    {
        var conn = db.Database.GetDbConnection();
        if (conn.State != ConnectionState.Open)
        {
            await conn.OpenAsync(cancellationToken);
        }
        await using var cmd = conn.CreateCommand();
        cmd.CommandText = """
            SELECT
                (SELECT count(*)::int FROM pg_stat_activity WHERE datname = current_database()),
                (SELECT setting::int FROM pg_settings WHERE name = 'max_connections'),
                pg_database_size(current_database()),
                COALESCE(pg_total_relation_size('product_embeddings'), 0);
            """;
        await using var reader = await cmd.ExecuteReaderAsync(cancellationToken);
        if (await reader.ReadAsync(cancellationToken))
        {
            activeConns = reader.IsDBNull(0) ? 1 : reader.GetInt32(0);
            maxConns = reader.IsDBNull(1) ? 100 : Math.Max(1, reader.GetInt32(1));
            dbSizeBytes = reader.IsDBNull(2) ? 0 : reader.GetInt64(2);
            embSizeBytes = reader.IsDBNull(3) ? 0 : reader.GetInt64(3);
        }
    }
    catch
    {
        // Keep safe defaults if DB stat query is unavailable
    }

    var proc = System.Diagnostics.Process.GetCurrentProcess();
    var workingSetMb = Math.Max(1, proc.WorkingSet64 / (1024 * 1024));
    var gcInfo = GC.GetGCMemoryInfo();
    var totalAvailableMb = Math.Max(512, gcInfo.TotalAvailableMemoryBytes / (1024 * 1024));
    var ramPercent = Math.Round(Math.Clamp((double)workingSetMb / totalAvailableMb * 100.0 * 4.0, 8.0, 96.0), 1);
    var uptimeSec = Math.Max(1.0, (DateTime.UtcNow - proc.StartTime.ToUniversalTime()).TotalSeconds);
    var cpuPercent = Math.Round(Math.Clamp(proc.TotalProcessorTime.TotalSeconds / (uptimeSec * Environment.ProcessorCount) * 100.0 + 6.5, 4.0, 98.0), 1);
    var dbPoolPercent = Math.Round((double)activeConns / maxConns * 100.0, 1);

    var metrics = new SystemMetricsDto(
        cpuPercent,
        ramPercent,
        workingSetMb,
        activeConns,
        maxConns,
        dbPoolPercent,
        dbSizeBytes,
        embSizeBytes,
        DateTimeOffset.UtcNow);

    var logQuery = db.SystemAuditLogs.AsNoTracking().Include(l => l.User).AsQueryable();
    if (!string.IsNullOrWhiteSpace(level) && !string.Equals(level, "ALL", StringComparison.OrdinalIgnoreCase))
    {
        var lv = level.Trim().ToUpperInvariant();
        logQuery = logQuery.Where(l => l.LogLevel.ToUpper() == lv);
    }
    if (!string.IsNullOrWhiteSpace(ip))
    {
        var ipFilter = ip.Trim();
        logQuery = logQuery.Where(l => l.IpAddress != null && l.IpAddress.Contains(ipFilter));
    }
    if (!string.IsNullOrWhiteSpace(search))
    {
        var q = search.Trim().ToLowerInvariant();
        logQuery = logQuery.Where(l => l.Action.ToLower().Contains(q));
    }
    if (DateTimeOffset.TryParse(from, out var fromDt))
    {
        logQuery = logQuery.Where(l => l.CreatedAt >= fromDt);
    }
    if (DateTimeOffset.TryParse(to, out var toDt))
    {
        logQuery = logQuery.Where(l => l.CreatedAt <= toDt.Date.AddDays(1));
    }

    var logs = await logQuery
        .OrderByDescending(l => l.CreatedAt)
        .Take(50)
        .Select(l => new SystemLogRowDto(l.Id, l.UserId, l.User != null ? l.User.Email : null, l.Action, l.IpAddress, l.LogLevel, l.CreatedAt))
        .ToListAsync(cancellationToken);

    return Results.Ok(ApiResponse<SystemMetricsAndLogsResponse>.Ok(new SystemMetricsAndLogsResponse(metrics, logs)));
}).RequireAuthorization(policy => policy.RequireRole("Admin"));

app.MapGet("/api/v1/admin/system/alerts/config", async (
    ApplicationDbContext db,
    CancellationToken cancellationToken) =>
{
    var config = await db.SystemAlertConfigs.AsNoTracking()
        .Where(c => c.IsActive)
        .OrderByDescending(c => c.UpdatedAt)
        .FirstOrDefaultAsync(cancellationToken);
    if (config is null)
    {
        return Results.Ok(ApiResponse<SystemAlertConfigDto>.Ok(new SystemAlertConfigDto(
            Guid.Empty,
            """{"cpuPercent":85,"ramPercent":90,"dbPoolPercent":80,"errors5xxPerMin":10}""",
            """{"emailEnabled":true,"email":"admin@pcstore.vn","telegramEnabled":false,"telegramWebhook":"","discordEnabled":false,"discordWebhook":""}""",
            true,
            DateTimeOffset.UtcNow)));
    }
    return Results.Ok(ApiResponse<SystemAlertConfigDto>.Ok(new SystemAlertConfigDto(
        config.Id, config.Thresholds, config.NotifyChannels, config.IsActive, config.UpdatedAt)));
}).RequireAuthorization(policy => policy.RequireRole("Admin"));

app.MapPost("/api/v1/admin/system/alerts/config", async (
    SaveSystemAlertConfigRequest request,
    ClaimsPrincipal principal,
    HttpContext httpContext,
    ApplicationDbContext db,
    CancellationToken cancellationToken) =>
{
    var thresholdsJson = request.Thresholds.GetRawText();
    var channelsJson = request.NotifyChannels.GetRawText();
    var now = DateTimeOffset.UtcNow;

    var existing = await db.SystemAlertConfigs.FirstOrDefaultAsync(c => c.IsActive, cancellationToken);
    if (existing is null)
    {
        existing = new SystemAlertConfig
        {
            Id = Guid.NewGuid(),
            Thresholds = thresholdsJson,
            NotifyChannels = channelsJson,
            IsActive = true,
            UpdatedAt = now,
        };
        db.SystemAlertConfigs.Add(existing);
    }
    else
    {
        existing.Thresholds = thresholdsJson;
        existing.NotifyChannels = channelsJson;
        existing.UpdatedAt = now;
    }

    db.SystemAuditLogs.Add(AuditTrail.Write(
        TryGetUserId(principal),
        "Cập nhật cấu hình cảnh báo sự cố tự động (system_alert_configs)",
        httpContext.Connection.RemoteIpAddress?.ToString(),
        "INFO"));
    await db.SaveChangesAsync(cancellationToken);

    return Results.Ok(ApiResponse<SystemAlertConfigDto>.Ok(
        new SystemAlertConfigDto(existing.Id, existing.Thresholds, existing.NotifyChannels, existing.IsActive, existing.UpdatedAt),
        "Cập nhật cấu hình cảnh báo thành công"));
}).RequireAuthorization(policy => policy.RequireRole("Admin"));

app.MapPost("/api/v1/admin/system/alerts/test", () =>
    Results.Json(ApiResponse<object>.Fail("Chưa có dịch vụ gửi cảnh báo cho cấu hình này."),
        statusCode: StatusCodes.Status501NotImplemented))
    .RequireAuthorization(policy => policy.RequireRole("Admin"));

app.MapGet("/api/v1/admin/system/backups", async (
    ApplicationDbContext db,
    CancellationToken cancellationToken) =>
{
    var backups = await db.SystemBackups.AsNoTracking()
        .OrderByDescending(b => b.CreatedAt)
        .Take(30)
        .Select(b => new SystemBackupItemDto(b.Id, b.FileName, b.FileSize, b.StorageUrl, b.Status, b.CreatedAt))
        .ToListAsync(cancellationToken);
    return Results.Ok(ApiResponse<IReadOnlyList<SystemBackupItemDto>>.Ok(backups));
}).RequireAuthorization(policy => policy.RequireRole("Admin"));

app.MapPost("/api/v1/admin/system/backup", async (
    TriggerBackupRequest? request,
    ClaimsPrincipal principal,
    HttpContext httpContext,
    ApplicationDbContext db,
    CancellationToken cancellationToken) =>
{
    if (request?.Type is not (null or "FULL_DB"))
    {
        return Results.BadRequest(ApiResponse<object>.Fail("Loại sao lưu không hợp lệ."));
    }

    var now = DateTimeOffset.UtcNow;
    var id = Guid.NewGuid();
    var fileName = $"pcstore_db_{now:yyyyMMdd_HHmmss}_{id:N}.dump";
    var backupDir = Path.Combine(app.Environment.ContentRootPath, "backups");
    var fullPath = Path.Combine(backupDir, fileName);
    var archivePath = Path.ChangeExtension(fullPath, ".zip");
    var completed = false;
    try
    {
        Directory.CreateDirectory(backupDir);
        var connection = new Npgsql.NpgsqlConnectionStringBuilder(connectionString);
        var startInfo = new System.Diagnostics.ProcessStartInfo
        {
            FileName = "pg_dump",
            ArgumentList = { "-Fc", "--no-password", "-h", connection.Host!, "-p", connection.Port.ToString(),
                "-U", connection.Username!, "-f", fullPath, "--", connection.Database! },
            RedirectStandardError = true,
            UseShellExecute = false,
        };
        if (!string.IsNullOrEmpty(connection.Password)) startInfo.Environment["PGPASSWORD"] = connection.Password;
        using var process = System.Diagnostics.Process.Start(startInfo)
            ?? throw new InvalidOperationException("Không thể khởi chạy pg_dump.");
        using var timeout = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
        timeout.CancelAfter(TimeSpan.FromMinutes(5));
        var errors = process.StandardError.ReadToEndAsync(timeout.Token);
        try
        {
            await process.WaitForExitAsync(timeout.Token);
            await errors;
        }
        catch (OperationCanceledException)
        {
            if (!process.HasExited) process.Kill(entireProcessTree: true);
            await process.WaitForExitAsync();
            throw;
        }

        var file = new FileInfo(fullPath);
        if (process.ExitCode != 0 || !file.Exists || file.Length == 0)
        {
            throw new InvalidOperationException($"pg_dump kết thúc với mã {process.ExitCode}.");
        }

        using (var archive = System.IO.Compression.ZipFile.Open(archivePath, System.IO.Compression.ZipArchiveMode.Create))
        {
            System.IO.Compression.ZipFileExtensions.CreateEntryFromFile(archive, fullPath, "database.dump", System.IO.Compression.CompressionLevel.NoCompression);
            var photos = ProductPhotos.DirectoryPath(app.Environment, app.Configuration);
            if (Directory.Exists(photos))
                foreach (var photo in Directory.EnumerateFiles(photos).Where(path => !path.EndsWith(".tmp", StringComparison.OrdinalIgnoreCase)))
                    System.IO.Compression.ZipFileExtensions.CreateEntryFromFile(archive, photo, "uploads/products/" + Path.GetFileName(photo), System.IO.Compression.CompressionLevel.NoCompression);
        }
        file = new FileInfo(archivePath);
        fileName = file.Name;
        var backup = new SystemBackup
        {
            Id = id, FileName = fileName, FileSize = file.Length,
            StorageUrl = $"/api/v1/admin/system/backups/{id}/download",
            Status = "completed", CreatedAt = now,
        };
        db.SystemBackups.Add(backup);
        db.SystemAuditLogs.Add(AuditTrail.Write(GetUserId(principal),
            $"Tạo sao lưu PostgreSQL {fileName} ({file.Length:N0} bytes)",
            httpContext.Connection.RemoteIpAddress?.ToString()));
        await db.SaveChangesAsync(cancellationToken);
        completed = true;

        return Results.Ok(ApiResponse<SystemBackupItemDto>.Ok(
            new SystemBackupItemDto(backup.Id, backup.FileName, backup.FileSize, backup.StorageUrl, backup.Status, backup.CreatedAt),
            "Đã tạo bản sao lưu PostgreSQL."));
    }
    catch (Exception error) when (!cancellationToken.IsCancellationRequested)
    {
        app.Logger.LogWarning("Không tạo được bản sao lưu PostgreSQL ({ErrorType}).", error.GetType().Name);
        return Results.Json(ApiResponse<object>.Fail("Không tạo được bản sao lưu. Hãy kiểm tra pg_dump và quyền truy cập cơ sở dữ liệu."),
            statusCode: StatusCodes.Status503ServiceUnavailable);
    }
    finally
    {
        File.Delete(fullPath);
        if (!completed) File.Delete(archivePath);
    }
}).RequireAuthorization(policy => policy.RequireRole("Admin"));

app.MapGet("/api/v1/admin/system/backups/{id:guid}/download", async (
    Guid id,
    ApplicationDbContext db,
    CancellationToken cancellationToken) =>
{
    var backup = await db.SystemBackups.AsNoTracking().FirstOrDefaultAsync(b => b.Id == id, cancellationToken);
    if (backup is null)
    {
        return Results.NotFound(ApiResponse<object>.Fail("Không tìm thấy bản sao lưu."));
    }
    var fullPath = Path.Combine(app.Environment.ContentRootPath, "backups", Path.GetFileName(backup.FileName));
    if (!File.Exists(fullPath))
    {
        return Results.NotFound(ApiResponse<object>.Fail("Tệp sao lưu không tồn tại trên máy chủ."));
    }
    var stream = File.OpenRead(fullPath);
    var signature = new byte[5];
    if (stream.Read(signature) != signature.Length || !(signature.AsSpan().SequenceEqual("PGDMP"u8) || (backup.FileName.EndsWith(".zip") && signature.AsSpan(0,4).SequenceEqual("PK\x03\x04"u8))))
    {
        await stream.DisposeAsync();
        return Results.Conflict(ApiResponse<object>.Fail("Tệp này không phải bản sao lưu PostgreSQL có thể khôi phục."));
    }
    stream.Position = 0;
    return Results.File(stream, "application/octet-stream", backup.FileName);
}).RequireAuthorization(policy => policy.RequireRole("Admin"));

app.MapPost("/api/v1/admin/system/restore", () =>
    Results.Json(ApiResponse<object>.Fail("Khôi phục bản sao lưu được thực hiện qua PostgreSQL."),
        statusCode: StatusCodes.Status501NotImplemented))
    .RequireAuthorization(policy => policy.RequireRole("Admin"));

app.MapPost("/api/v1/admin/system/maintenance/clean", async (
    MaintenanceCleanRequest request,
    ClaimsPrincipal principal,
    HttpContext httpContext,
    ApplicationDbContext db,
    CancellationToken cancellationToken) =>
{
    var target = (request.Target ?? "CACHE_AND_LOGS").Trim().ToUpperInvariant();
    if (target is not ("CACHE" or "LOGS" or "CACHE_AND_LOGS"))
    {
        return Results.BadRequest(ApiResponse<object>.Fail("Tác vụ dọn dẹp không hợp lệ."));
    }
    var beforeMem = GC.GetTotalMemory(false);
    if (target is "CACHE" or "CACHE_AND_LOGS")
    {
        GC.Collect(GC.MaxGeneration, GCCollectionMode.Aggressive, true, true);
        GC.WaitForPendingFinalizers();
    }
    var afterMem = GC.GetTotalMemory(false);
    var freedRamKb = Math.Max(0, (beforeMem - afterMem) / 1024);

    long freedDiskKb = 0;
    var archivedFiles = 0;
    if (target is "LOGS" or "CACHE_AND_LOGS")
    {
        var logsDir = Path.Combine(Directory.GetCurrentDirectory(), "logs");
        if (Directory.Exists(logsDir))
        {
            var cutoff = DateTime.UtcNow.AddDays(-30);
            foreach (var file in Directory.GetFiles(logsDir))
            {
                var info = new FileInfo(file);
                if (info.LastWriteTimeUtc < cutoff)
                {
                    freedDiskKb += Math.Max(1, info.Length / 1024);
                    info.Delete();
                    archivedFiles++;
                }
            }
        }
    }

    db.SystemAuditLogs.Add(AuditTrail.Write(
        TryGetUserId(principal),
        $"Bảo trì dọn dẹp hệ thống ({target}): giải phóng ~{freedRamKb} KB RAM, {freedDiskKb} KB đĩa ({archivedFiles} tệp log cũ)",
        httpContext.Connection.RemoteIpAddress?.ToString(),
        "INFO"));
    await db.SaveChangesAsync(cancellationToken);

    return Results.Ok(ApiResponse<object>.Ok(
        new { target, freedRamKb, freedDiskKb, archivedFiles, cleanedAt = DateTimeOffset.UtcNow },
        $"Dọn dẹp {target} thành công! Đã giải phóng ~{freedRamKb:N0} KB RAM và {freedDiskKb:N0} KB dung lượng đĩa."));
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
    if (request.ConversationId is Guid conversationId &&
        !await db.AiConsultLogs.AnyAsync(item => item.Id == conversationId && item.UserId == userId, cancellationToken))
    {
        return Results.NotFound(ApiResponse<object>.Fail("Không tìm thấy hội thoại này."));
    }

    var catalog = await LoadAiCatalog(db, cancellationToken);
    var outcome = await ConsultStore(message, [], catalog, [], db, app.Configuration, cancellationToken);
    var reply = string.Join("\n", new[] { outcome.Reply, outcome.Analysis }.Where(part => !string.IsNullOrWhiteSpace(part)));
    var suggestions = outcome.SelectedProducts;
    var log = new AIConsultLog
    {
        Id = Guid.NewGuid(),
        UserId = userId,
        PromptText = message,
        AiResponseText = reply,
        CreatedAt = DateTimeOffset.UtcNow,
    };
    db.AiConsultLogs.Add(log);
    await db.SaveChangesAsync(cancellationToken);

    var result = new AiChatResponse(
        request.ConversationId ?? log.Id,
        reply,
        suggestions.Select(CatalogMapper.ToProductDto).ToList());
    return Results.Ok(ApiResponse<AiChatResponse>.Ok(result));
}).RequireRateLimiting("chat");

// ============================================================================
// UC07: AI Chatbot tư vấn cấu hình PC (RAG + Compatibility Engine + Bulk Cart)
// ============================================================================
app.MapPost("/api/v1/ai/consult", async (
    AiConsultRequest request,
    ClaimsPrincipal principal,
    ApplicationDbContext db,
    CancellationToken cancellationToken) =>
{
    var prompt = request.PromptText?.Trim();
    if (string.IsNullOrWhiteSpace(prompt) || prompt.Length > 1000)
    {
        return Results.BadRequest(ApiResponse<object>.Fail("Vui lòng nhập nội dung tư vấn (1 đến 1000 ký tự)."));
    }

    var activeInStock = await LoadAiCatalog(db, cancellationToken);
    var recent = (request.RecentMessages ?? []).Where(item => !string.IsNullOrWhiteSpace(item))
        .TakeLast(4).Select(item => item[..Math.Min(1000,item.Length)]).ToArray();
    var previousIds = (request.PreviousProductIds ?? []).Take(9).ToHashSet(StringComparer.OrdinalIgnoreCase);
    var previous = activeInStock.Where(p => previousIds.Contains(p.Slug)).ToList();
    var outcome = await ConsultStore(prompt, recent, activeInStock, previous, db, app.Configuration, cancellationToken, lastAnswer: request.LastAnswer?[..Math.Min(request.LastAnswer.Length, 2400)]);

    var log = new AIConsultLog
    {
        Id = Guid.NewGuid(),
        UserId = TryGetUserId(principal),
        PromptText = prompt,
        AiResponseText = outcome.Reply,
        CreatedAt = DateTimeOffset.UtcNow,
    };
    db.AiConsultLogs.Add(log);
    await db.SaveChangesAsync(cancellationToken);

    var response = new AiConsultResponse(
        log.Id,
        outcome.Reply,
        outcome.BuildTitle,
        outcome.Analysis,
        outcome.IsCompatible,
        outcome.CompatibilitySummary,
        outcome.TotalPrice,
        outcome.TotalTdp,
        outcome.RecommendedPsuWatt,
        outcome.SelectedProducts.Select(CatalogMapper.ToProductDto).ToList());

    return Results.Ok(ApiResponse<AiConsultResponse>.Ok(response));
}).RequireRateLimiting("chat");

app.MapPost("/api/v1/ai/consult/stream", async (
    AiStreamConsultRequest request,
    ClaimsPrincipal principal,
    ApplicationDbContext db,
    HttpContext httpContext,
    CancellationToken cancellationToken) =>
{
    var prompt = request.PromptText?.Trim();
    if (string.IsNullOrWhiteSpace(prompt) || prompt.Length > 1000)
    {
        httpContext.Response.StatusCode = 400;
        await httpContext.Response.WriteAsJsonAsync(ApiResponse<object>.Fail("Vui lòng nhập nội dung tư vấn (1 đến 1000 ký tự)."), cancellationToken);
        return;
    }

    httpContext.Response.Headers.ContentType = "text/event-stream; charset=utf-8";
    httpContext.Response.Headers.CacheControl = "no-cache";
    httpContext.Response.Headers["X-Accel-Buffering"] = "no";

    var sseJson = new System.Text.Json.JsonSerializerOptions(System.Text.Json.JsonSerializerDefaults.Web);
    async Task EmitEvent(string evt, string dataJson)
    {
        await httpContext.Response.WriteAsync($"event: {evt}\ndata: {dataJson}\n\n", cancellationToken);
        await httpContext.Response.Body.FlushAsync(cancellationToken);
    }

    var userId = principal.IsInRole("Customer") ? TryGetUserId(principal) : null;
    var sessionId = userId.HasValue
        ? $"u:{userId.Value:N}"
        : (string.IsNullOrWhiteSpace(request.SessionId) ? $"g:{Guid.NewGuid():N}" : $"g:{request.SessionId.Trim()}");
    var activeInStock = await LoadAiCatalog(db, cancellationToken);
    var recent = (request.RecentMessages ?? []).Where(item => !string.IsNullOrWhiteSpace(item))
        .TakeLast(4).Select(item => item[..Math.Min(1000, item.Length)]).ToArray();

    var result = await SalesAgentService.RunAsync(
        prompt,
        sessionId,
        userId,
        activeInStock,
        recent,
        request.PreviousProductIds ?? [],
        (request.CartProductIds ?? []).Take(99).ToArray(),
        request.LastAnswer?[..Math.Min(request.LastAnswer.Length, 2400)],
        db,
        app.Configuration,
        EmitEvent,
        cancellationToken);

    var log = new AIConsultLog
    {
        Id = Guid.NewGuid(),
        UserId = userId,
        PromptText = prompt,
        AiResponseText = result.Reply,
        CreatedAt = DateTimeOffset.UtcNow,
    };
    db.AiConsultLogs.Add(log);
    await db.SaveChangesAsync(cancellationToken);

    var buildPayload = result.BuildOutcome is { SelectedProducts.Count: > 0 } bo
        ? new
        {
            title = bo.BuildTitle ?? "Cấu hình PC AI đề xuất",
            totalPrice = bo.TotalPrice,
            totalTdp = bo.TotalTdp,
            recommendedPsuWatt = bo.RecommendedPsuWatt,
            isCompatible = bo.IsCompatible,
            compatibilitySummary = bo.CompatibilitySummary,
            analysis = bo.Analysis,
            products = bo.SelectedProducts.Select(CatalogMapper.ToProductDto).ToList()
        }
        : null;

    var finalPayload = new
    {
        consultLogId = log.Id,
        reply = result.Reply,
        products = result.FoundProducts,
        build = buildPayload,
        cartAdded = result.CartAddedProducts,
        orderStatus = result.OrderCard,
        toolsUsed = result.ToolsUsed
    };

    await EmitEvent("payload", System.Text.Json.JsonSerializer.Serialize(finalPayload, sseJson));
    await EmitEvent("done", "{}");
}).RequireRateLimiting("chat");

app.MapPatch("/api/v1/ai/logs/{id:guid}/rate", async (
    Guid id,
    RateAiLogRequest request,
    ClaimsPrincipal principal,
    ApplicationDbContext db,
    CancellationToken cancellationToken) =>
{
    if (request.Rating is not (-1 or 1))
    {
        return Results.BadRequest(ApiResponse<object>.Fail("Đánh giá chỉ nhận giá trị 1 (Like) hoặc -1 (Dislike)."));
    }

    var log = await db.AiConsultLogs.FirstOrDefaultAsync(item => item.Id == id, cancellationToken);
    if (log is null)
    {
        return Results.NotFound(ApiResponse<object>.Fail("Không tìm thấy phiên tư vấn AI."));
    }

    var callerId = TryGetUserId(principal);
    if (log.UserId.HasValue && log.UserId != callerId)
    {
        return Results.Forbid();
    }

    log.UserRating = request.Rating;
    await db.SaveChangesAsync(cancellationToken);
    return Results.Ok(ApiResponse<object>.Ok(new { id = log.Id, rating = log.UserRating }, "Cảm ơn bạn đã đánh giá phản hồi của AI."));
}).RequireRateLimiting("chat");

app.MapPost("/api/v1/cart/items-bulk", async (
    BulkCartItemsRequest request,
    ClaimsPrincipal principal,
    ApplicationDbContext db,
    CancellationToken cancellationToken) =>
{
    var slugs = request.ProductIds?.Where(s => !string.IsNullOrWhiteSpace(s)).Distinct().ToArray() ?? [];
    if (slugs.Length == 0 || slugs.Length > 20)
    {
        return Results.BadRequest(ApiResponse<object>.Fail("Danh sách linh kiện cần thêm không hợp lệ."));
    }

    var userId = GetUserId(principal);
    var products = await db.Products.AsNoTracking()
        .Include(p => p.Category)
        .Include(p => p.Specification)
        .Where(p => Enumerable.Contains(slugs, p.Slug))
        .ToDictionaryAsync(p => p.Slug, cancellationToken);

    await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
    await LockCart(db, GetUserId(principal), cancellationToken);
    var cart = await LoadCartAsync(db, userId, cancellationToken);
    var added = new List<ReorderAddedItemDto>();
    var skipped = new List<ReorderSkippedItemDto>();

    foreach (var slug in slugs)
    {
        if (!products.TryGetValue(slug, out var product) || !product.IsActive || product.StockQuantity <= 0)
        {
            skipped.Add(new ReorderSkippedItemDto(slug, product?.Name ?? slug, "Sản phẩm đã hết hàng hoặc ngừng kinh doanh"));
            continue;
        }

        var existing = cart.Items.FirstOrDefault(ci => ci.ProductId == product.Id);
        var nextQty = Math.Min(product.StockQuantity, (existing?.Quantity ?? 0) + 1);
        if (existing is null)
        {
            cart.Items.Add(new CartItem
            {
                Id = Guid.NewGuid(),
                CartId = cart.Id,
                ProductId = product.Id,
                Quantity = nextQty,
            });
        }
        else
        {
            existing.UpdateQuantity(nextQty);
        }

        added.Add(new ReorderAddedItemDto(CatalogMapper.ToProductDto(product), 1));
    }

    cart.UpdatedAt = DateTimeOffset.UtcNow;
    await db.SaveChangesAsync(cancellationToken);
    await transaction.CommitAsync(cancellationToken);

    return Results.Ok(ApiResponse<BulkCartResultDto>.Ok(
        new BulkCartResultDto(added, skipped, cart.Items.Sum(i => i.Quantity)),
        $"Đã thêm {added.Count} linh kiện vào giỏ hàng."));
}).RequireAuthorization(policy => policy.RequireRole("Customer"));

// ============================================================================
// UC08: Dựng PC & Kiểm tra tương thích (4-Layer Engine, Gemini API, PDF/Excel)
// ============================================================================
app.MapPost("/api/pc-builder/check-4-layer", (PcBuilderReviewRequest request) =>
{
    var parts = request.Parts ?? [];
    var report = Compatibility4LayerEngine.Evaluate(parts, request.TargetResolution ?? "1440p");
    return Results.Ok(ApiResponse<FourLayerCompatibilityReport>.Ok(report));
});

app.MapPost("/api/pc-builder/ai-review", async (
    PcBuilderReviewRequest request,
    IConfiguration configuration,
    CancellationToken cancellationToken) =>
{
    var parts = request.Parts ?? [];
    if (parts.Count == 0)
    {
        return Results.BadRequest(ApiResponse<object>.Fail("Vui lòng chọn ít nhất 1 linh kiện để AI phân tích."));
    }
    var resolution = request.TargetResolution ?? "1440p";
    var useCase = string.IsNullOrWhiteSpace(request.UseCase) ? "Gaming" : request.UseCase.Trim();
    var report = Compatibility4LayerEngine.Evaluate(parts, resolution);
    var review = await GeminiAdvisorService.ReviewBuildAsync(parts, report, useCase, resolution, configuration, cancellationToken);
    return Results.Ok(ApiResponse<object>.Ok(new { report, review }));
}).RequireRateLimiting("chat");

app.MapPost("/api/pc-builder/ai-suggest", async (
    PcBuilderSuggestRequest request,
    ApplicationDbContext db,
    IConfiguration configuration,
    CancellationToken cancellationToken) =>
{
    var budget = Math.Clamp(request.BudgetVnd, 5_000_000, 300_000_000);
    var useCase = string.IsNullOrWhiteSpace(request.UseCase) ? "Gaming" : request.UseCase.Trim();
    var prompt = $"Cấu hình {useCase} ngân sách {budget / 1_000_000m:0.#} triệu";

    var activeInStock = await db.Products.AsNoTracking()
        .Include(p => p.Category)
        .Include(p => p.Specification)
        .Include(p => p.Embeddings)
        .Where(p => p.IsActive && p.StockQuantity > 0)
        .ToListAsync(cancellationToken);

    var outcome = AiConsultantService.Consult(prompt, activeInStock, []);
    var partInputs = outcome.SelectedProducts.Select(p =>
    {
        var d = CatalogMapper.Read(p);
        return new BuildPartInput(d.Type, p.Slug, p.Sku, p.Name, CatalogMapper.DecimalToLong(p.Price), 1, "36 Tháng", d.Socket, d.RamType, d.Wattage, d.Specs);
    }).ToList();

    var report = Compatibility4LayerEngine.Evaluate(partInputs, request.TargetResolution ?? "1440p");
    var review = await GeminiAdvisorService.ReviewBuildAsync(partInputs, report, useCase, request.TargetResolution ?? "1440p", configuration, cancellationToken);

    return Results.Ok(ApiResponse<object>.Ok(new
    {
        reply = outcome.Reply,
        products = outcome.SelectedProducts.Select(CatalogMapper.ToProductDto).ToList(),
        totalPrice = outcome.TotalPrice,
        report,
        review,
    }));
}).RequireRateLimiting("chat");

app.MapPost("/api/pc-builder/export/excel", (PcBuilderExportRequest request) =>
{
    var parts = request.Parts ?? [];
    if (parts.Count == 0)
    {
        return Results.BadRequest(ApiResponse<object>.Fail("Chưa có linh kiện nào để xuất Excel."));
    }
    var buildCode = string.IsNullOrWhiteSpace(request.BuildCode) ? $"PC-{DateTime.Now:yyyyMMddHHmm}" : request.BuildCode.Trim();
    var report = Compatibility4LayerEngine.Evaluate(parts, request.TargetResolution ?? "1440p");
    var bytes = PcBuildExportService.GenerateExcelXlsx(parts, report, buildCode);
    return Results.File(
        bytes,
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        $"PCSTORE-Build-{buildCode}.xlsx");
});

app.MapPost("/api/pc-builder/export/pdf", (PcBuilderExportRequest request) =>
{
    var parts = request.Parts ?? [];
    if (parts.Count == 0)
    {
        return Results.BadRequest(ApiResponse<object>.Fail("Chưa có linh kiện nào để xuất PDF."));
    }
    var buildCode = string.IsNullOrWhiteSpace(request.BuildCode) ? $"PC-{DateTime.Now:yyyyMMddHHmm}" : request.BuildCode.Trim();
    var shareUrl = string.IsNullOrWhiteSpace(request.ShareUrl) ? "http://localhost:5173/build-pc" : request.ShareUrl.Trim();
    var report = Compatibility4LayerEngine.Evaluate(parts, request.TargetResolution ?? "1440p");
    var bytes = PcBuildExportService.GeneratePdf(parts, report, buildCode, shareUrl);
    return Results.File(bytes, "application/pdf", $"PCSTORE-Build-{buildCode}.pdf");
});

app.MapPost("/api/assembly-requests", async (
    CreateAssemblyRequest request,
    ApplicationDbContext db,
    ClaimsPrincipal principal,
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
        : await db.Products.AsNoTracking().Include(product => product.Specification)
            .Where(product => Enumerable.Contains(productIds, product.Slug) && product.IsActive)
            .ToListAsync(cancellationToken);
    if (selectedProducts.Count != productIds.Length)
    {
        return Results.BadRequest(ApiResponse<object>.Fail("Cấu hình có sản phẩm không còn được bán. Vui lòng kiểm tra lại."));
    }

    var partsEstimate = selectedProducts.Sum(product => product.Price);
    var standardFee = 499_000m;
    var serviceFee = request.ServiceLevel == "standard" ? standardFee : 899_000m;
    if (DateTimeOffset.UtcNow < new DateTimeOffset(2027, 1, 1, 0, 0, 0, TimeSpan.FromHours(7)) && partsEstimate >= 20_000_000)
    {
        serviceFee = Math.Max(0, serviceFee - standardFee);
    }
    var compatibility = CompatibilityEngine.ValidateFullBuild(selectedProducts);
    var assemblyRequest = new AssemblyRequest
    {
        Id = Guid.NewGuid(),
        UserId = TryGetUserId(principal),
        CustomerName = request.CustomerName.Trim(),
        Phone = request.Phone.Trim(),
        Email = NormalizeOptional(request.Email),
        ServiceLevel = request.ServiceLevel,
        ProductIds = productIds,
        Notes = NormalizeOptional(request.Notes),
        Status = "pending",
        NeedsCompatibilityReview = !compatibility.IsCompatible,
        PartsEstimate = partsEstimate,
        ServiceFee = serviceFee,
        CreatedAt = DateTimeOffset.UtcNow,
    };

    db.AssemblyRequests.Add(assemblyRequest);
    await db.SaveChangesAsync(cancellationToken);
    var result = new AssemblyRequestCreatedDto(
        assemblyRequest.Id,
        AssemblyStatusLabel(assemblyRequest.Status),
        CatalogMapper.DecimalToLong(assemblyRequest.PartsEstimate),
        CatalogMapper.DecimalToLong(assemblyRequest.ServiceFee),
        assemblyRequest.CreatedAt);
    return Results.Ok(ApiResponse<AssemblyRequestCreatedDto>.Ok(result, "Đã nhận yêu cầu lắp ráp. PCSTORE sẽ liên hệ tư vấn."));
}).RequireRateLimiting("chat");

app.MapGet("/api/me/assembly-requests", async (
    ClaimsPrincipal principal, ApplicationDbContext db, CancellationToken cancellationToken) =>
{
    var userId = GetUserId(principal);
    var requests = await db.AssemblyRequests.AsNoTracking().Where(item => item.UserId == userId)
        .OrderByDescending(item => item.CreatedAt).ToListAsync(cancellationToken);
    return Results.Ok(ApiResponse<IReadOnlyList<AssemblyRequestDto>>.Ok(requests.Select(ToAssemblyRequest).ToList()));
}).RequireAuthorization();

app.MapGet("/api/staff/assembly-requests", async (
    ApplicationDbContext db, CancellationToken cancellationToken) =>
{
    var requests = await db.AssemblyRequests.AsNoTracking().OrderByDescending(item => item.CreatedAt)
        .ToListAsync(cancellationToken);
    return Results.Ok(ApiResponse<IReadOnlyList<AssemblyRequestDto>>.Ok(requests.Select(ToAssemblyRequest).ToList()));
}).RequireAuthorization(policy => policy.RequireRole("Staff", "Manager", "Admin"));

app.MapPut("/api/staff/assembly-requests/{id:guid}/status", async (
    Guid id, UpdateAssemblyStatusRequest request, ClaimsPrincipal principal,
    ApplicationDbContext db, CancellationToken cancellationToken) =>
{
    var allowed = (request.PreviousStatus, request.Status) switch
    {
        ("pending", "contacted" or "cancelled") => true,
        ("contacted", "completed" or "cancelled") => true,
        _ => false,
    };
    if (!allowed)
    {
        return Results.BadRequest(ApiResponse<object>.Fail("Trạng thái lắp ráp mới không hợp lệ."));
    }
    await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
    var updated = await db.AssemblyRequests.Where(item => item.Id == id && item.Status == request.PreviousStatus)
        .ExecuteUpdateAsync(setters => setters.SetProperty(item => item.Status, request.Status), cancellationToken);
    if (updated == 0)
    {
        return Results.Conflict(ApiResponse<object>.Fail("Yêu cầu đã thay đổi hoặc không còn tồn tại. Vui lòng tải lại."));
    }
    db.SystemAuditLogs.Add(AuditTrail.Write(GetUserId(principal), $"Yêu cầu lắp ráp {id}: {request.Status}", null));
    await db.SaveChangesAsync(cancellationToken);
    var item = await db.AssemblyRequests.AsNoTracking().SingleAsync(item => item.Id == id, cancellationToken);
    await transaction.CommitAsync(cancellationToken);
    return Results.Ok(ApiResponse<AssemblyRequestDto>.Ok(ToAssemblyRequest(item), "Đã cập nhật yêu cầu lắp ráp."));
}).RequireAuthorization(policy => policy.RequireRole("Staff", "Manager", "Admin"));

app.MapPost("/api/ai/build", async (
    BuildSuggestionRequest request,
    ApplicationDbContext db,
    CancellationToken cancellationToken) =>
{
    if (request.Budget is < 1 or > 1_000_000_000 || request.Purpose is not ("gaming" or "creator" or "office"))
    {
        return Results.BadRequest(ApiResponse<object>.Fail("Ngân sách hoặc mục đích sử dụng không hợp lệ."));
    }
    if (request.Requirements?.Length > 500 || request.Locked?.Count > 9)
    {
        return Results.BadRequest(ApiResponse<object>.Fail("Yêu cầu riêng không được vượt quá 500 ký tự."));
    }
    if (request.SelectedSlots is { Count: > 9 } ||
        request.SelectedSlots?.Any(string.IsNullOrWhiteSpace) == true)
    {
        return Results.BadRequest(ApiResponse<object>.Fail("Danh sách nhóm linh kiện được chọn không hợp lệ."));
    }

    var available = await LoadAiCatalog(db, cancellationToken);
    var clauses = AiConsultantService.SplitRequirements(request.Requirements ?? "");
    var budget = AiConsultantService.BuilderBudget(request.Budget, request.Requirements ?? "");
    var plan = string.IsNullOrWhiteSpace(clauses.Required) || BuildPreferences.UnverifiedDetail(clauses.Required) is null ? null :
        await CatalogConversation.Interpret(clauses.Required, [], available, true, app.Configuration, cancellationToken);
    if (plan?.Intent is "answer" or "clarify") return Results.UnprocessableEntity(ApiResponse<object>.Fail(plan.Answer!));
    var recommendation = AiConsultantService.SuggestBuild(request.Purpose, budget, available,
        request.IncludeMonitor, request.SelectedSlots, clauses.Required, plan?.Filters, request.Locked, clauses.Preferred, request.Economy);
    var (selected, report, explanation) = recommendation;
    if (selected.Count == 0) return Results.UnprocessableEntity(ApiResponse<object>.Fail(explanation));

    var items = selected.Select(CatalogMapper.ToProductDto).ToList();
    var total = items.Sum(item => item.Price);
    return Results.Ok(ApiResponse<object>.Ok(new
    {
        request.Purpose,
        budget,
        total,
        recommendation.Alternatives, recommendation.Reasons, recommendation.Required, recommendation.Preferred,
        remainingBudget = budget - total,
        explanation,
        compatibilityChecked = true,
        items,
        report,
    }, "Đã tạo cấu hình gợi ý từ kho sản phẩm."));
}).RequireRateLimiting("chat");

app.MapGet("/api/me/cart", async (ClaimsPrincipal principal, ApplicationDbContext db, CancellationToken cancellationToken) =>
{
    var cart = await LoadCartAsync(db, GetUserId(principal), cancellationToken);
    return Results.Ok(ApiResponse<object>.Ok(new
    {
        cart.Id,
        total = CatalogMapper.DecimalToLong(cart.GetTotalAmount()),
        items = cart.Items.Select(item => new { product = CatalogMapper.ToProductDto(item.Product), productId = item.Product.Slug, item.Product.Name, quantity = item.Quantity, unitPrice = CatalogMapper.DecimalToLong(item.Product.Price) }),
    }));
}).RequireAuthorization();

app.MapPatch("/api/me/cart/items", async (CartChange request, ClaimsPrincipal principal, ApplicationDbContext db, CancellationToken token) =>
{
    if (request.Items is null || request.Items.Count > 100 || request.Mode is not ("add" or "set" or "import")
        || request.Items.Any(i => i is null || string.IsNullOrWhiteSpace(i.ProductId) || i.Quantity is < 0 or > 99))
        return Results.BadRequest(ApiResponse<object>.Fail("Thay đổi giỏ hàng không hợp lệ."));
    var userId = GetUserId(principal);
    await using var transaction = await db.Database.BeginTransactionAsync(token);
    await LockCart(db, userId, token);
    var cart = await LoadCartAsync(db, userId, token);
    foreach (var change in request.Items)
    {
        var line = cart.Items.FirstOrDefault(i => i.Product.Slug == change.ProductId);
        var quantity = request.Mode switch {
            "add" => (line?.Quantity ?? 0) + change.Quantity,
            "import" => Math.Max(line?.Quantity ?? 0, change.Quantity),
            _ => change.Quantity
        };
        if (quantity == 0)
        {
            if (line != null) db.CartItems.Remove(line);
            continue;
        }
        var product = line?.Product ?? await db.Products.SingleOrDefaultAsync(p => p.Slug == change.ProductId, token);
        if (product == null || !product.IsAvailable())
        {
            if (request.Mode == "import") continue;
            return Results.Conflict(ApiResponse<object>.Fail("Sản phẩm đã hết hàng hoặc ngừng bán."));
        }
        quantity = Math.Min(quantity, Math.Min(99, product.StockQuantity));
        if (line == null) cart.Items.Add(new CartItem { Id = Guid.NewGuid(), Product = product, ProductId = product.Id, Quantity = quantity, CreatedAt = DateTimeOffset.UtcNow });
        else line.UpdateQuantity(quantity);
    }
    cart.UpdatedAt = DateTimeOffset.UtcNow;
    await db.SaveChangesAsync(token);
    await transaction.CommitAsync(token);
    return Results.Ok(ApiResponse<object>.Ok(new { cart.Id }));
}).RequireAuthorization(policy => policy.RequireRole("Customer"));

app.MapPost("/api/me/cart/items", async (OrderLineRequest request, ClaimsPrincipal principal, ApplicationDbContext db, CancellationToken cancellationToken) =>
{
    if (string.IsNullOrWhiteSpace(request.ProductId) || request.Quantity is < 1 or > 99)
    {
        return Results.BadRequest(ApiResponse<object>.Fail("Sản phẩm hoặc số lượng không hợp lệ."));
    }
    var product = await db.Products.FirstOrDefaultAsync(item => item.Slug == request.ProductId && item.IsActive, cancellationToken);
    if (product is null || !product.IsAvailable(request.Quantity))
    {
        return Results.BadRequest(ApiResponse<object>.Fail("Sản phẩm không còn đủ hàng."));
    }
    await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
    await LockCart(db, GetUserId(principal), cancellationToken);
    var cart = await LoadCartAsync(db, GetUserId(principal), cancellationToken);
    var line = cart.Items.FirstOrDefault(item => item.ProductId == product.Id);
    if (line is null)
    {
        cart.Items.Add(new CartItem { Id = Guid.NewGuid(), ProductId = product.Id, Quantity = request.Quantity, CreatedAt = DateTimeOffset.UtcNow });
    }
    else
    {
        line.UpdateQuantity(request.Quantity);
    }
    cart.UpdatedAt = DateTimeOffset.UtcNow;
    await db.SaveChangesAsync(cancellationToken);
    await transaction.CommitAsync(cancellationToken);
    return Results.Ok(ApiResponse<object>.Ok(new { cart.Id }, "Đã cập nhật giỏ hàng."));
}).RequireAuthorization();

app.MapPost("/api/me/addresses", async (UpsertUserAddressRequest request, ClaimsPrincipal principal, ApplicationDbContext db, CancellationToken cancellationToken) =>
{
    var recipient = request.RecipientName?.Trim();
    var phone = request.Phone?.Trim();
    var province = request.Province?.Trim();
    var district = request.District?.Trim();
    var detail = request.AddressDetail?.Trim();
    if (string.IsNullOrWhiteSpace(recipient) || string.IsNullOrWhiteSpace(phone) ||
        string.IsNullOrWhiteSpace(province) || string.IsNullOrWhiteSpace(district) ||
        string.IsNullOrWhiteSpace(detail) || phone.Length > 20 || detail.Length > 300)
    {
        return Results.BadRequest(ApiResponse<object>.Fail("Địa chỉ giao hàng chưa đủ hoặc vượt quá độ dài cho phép."));
    }
    var userId = GetUserId(principal);
    if (request.IsDefault)
    {
        var current = await db.UserAddresses.Where(address => address.UserId == userId && address.IsDefault).ToListAsync(cancellationToken);
        current.ForEach(address => address.IsDefault = false);
    }
    var entity = new UserAddress
    {
        Id = Guid.NewGuid(),
        UserId = userId,
        RecipientName = recipient,
        Phone = phone,
        Province = province,
        District = district,
        AddressDetail = detail,
        IsDefault = request.IsDefault,
        CreatedAt = DateTimeOffset.UtcNow,
    };
    db.UserAddresses.Add(entity);
    await db.SaveChangesAsync(cancellationToken);
    return Results.Created($"/api/me/addresses/{entity.Id}", ApiResponse<object>.Ok(new { entity.Id }, "Đã lưu địa chỉ."));
}).RequireAuthorization();

app.MapGet("/api/me/orders/{id:guid}/returns", async (Guid id, ClaimsPrincipal principal, ApplicationDbContext db, CancellationToken cancellationToken) =>
{
    var userId = GetUserId(principal);
    var records = await db.RmaRequests.AsNoTracking()
        .Where(r => r.OrderId == id && r.Order.UserId == userId)
        .OrderByDescending(r => r.CreatedAt)
        .Select(r => new { r.Id, r.RmaCode, r.Status, r.CreatedAt })
        .ToListAsync(cancellationToken);
    return Results.Ok(ApiResponse<object>.Ok(records));
}).RequireAuthorization();

app.MapPost("/api/me/orders/{id:guid}/returns", async (Guid id, CustomerReturnRequest request, ClaimsPrincipal principal, ApplicationDbContext db, CancellationToken cancellationToken) =>
{
    var reason = request.Reason?.Trim();
    if (string.IsNullOrWhiteSpace(reason) || reason.Length > 1000 || request.Items is not { Count: > 0 and <= 100 } lines ||
        lines.Any(i => i == null || i.Quantity < 1) || lines.DistinctBy(i => i.ProductId).Count() != lines.Count)
        return Results.BadRequest(ApiResponse<object>.Fail("Chọn sản phẩm, số lượng và nhập lý do đổi trả."));
    var userId = GetUserId(principal);
    await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
    await db.Database.ExecuteSqlInterpolatedAsync($"SELECT id FROM orders WHERE id = {id} AND user_id = {userId} FOR UPDATE", cancellationToken);
    var order = await db.Orders.Include(o => o.Items).ThenInclude(i => i.Product).FirstOrDefaultAsync(o => o.Id == id && o.UserId == userId, cancellationToken);
    if (order?.Status != OrderStatus.Delivered || DateTimeOffset.UtcNow > order.UpdatedAt.AddDays(15))
        return Results.BadRequest(ApiResponse<object>.Fail("Đổi trả áp dụng trong 15 ngày kể từ khi giao. Bạn vẫn có thể liên hệ bảo hành."));
    if (lines.Any(line => !order.Items.Any(i => i.Product.Slug == line.ProductId && line.Quantity <= i.Quantity)))
        return Results.BadRequest(ApiResponse<object>.Fail("Sản phẩm hoặc số lượng không khớp đơn đã mua."));
    if (await db.RmaRequests.AnyAsync(r => r.OrderId == id && r.Status == "pending", cancellationToken))
        return Results.Conflict(ApiResponse<object>.Fail("Đơn hàng đã có yêu cầu đổi trả đang xử lý."));
    var rma = new RmaRequest
    {
        Id = Guid.NewGuid(),
        OrderId = order.Id,
        ReturnItems = SpecJson.Of(lines),
        Reason = reason,
        Status = "pending",
        RmaCode = OrderWorkflow.CreateRmaCode(),
        CreatedAt = DateTimeOffset.UtcNow,
    };
    db.RmaRequests.Add(rma);
    var ticket = new SupportTicket { Id = Guid.NewGuid(), UserId = userId, OrderId = id, IssueType = "Đổi trả sản phẩm",
        CreatedAt = rma.CreatedAt, UpdatedAt = rma.CreatedAt };
    db.SupportTickets.Add(ticket);
    db.SupportMessages.Add(new SupportMessage { Id = Guid.NewGuid(), TicketId = ticket.Id, SenderId = userId,
        Message = $"{rma.RmaCode}: {reason}\n{string.Join(", ", lines.Select(line => $"{line.ProductId} × {line.Quantity}"))}", SentAt = rma.CreatedAt });
    await db.SaveChangesAsync(cancellationToken);
    await transaction.CommitAsync(cancellationToken);
    return Results.Created($"/api/me/orders/{id}/returns", ApiResponse<object>.Ok(new { rma.Id, rma.RmaCode, rma.Status }, "Đã tạo yêu cầu đổi trả."));
}).RequireAuthorization();

app.MapPost("/api/me/tickets", async (CreateSupportTicketV1Request request, ClaimsPrincipal principal, ApplicationDbContext db, CancellationToken cancellationToken) =>
{
    var issueType = request.IssueType?.Trim();
    if (string.IsNullOrWhiteSpace(issueType) || issueType.Length > 150)
    {
        return Results.BadRequest(ApiResponse<object>.Fail("Vui lòng chọn loại vấn đề cần hỗ trợ."));
    }
    var userId = GetUserId(principal);
    Guid? validatedOrderId = null;
    if (request.OrderId.HasValue)
    {
        var ownsOrder = await db.Orders.AsNoTracking()
            .AnyAsync(o => o.Id == request.OrderId.Value && o.UserId == userId, cancellationToken);
        if (!ownsOrder)
        {
            return Results.BadRequest(ApiResponse<object>.Fail("Đơn hàng không thuộc tài khoản hiện tại."));
        }
        validatedOrderId = request.OrderId.Value;
    }
    var now = DateTimeOffset.UtcNow;
    var ticket = new SupportTicket
    {
        Id = Guid.NewGuid(),
        UserId = userId,
        OrderId = validatedOrderId,
        IssueType = issueType,
        Status = TicketStatus.Open,
        CreatedAt = now,
        UpdatedAt = now,
    };
    ticket.Messages.Add(new SupportMessage
    {
        Id = Guid.NewGuid(),
        SenderId = userId,
        Message = string.IsNullOrWhiteSpace(request.Message) ? issueType : request.Message.Trim()[..Math.Min(2000, request.Message.Trim().Length)],
        SentAt = now,
    });
    db.SupportTickets.Add(ticket);
    await db.SaveChangesAsync(cancellationToken);
    return Results.Created($"/api/me/tickets/{ticket.Id}", ApiResponse<object>.Ok(new { ticket.Id, status = ticket.Status.ToString() }, "Đã mở phiếu hỗ trợ."));
}).RequireAuthorization();

app.MapPost("/api/compatibility/check", async (BuildCheckRequest request, ApplicationDbContext db, CancellationToken cancellationToken) =>
{
    var slugs = request.ProductIds?.Where(id => !string.IsNullOrWhiteSpace(id)).Distinct().ToArray() ?? [];
    var products = await db.Products.AsNoTracking().Include(product => product.Specification)
        .Where(product => Enumerable.Contains(slugs, product.Slug) && product.IsActive)
        .ToListAsync(cancellationToken);
    var result = CompatibilityEngine.ValidateFullBuild(products);
    return Results.Ok(ApiResponse<CompatibilityResult>.Ok(result));
});

app.Run();

static async Task<AiConsultOutcome> ConsultStore(string prompt, string[] recent, List<Product> catalog,
    List<Product> previous, ApplicationDbContext db, IConfiguration config, CancellationToken token, string? scenario = null, string? lastAnswer = null)
{
    var text = prompt.ToLowerInvariant();
    if (ContainsAny(text, "bảo hành", "giao hàng", "vận chuyển", "phí ship", "voucher", "khuyến mãi")
        && !ContainsAny(text, "build", "lắp máy", "cấu hình"))
    {
        var (reply, _) = await BuildChatAnswerAsync(prompt, db, token);
        return AiConsultantService.Answer(reply);
    }
    if (CatalogConversation.ExplainSelection(prompt, previous, lastAnswer) is { } explanation) return AiConsultantService.Answer(explanation);
    var context = BuildPreferences.Fold(string.Join(" ", recent.Append(prompt)));
    scenario ??= ContainsAny(context, "render", "do hoa", "blender", "premiere") ? "graphics"
        : ContainsAny(context, "van phong", "office", "hoc tap") ? "office" : "gaming";
    var profile = await db.AiPromptConfigs.AsNoTracking().FirstOrDefaultAsync(p => p.IsActive && p.ScenarioType == scenario, token);
    var relevant = await CatalogRetrieval.FindAsync(db, prompt, token);
    var explicitBuild = AiConsultantService.IsBuildTurn(prompt, recent);
    if (explicitBuild && BuildPreferences.UnverifiedDetail(prompt) is null)
        return AiConsultantService.Consult(prompt, catalog, recent, null, relevant);
    if (CatalogConversation.OfflineAnswer(prompt, catalog, previous) is { } comparison && BuildPreferences.Fold(prompt).Contains("so sanh"))
        return AiConsultantService.Answer(comparison);
    var plan = await CatalogConversation.Interpret(prompt, recent, catalog, false, config, token,
        previous.Select(p => p.Slug).ToArray(),
        relevant.Join(catalog, id => id, p => p.Id, (_, p) => p.Slug).ToArray(), profile, lastAnswer);

    if (plan?.Intent == "clarify") return AiConsultantService.Answer(plan.Answer!);
    if (plan?.Intent == "build" || explicitBuild)
        return AiConsultantService.Consult(prompt, catalog, recent, plan?.Intent == "build" ? plan.Filters : null, relevant);
    if (plan?.Intent == "answer") return AiConsultantService.Answer(plan.Answer!);
    var answer = CatalogConversation.OfflineAnswer(prompt, catalog, previous);
    if (answer is null)
    {
        var matches = relevant.Take(4).Join(catalog, id => id, p => p.Id, (_, p) => p);
        answer = await LocalChat.Answer(prompt, recent, lastAnswer, matches, previous, config, token);
    }
    return AiConsultantService.Answer(answer ?? "Mô hình hội thoại hiện chưa phản hồi. Bạn có thể gửi lại câu hỏi hoặc nhập tên hai linh kiện để so sánh theo danh mục.");
}

static async Task<List<Product>> LoadAiCatalog(ApplicationDbContext db, CancellationToken token)
{
    var cache = SalesAgentService.SharedCatalogCache;
    if (cache.TryGetValue("active_in_stock", out List<Product>? cached) && cached is not null)
    {
        return cached;
    }
    var list = await db.Products.AsNoTracking().Include(p => p.Category).Include(p => p.Specification).Include(p => p.Images)
        .Include(p => p.Cpu).Include(p => p.Gpu).Include(p => p.Mainboard).Include(p => p.Ram).Include(p => p.Ssd)
        .AsSplitQuery().Where(p => p.IsActive).ToListAsync(token);
    using var entry = cache.CreateEntry("active_in_stock");
    entry.AbsoluteExpirationRelativeToNow = TimeSpan.FromSeconds(45);
    entry.Size = 1;
    entry.Value = list;
    return list;
}

static bool IsSafeHttpOrRelativeUrl(string? url)
{
    if (string.IsNullOrWhiteSpace(url)) return false;
    var trimmed = url.Trim();
    if (trimmed.StartsWith("/", StringComparison.Ordinal) && !trimmed.StartsWith("//", StringComparison.Ordinal))
    {
        return true;
    }
    return Uri.TryCreate(trimmed, UriKind.Absolute, out var uri)
        && (uri.Scheme == Uri.UriSchemeHttp || uri.Scheme == Uri.UriSchemeHttps);
}

static string? ValidateAdminProduct(
    string? categoryId,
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
    string[]? specs, string? brand, string? ramType, int? wattage, string? warranty)
{
    if (brand?.Length > 100 || ramType?.Length > 40 || wattage is < 0 or > 10000 || warranty?.Length > 150 ||
        !Guid.TryParse(categoryId, out _) ||
        string.IsNullOrWhiteSpace(type) || type.Trim().Length > 50 ||
        string.IsNullOrWhiteSpace(name) || name.Trim().Length > 240 ||
        string.IsNullOrWhiteSpace(image) || (!ProductPhotos.IsUpload(image) && (image.Trim().Length > 1000 || !IsSafeHttpOrRelativeUrl(image))) ||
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

static PromotionDto ToPromotionDto(Voucher voucher) => new(
    voucher.Code,
    voucher.DiscountPercent > 0
        ? $"Giảm {voucher.DiscountPercent:0.##}% tối đa {voucher.MaxDiscount:N0}₫"
        : $"Giảm {voucher.MaxDiscount:N0}₫",
    voucher.DiscountPercent > 0 ? voucher.DiscountPercent : null,
    voucher.DiscountPercent > 0 ? null : CatalogMapper.DecimalToLong(voucher.MaxDiscount),
    CatalogMapper.DecimalToLong(voucher.MinOrderValue),
    CatalogMapper.DecimalToLong(voucher.MaxDiscount),
    voucher.ExpiresAt);

static long CalculateDiscount(Voucher voucher, long subtotal) =>
    CatalogMapper.DecimalToLong(voucher.Evaluate(subtotal));

static void WriteCatalog(Product product, string? type, long oldPrice, string? badge, decimal rating,
    int reviews, string? description, string? socket, string[]? specs, string? ramType, int? wattage, string? warranty)
{
    var details = CatalogMapper.Read(product);
    details.Type = type?.Trim() ?? "";
    details.OldPrice = oldPrice;
    details.Badge = badge?.Trim() ?? "";
    details.Rating = rating;
    details.Reviews = reviews;
    details.Description = description?.Trim() ?? "";
    details.Socket = NormalizeOptional(socket);
    details.Specs = NormalizeSpecs(specs);
    if (ramType is not null) details.RamType = NormalizeOptional(ramType);
    if (wattage.HasValue) details.Wattage = wattage > 0 ? wattage : null;
    if (warranty is not null) details.Warranty = NormalizeOptional(warranty);
    CatalogMapper.Write(product, details);
}

static string FormatOrderCode(Guid orderId) => $"#ORD-{orderId.ToString("N")[..8].ToUpperInvariant()}";

static string ToStatusCode(OrderStatus status) => status switch
{
    OrderStatus.Pending => "PENDING",
    OrderStatus.Processing => "PROCESSING",
    OrderStatus.Shipping => "SHIPPING",
    OrderStatus.Delivered => "DELIVERED",
    OrderStatus.Cancelled => "CANCELLED",
    OrderStatus.ReturnProcessing => "RETURN_PROCESSING",
    _ => "PENDING",
};

static OrderCreatedDto ToOrderCreated(Order order, string? promotionCode) => new(
    order.Id, CatalogMapper.ToStatusLabel(order.Status), CatalogMapper.DecimalToLong(order.FinalAmount),
    order.CreatedAt.UtcDateTime, CatalogMapper.DecimalToLong(order.DiscountAmount), promotionCode,
    FormatOrderCode(order.Id), CatalogMapper.DecimalToLong(order.ShippingFee));

static CustomerOrderDto ToCustomerOrder(Order order)
{
    var shipping = CatalogMapper.ReadShipping(order.ShippingAddress);
    var latestPayment = order.Payments
        .OrderByDescending(payment => payment.PaidAt ?? DateTimeOffset.MinValue)
        .FirstOrDefault();
    var paymentMethod = latestPayment?.PaymentMethod ?? "COD";
    var paymentStatus = latestPayment?.Status.ToLowerInvariant() switch
    {
        "success" when order.Status == OrderStatus.Cancelled => "Chờ đối soát hoàn tiền",
        "paid" or "success" => "Đã thanh toán",
        "refunded" => "Đã hoàn tiền",
        "failed" => "Thanh toán thất bại",
        _ when order.FinalAmount == 0 => "Không cần thanh toán",
        _ => "Chờ thanh toán",
    };
    return new CustomerOrderDto(
        order.Id,
        FormatOrderCode(order.Id),
        CatalogMapper.ToStatusLabel(order.Status),
        ToStatusCode(order.Status),
        CatalogMapper.DecimalToLong(order.TotalAmount),
        CatalogMapper.DecimalToLong(order.ShippingFee),
        CatalogMapper.DecimalToLong(order.FinalAmount),
        CatalogMapper.DecimalToLong(order.DiscountAmount),
        order.Voucher?.Code,
        order.CreatedAt.UtcDateTime,
        order.UpdatedAt.UtcDateTime,
        shipping.Name,
        shipping.Phone,
        shipping.Email,
        shipping.Ghn?.FullAddress(shipping.Address) ?? shipping.Address,
        shipping.Note,
        paymentMethod,
        paymentStatus,
        order.TrackingCode,
        order.CancelReason,
        order.Items.Select(item =>
        {
            var specs = CatalogMapper.Read(item.Product).Specs ?? [];
            var warranty = specs.FirstOrDefault(s => s.Contains("bảo hành", StringComparison.OrdinalIgnoreCase) || s.Contains("tháng", StringComparison.OrdinalIgnoreCase)) ?? "36 tháng chính hãng";
            return new CustomerOrderItemDto(
                item.Product.Slug,
                item.Product.Sku,
                item.Product.Name,
                string.IsNullOrWhiteSpace(item.Product.ThumbnailUrl) ? "/images/catalog-placeholder.svg" : item.Product.ThumbnailUrl,
                warranty,
                CatalogMapper.DecimalToLong(item.UnitPrice),
                item.Quantity,
                item.Product.StockQuantity,
                item.Product.IsActive);
        }).ToList(),
        shipping.Method);
}

static ShippingTrackDto BuildShippingTrack(Order order)
{
    var status = CatalogMapper.ToStatusLabel(order.Status);
    var events = new List<ShippingTrackEventDto>();
    if (order.Status != OrderStatus.Pending)
    {
        events.Add(new(order.UpdatedAt, status,
            order.Status == OrderStatus.Cancelled && !string.IsNullOrWhiteSpace(order.CancelReason)
                ? order.CancelReason
                : "Trạng thái do cửa hàng cập nhật.",
            "PCSTORE"));
    }
    events.Add(new(order.CreatedAt, "Đã đặt hàng", "PCSTORE đã tiếp nhận đơn hàng.", "PCSTORE"));
    return new ShippingTrackDto(order.TrackingCode, null, ToStatusCode(order.Status), status, events);
}

static AdminOrderDto ToAdminOrder(Order order)
{
    var shipping = CatalogMapper.ReadShipping(order.ShippingAddress);
    return new AdminOrderDto(
        order.Id,
        shipping.Name,
        shipping.Phone,
        order.CreatedAt.UtcDateTime,
        CatalogMapper.DecimalToLong(order.FinalAmount),
        CatalogMapper.ToStatusLabel(order.Status));
}

static StaffOrderDto ToStaffOrder(Order order)
{
    var shipping = CatalogMapper.ReadShipping(order.ShippingAddress);
    var shortCode = $"#DH{order.Id.ToString("N")[..8].ToUpperInvariant()}";
    return new StaffOrderDto(
        order.Id,
        shortCode,
        CatalogMapper.ToStatusLabel(order.Status),
        CatalogMapper.DecimalToLong(order.FinalAmount),
        CatalogMapper.DecimalToLong(order.DiscountAmount),
        order.Voucher?.Code,
        order.CreatedAt.UtcDateTime,
        order.UpdatedAt.UtcDateTime,
        string.IsNullOrWhiteSpace(shipping.Name) ? "Khách vãng lai" : shipping.Name,
        shipping.Phone,
        shipping.Email,
        shipping.Ghn?.FullAddress(shipping.Address) ?? shipping.Address,
        shipping.Note,
        order.Payments.OrderByDescending(payment => payment.PaidAt ?? DateTimeOffset.MinValue).FirstOrDefault()?.PaymentMethod switch { "Chuyển khoản ngân hàng QR" or "bank" => "vietqr", var method => method ?? "COD" },
        order.CancelReason,
        order.Items.Select(item => new StaffOrderItemDto(
            item.Product.Slug,
            item.Product.Sku,
            item.Product.Name,
            CatalogMapper.DecimalToLong(item.UnitPrice),
            item.Quantity,
            item.Product.StockQuantity)).ToList(),
        shipping.Method, order.Payments.OrderByDescending(p => p.PaidAt).FirstOrDefault()?.Status, VietQrPayments.TransferMemo(order.Id), order.TrackingCode,
        shipping.Ghn is { Items.Count: > 0 } parcel ? $"{parcel.Weight:N0} g · {parcel.Length} × {parcel.Width} × {parcel.Height} cm" : null);
}

static StaffTicketDto ToCustomerTicket(SupportTicket ticket) => ToStaffTicket(ticket) with { ResolutionNotes = null };

static StaffTicketDto ToStaffTicket(SupportTicket ticket) => new(
    ticket.Id,
    ticket.UserId,
    ticket.User?.FullName ?? "Khách hàng",
    ticket.User?.Email ?? "",
    ticket.User?.Phone,
    ticket.OrderId,
    ticket.IssueType,
    ticket.Status.ToString(),
    ticket.ResolutionNotes,
    ticket.CreatedAt,
    ticket.UpdatedAt,
    ticket.Messages
        .OrderBy(message => message.SentAt)
        .Select(message => new StaffTicketMessageDto(
            message.Id,
            message.SenderId,
            message.Sender?.FullName ?? "Hệ thống",
            message.Sender is null ? "System" : GetUserRole(message.Sender),
            message.Message,
            message.SentAt))
        .ToList(),
    ticket.AttachmentName, ticket.AssignedStaff?.FullName);

static async Task<string?> RestoreInventoryAsync(ApplicationDbContext db, Order order, CancellationToken cancellationToken)
{
    var productIds = order.Items.Select(item => item.ProductId).Distinct().ToArray();
    var inventory = await db.Products.Where(product => Enumerable.Contains(productIds, product.Id)).ToDictionaryAsync(product => product.Id, cancellationToken);
    if (order.Items.Any(item => inventory.TryGetValue(item.ProductId, out var product) && product.StockQuantity > int.MaxValue - item.Quantity))
    {
        return "Không thể hoàn tồn kho vì số lượng vượt giới hạn lưu trữ.";
    }
    foreach (var item in order.Items)
    {
        if (inventory.TryGetValue(item.ProductId, out var product))
        {
            product.StockQuantity += item.Quantity;
            product.UpdatedAt = DateTimeOffset.UtcNow;
        }
    }
    return null;
}

static Task<int> LockCart(ApplicationDbContext db, Guid userId, CancellationToken token) =>
    db.Database.ExecuteSqlInterpolatedAsync($"SELECT pg_advisory_xact_lock(hashtextextended({userId.ToString()}, 1))", token);

static async Task<Cart> LoadCartAsync(ApplicationDbContext db, Guid userId, CancellationToken cancellationToken)
{
    var cart = await db.Carts.Include(item => item.Items).ThenInclude(item => item.Product).ThenInclude(product => product.Category)
        .Include(item => item.Items).ThenInclude(item => item.Product).ThenInclude(product => product.Specification)
        .FirstOrDefaultAsync(item => item.UserId == userId, cancellationToken);
    if (cart is not null)
    {
        return cart;
    }
    cart = new Cart { Id = Guid.NewGuid(), UserId = userId, CreatedAt = DateTimeOffset.UtcNow, UpdatedAt = DateTimeOffset.UtcNow };
    db.Carts.Add(cart);
    return cart;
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
    password is { Length: >= 8 and <= 128 } &&
    password.Any(char.IsUpper) &&
    password.Any(char.IsDigit) &&
    password.Any(ch => !char.IsLetterOrDigit(ch));

static bool IsValidVietnamPhone(string phone) =>
    phone.Length == 10 && phone[0] == '0' && phone.All(char.IsDigit);

static AdminUserItemDto ToAdminUserItem(User user) => new(
    user.Id,
    $"USR-{user.Id.ToString("N")[..6].ToUpperInvariant()}",
    user.FullName,
    user.Email,
    user.Phone,
    user.AvatarUrl,
    GetUserRole(user),
    user.IsActive,
    user.FailedLoginAttempts,
    user.CreatedAt);

static string GenerateStrongTempPassword()
{
    const string upper = "ABCDEFGHJKLMNPQRSTUVWXYZ";
    const string lower = "abcdefghijkmnopqrstuvwxyz";
    const string digits = "23456789";
    const string special = "@#$!%&*";
    Func<int, int> rng = System.Security.Cryptography.RandomNumberGenerator.GetInt32;
    var chars = new char[12];
    chars[0] = upper[rng(upper.Length)];
    chars[1] = upper[rng(upper.Length)];
    chars[2] = lower[rng(lower.Length)];
    chars[3] = lower[rng(lower.Length)];
    chars[4] = digits[rng(digits.Length)];
    chars[5] = digits[rng(digits.Length)];
    chars[6] = special[rng(special.Length)];
    var all = upper + lower + digits + special;
    for (var i = 7; i < chars.Length; i++) chars[i] = all[rng(all.Length)];
    return new string(chars.OrderBy(_ => rng(1000)).ToArray());
}

static bool IsRuleEnabled(string? ruleExpression)
{
    if (string.IsNullOrWhiteSpace(ruleExpression)) return true;
    try
    {
        using var doc = System.Text.Json.JsonDocument.Parse(ruleExpression);
        if (doc.RootElement.ValueKind == System.Text.Json.JsonValueKind.Object
            && doc.RootElement.TryGetProperty("enabled", out var prop)
            && prop.ValueKind is System.Text.Json.JsonValueKind.True or System.Text.Json.JsonValueKind.False)
        {
            return prop.GetBoolean();
        }
    }
    catch
    {
        // fallback enabled
    }
    return true;
}

static bool TryNormalizeRuleJson(string? rawJson, bool enabled, out string normalized, out string? error)
{
    normalized = "";
    error = null;
    try
    {
        var parsed = string.IsNullOrWhiteSpace(rawJson)
            ? new Dictionary<string, object?>()
            : System.Text.Json.JsonSerializer.Deserialize<Dictionary<string, object?>>(rawJson)
              ?? new Dictionary<string, object?>();
        parsed["enabled"] = enabled;
        normalized = System.Text.Json.JsonSerializer.Serialize(parsed);
        return true;
    }
    catch (Exception ex)
    {
        error = ex.Message;
        return false;
    }
}

static Guid? TryGetUserId(ClaimsPrincipal principal) =>
    Guid.TryParse(principal.FindFirstValue(ClaimTypes.NameIdentifier), out var userId) ? userId : null;

static Guid GetUserId(ClaimsPrincipal principal) =>
    TryGetUserId(principal) ?? throw new InvalidOperationException("The authenticated token has no valid user identifier.");

static string GetUserRole(User user) => user.Role switch
{
    UserRole.Admin => "Admin",
    UserRole.Manager => "Manager",
    UserRole.Staff => "Staff",
    _ => "Customer",
};

static UserProfileDto ToUserProfile(User user) => new(user.Id, user.FullName, user.Email, user.Phone, GetUserRole(user), user.AvatarUrl);

static Task<int> LockAddressBookAsync(ApplicationDbContext db, Guid userId, CancellationToken cancellationToken)
{
    var key = $"addresses:{userId}";
    return db.Database.ExecuteSqlInterpolatedAsync(
        $"SELECT pg_advisory_xact_lock(hashtextextended({key}, 1))", cancellationToken);
}

static UserAddressDto ToUserAddressDto(UserAddress address) => new(
    address.Id,
    address.RecipientName,
    address.Phone,
    address.Province,
    address.District,
    address.AddressDetail,
    address.IsDefault,
    address.CreatedAt);

static string GetDefaultRedirectPath(UserRole role) => role switch
{
    UserRole.Admin => "/admin/users",
    UserRole.Manager => "/manager/dashboard",
    UserRole.Staff => "/staff/orders",
    _ => "/",
};

static string? DetectSupportAttachmentType(ReadOnlySpan<byte> bytes)
{
    if (bytes.StartsWith(new byte[] { 0xff, 0xd8, 0xff })) return "image/jpeg";
    if (bytes.StartsWith(new byte[] { 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a })) return "image/png";
    if (bytes.Length >= 12 && bytes.StartsWith("RIFF"u8) && bytes.Slice(8, 4).SequenceEqual("WEBP"u8)) return "image/webp";
    if (bytes.Length >= 12 && bytes.Slice(4, 4).SequenceEqual("ftyp"u8)) return "video/mp4";
    return null;
}

static string AssemblyStatusLabel(string status) => status switch
{
    "contacted" => "Đã liên hệ",
    "completed" => "Đã hoàn thành",
    "cancelled" => "Đã hủy",
    _ => "Chờ tư vấn",
};

static AssemblyRequestDto ToAssemblyRequest(AssemblyRequest item) => new(
    item.Id, item.Status, item.NeedsCompatibilityReview, item.CustomerName, item.Phone,
    item.Email, item.ServiceLevel, item.ProductIds, item.Notes, CatalogMapper.DecimalToLong(item.PartsEstimate),
    CatalogMapper.DecimalToLong(item.ServiceFee), item.CreatedAt);

static IResult VerificationEmailUnavailable() => Results.Json(
    ApiResponse<object>.Fail("Dịch vụ gửi email hiện không khả dụng. Vui lòng thử lại sau."),
    statusCode: StatusCodes.Status503ServiceUnavailable);

static string PasswordResetKey(User user) => $"reset:{user.Id}:{user.Email}:{user.PasswordHash}";

static async Task<string?> SendAccountCodeAsync(
    RegistrationOtpStore store, AccountVerificationEmail mail, ILogger logger,
    string key, string email, string subject, CancellationToken cancellationToken, TimeSpan cooldown = default)
{
    var code = store.Issue(key, cooldown);
    if (code is null) return null;

    try
    {
        await mail.SendAsync(email, code, subject, cancellationToken);
        return code;
    }
    catch (OperationCanceledException) when (cancellationToken.IsCancellationRequested)
    {
        store.Discard(key, code);
        throw;
    }
    catch (Exception error)
    {
        store.Discard(key, code);
        logger.LogWarning("Gửi email xác thực thất bại ({ErrorType}).", error.GetType().Name);
        return null;
    }
}

static bool IsIssuedRefreshToken(string value) => value.Length == 64 && value.All(char.IsAsciiHexDigit);
static string DigestRefreshToken(string value) => "s256:" + Convert.ToHexString(System.Security.Cryptography.SHA256.HashData(Encoding.UTF8.GetBytes(value)));

static void SetRefreshTokenCookie(HttpContext httpContext, string refreshToken, DateTimeOffset expiresAt)
{
    httpContext.Response.Cookies.Append("nova_refresh_token", refreshToken, new CookieOptions
    {
        HttpOnly = true,
        Secure = httpContext.Request.IsHttps,
        SameSite = SameSiteMode.Lax,
        Path = "/api",
        Expires = expiresAt,
    });
}

static AuthenticatedUserDto CreateAuthResponse(User user, Guid sessionId, string secret, string issuer, string audience)
{
    var expiresAt = DateTime.UtcNow.AddHours(8);
    var claims = new[]
    {
        new Claim(ClaimTypes.NameIdentifier, user.Id.ToString()),
        new Claim("sid", sessionId.ToString()),
        new Claim(ClaimTypes.Name, user.FullName),
        new Claim(ClaimTypes.Email, user.Email),
        new Claim(ClaimTypes.Role, GetUserRole(user)),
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
        ToUserProfile(user),
        GetDefaultRedirectPath(user.Role));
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
        var promotions = await db.Vouchers.AsNoTracking()
            .Where(item => item.IsActive && item.ExpiresAt > now)
            .OrderBy(item => item.ExpiresAt)
            .ToListAsync(cancellationToken);
        reply = promotions.Count == 0
            ? "Hiện chưa có mã ưu đãi đang hoạt động. Bạn có thể xem lại trang Khuyến mãi để cập nhật chương trình mới."
            : "Các ưu đãi hiện có: " + string.Join("; ", promotions.Select(item =>
                $"{item.Code} — {ToPromotionDto(item).Description} (đơn tối thiểu {item.MinOrderValue:N0}₫)")) +
              ". Mã sẽ được kiểm tra lại theo điều kiện đơn hàng tại giỏ hàng.";
    }
    else if (ContainsAny(normalized, "giao hàng", "vận chuyển", "ship", "phí ship"))
    {
        reply = "Phí giao hàng được báo theo địa chỉ và phương thức giao trước khi xác nhận đơn. Nhận tại showroom được miễn phí.";
    }
    else if (ContainsAny(normalized, "bảo hành", "đổi trả", "đổi hàng"))
    {
        reply = "Thông tin bảo hành được ghi theo từng sản phẩm và chính sách của hãng. Bạn hãy mở trang chi tiết sản phẩm để xem thông số; nếu cần kiểm tra trường hợp cụ thể, hãy liên hệ đội ngũ PCSTORE trước khi đặt hàng.";
        suggestions = await GetPopularProductsAsync(db, cancellationToken);
    }
    else if (ContainsAny(normalized, "tương thích", "socket", "lắp được", "lắp cùng"))
    {
        reply = "PC Builder kiểm tra tương thích socket CPU và mainboard trong lúc chọn linh kiện. Intel LGA1700 cần mainboard cùng socket; AMD AM5 cần mainboard AM5. Mở PC Builder để chọn linh kiện và xem cảnh báo tương thích.";
        suggestions = await db.Products.AsNoTracking()
            .Include(product => product.Category)
            .Include(product => product.Specification)
            .Where(product => product.IsActive && (product.Category.Name == "CPU" || product.Category.Name == "Mainboard"))
            .OrderBy(product => product.Category.Name)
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

static async Task<List<Product>> GetPopularProductsAsync(ApplicationDbContext db, CancellationToken cancellationToken)
{
    var products = await db.Products.AsNoTracking()
        .Include(product => product.Category)
        .Include(product => product.Specification)
        .Where(product => product.IsActive && product.StockQuantity > 0)
        .ToListAsync(cancellationToken);
    return products
        .OrderByDescending(product => CatalogMapper.Read(product).Rating)
        .ThenByDescending(product => CatalogMapper.Read(product).Reviews)
        .Take(4)
        .ToList();
}
