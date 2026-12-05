using System.Text.Json;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using NovaPc.Api.Models;
using NovaPc.Api.Services;

namespace NovaPc.Api.Data;

public static class StoreSeeder
{
    public static async Task SeedAsync(
        ApplicationDbContext db,
        IPasswordHasher<User>? passwordHasher = null,
        CancellationToken cancellationToken = default)
    {
        var now = DateTimeOffset.UtcNow;

        // Ensure orders status check constraint allows ReturnProcessing (UC10 RMA)
        // and ensure UC12 AI Prompt Configs & Fine-tune Datasets tables exist
        try
        {
            await db.Database.ExecuteSqlRawAsync(
                """
                UPDATE user_sessions SET refresh_token = 's256:' || upper(encode(sha256(convert_to(refresh_token, 'UTF8')), 'hex'))
                WHERE length(refresh_token) = 64 AND refresh_token ~ '^[0-9A-Fa-f]+$';
                ALTER TABLE orders DROP CONSTRAINT IF EXISTS chk_orders_status;
                ALTER TABLE orders ADD CONSTRAINT chk_orders_status CHECK (
                    lower(status) IN ('pending', 'confirmed', 'processing', 'shipping', 'delivered', 'cancelled', 'returned', 'return_processing', 'returnprocessing')
                );
                CREATE TABLE IF NOT EXISTS ai_prompt_configs (
                    id uuid PRIMARY KEY,
                    model_name varchar(100) NOT NULL,
                    system_prompt text NOT NULL,
                    temperature numeric(4,2) NOT NULL DEFAULT 0.25,
                    top_p numeric(4,2) NOT NULL DEFAULT 0.90,
                    max_tokens integer NOT NULL DEFAULT 1024,
                    scenario_type varchar(40) NOT NULL,
                    is_active boolean NOT NULL DEFAULT true,
                    updated_at timestamptz NOT NULL DEFAULT now()
                );
                CREATE TABLE IF NOT EXISTS ai_finetune_datasets (
                    id uuid PRIMARY KEY,
                    log_id uuid REFERENCES ai_consult_logs(id) ON DELETE SET NULL,
                    prompt text NOT NULL,
                    completion text NOT NULL,
                    status varchar(30) NOT NULL DEFAULT 'QUEUED',
                    created_at timestamptz NOT NULL DEFAULT now()
                );
                CREATE TABLE IF NOT EXISTS system_alert_configs (
                    id uuid PRIMARY KEY,
                    thresholds jsonb NOT NULL DEFAULT '{}'::jsonb,
                    notify_channels jsonb NOT NULL DEFAULT '{}'::jsonb,
                    is_active boolean NOT NULL DEFAULT true,
                    updated_at timestamptz NOT NULL DEFAULT now()
                );
                """,
                cancellationToken);
        }
        catch
        {
            // Ignore if table not yet created or non-PostgreSQL provider
        }

        // 0. Idempotent RBAC Test Accounts Seeding (Customer, Staff, Manager, Admin)
        if (passwordHasher is not null)
        {
            var existingEmails = new HashSet<string>(
                await db.Users.Select(u => u.Email).ToListAsync(cancellationToken),
                StringComparer.OrdinalIgnoreCase);

            var seedUsers = new (string Email, string Password, string FullName, string Phone, UserRole Role)[]
            {
                ("customer@pcstore.vn", "Customer@2026", "Nguyễn Văn Khách", "0987654321", UserRole.Customer),
                ("staff@pcstore.vn", "Staff@2026", "Trần Thị Nhân Viên", "0912345678", UserRole.Staff),
                ("manager@pcstore.vn", "Manager@2026", "Hoàng Quốc Quản Lý", "0971112222", UserRole.Manager),
                ("admin@pcstore.vn", "Admin@2026", "Phạm Minh Quản Trị", "0968889999", UserRole.Admin),
            };

            var addedUsers = 0;
            foreach (var account in seedUsers)
            {
                if (existingEmails.Contains(account.Email))
                {
                    continue;
                }

                var user = new User
                {
                    Id = Guid.NewGuid(),
                    Email = account.Email,
                    PasswordHash = string.Empty,
                    FullName = account.FullName,
                    Phone = account.Phone,
                    Role = account.Role,
                    IsActive = true,
                    CreatedAt = now,
                    UpdatedAt = now,
                };
                user.PasswordHash = passwordHasher.HashPassword(user, account.Password);
                db.Users.Add(user);
                existingEmails.Add(account.Email);
                addedUsers++;
            }

            if (addedUsers > 0)
            {
                await db.SaveChangesAsync(cancellationToken);
            }
        }

        // 1. Idempotent Categories Seeding
        var existingCategories = await db.Categories.ToListAsync(cancellationToken);
        var categories = existingCategories
            .GroupBy(category => category.Name, StringComparer.OrdinalIgnoreCase)
            .ToDictionary(group => group.Key, group => group.First(), StringComparer.OrdinalIgnoreCase);

        var newCategories = new List<Category>();
        foreach (var name in new[]
        {
            "PC Gaming",
            "PC Đồ họa - Workstation",
            "PC văn phòng",
            "Laptop",
            "Mini PC",
            "Chuột",
            "Bàn phím",
            "Linh kiện PC",
            "CPU",
            "Mainboard",
            "RAM",
            "Card màn hình",
            "SSD",
            "HDD",
            "Nguồn",
            "Case",
            "Tản nhiệt CPU",
            "Màn hình",
            "Gaming Gear",
        })
        {
            if (categories.ContainsKey(name))
            {
                continue;
            }

            var category = new Category
            {
                Id = Guid.NewGuid(),
                Name = name,
                Slug = name,
            };
            categories.Add(name, category);
            newCategories.Add(category);
        }

        var parts = categories["Linh kiện PC"];
        foreach (var childName in new[]
                 {
                     "CPU", "Mainboard", "RAM", "SSD", "HDD", "Card màn hình", "Nguồn", "Case", "Tản nhiệt CPU",
                 })
        {
            var category = categories[childName];
            if (category.ParentId is null && category.Id != parts.Id)
            {
                category.ParentId = parts.Id;
            }
        }

        if (newCategories.Count > 0)
        {
            db.Categories.AddRange(newCategories);
            await db.SaveChangesAsync(cancellationToken);
        }

        // 2. Idempotent Products Seeding (checks existing Slug & SKU so re-running never duplicates)
        var catalogPath = Path.Combine(AppContext.BaseDirectory, "catalog.json");

        if (File.Exists(catalogPath))
        {
            var catalog = JsonSerializer.Deserialize<List<CatalogSeed>>(
                await File.ReadAllTextAsync(catalogPath, cancellationToken),
                new JsonSerializerOptions(JsonSerializerDefaults.Web)) ?? [];

            var existingSlugs = new HashSet<string>(
                await db.Products.Select(p => p.Slug).ToListAsync(cancellationToken),
                StringComparer.OrdinalIgnoreCase);
            var existingSkus = new HashSet<string>(
                await db.Products.Select(p => p.Sku).ToListAsync(cancellationToken),
                StringComparer.OrdinalIgnoreCase);

            var addedProducts = 0;
            foreach (var item in catalog)
            {
                if (!categories.TryGetValue(item.Category, out var category))
                {
                    continue;
                }

                var sku = string.IsNullOrWhiteSpace(item.Sku) ? item.Id : item.Sku;
                if (existingSlugs.Contains(item.Id) || existingSkus.Contains(sku))
                {
                    continue;
                }

                var product = new Product
                {
                    Id = Guid.NewGuid(),
                    CategoryId = category.Id,
                    Name = item.Name,
                    Slug = item.Id,
                    Sku = sku,
                    Price = item.Price,
                    Brand = item.Brand,
                    StockQuantity = Math.Max(0, item.InStock),
                    ThumbnailUrl = string.IsNullOrWhiteSpace(item.Image) ? "/images/catalog-placeholder.svg" : item.Image,
                    SourceUrl = item.SourceUrl,
                    IsActive = true,
                    CreatedAt = now,
                    UpdatedAt = now,
                };

                var details = new CatalogDetails
                {
                    Type = item.Type,
                    OldPrice = item.OldPrice,
                    Warranty = item.Warranty,
                    Badge = item.Badge,
                    Rating = item.Rating,
                    Reviews = item.Reviews,
                    Description = item.Description,
                    Socket = item.Socket,
                    RamType = item.RamType,
                    Wattage = item.Wattage,
                    Specs = item.Specs ?? [],
                };
                CatalogMapper.Write(product, details);

                var gallery = item.Images.Prepend(product.ThumbnailUrl)
                    .Where(url => !string.IsNullOrWhiteSpace(url)).Distinct().Take(5).ToList();
                for (var index = 0; index < gallery.Count; index++)
                {
                    product.Images.Add(new ProductImage
                    {
                        Id = Guid.NewGuid(),
                        ImageUrl = gallery[index]!,
                        AltText = item.Name,
                        DisplayOrder = index,
                        IsPrimary = index == 0,
                    });
                }

                product.Embeddings.Add(new ProductEmbedding
                {
                    Id = Guid.NewGuid(),
                    ContentChunk = $"{item.Name}. {item.Description}",
                    Embedding = AIPipelineRAG.GenerateEmbedding($"{item.Name} {item.Type} {item.Brand} {item.Description}"),
                });

                db.Products.Add(product);
                existingSlugs.Add(item.Id);
                existingSkus.Add(sku);
                addedProducts++;
            }

            if (addedProducts > 0)
            {
                await db.SaveChangesAsync(cancellationToken);
            }
        }

        // 3. Idempotent Compatibility Rules Seeding
        var existingRuleTypes = new HashSet<string>(
            await db.CompatibilityRules.Select(r => r.RuleType).ToListAsync(cancellationToken),
            StringComparer.OrdinalIgnoreCase);

        if (!existingRuleTypes.Contains("socket")
            && categories.TryGetValue("CPU", out var cpu)
            && categories.TryGetValue("Mainboard", out var board))
        {
            db.CompatibilityRules.Add(new CompatibilityRule
            {
                Id = Guid.NewGuid(),
                CategoryAId = cpu.Id,
                CategoryBId = board.Id,
                RuleType = "socket",
                RuleExpression = SpecJson.Of(new { field = "socket", op = "equals" }),
            });
        }

        if (!existingRuleTypes.Contains("ram_type")
            && categories.TryGetValue("Mainboard", out var mbCat)
            && categories.TryGetValue("RAM", out var ramCat))
        {
            db.CompatibilityRules.Add(new CompatibilityRule
            {
                Id = Guid.NewGuid(),
                CategoryAId = mbCat.Id,
                CategoryBId = ramCat.Id,
                RuleType = "ram_type",
                RuleExpression = SpecJson.Of(new { field = "ramType", op = "equals" }),
            });
        }

        // 4. Idempotent Vouchers Seeding
        var existingVouchers = new HashSet<string>(
            await db.Vouchers.Select(v => v.Code).ToListAsync(cancellationToken),
            StringComparer.OrdinalIgnoreCase);

        var seedVouchers = new[]
        {
            new Voucher
            {
                Id = Guid.NewGuid(),
                Code = "PCSTORE5",
                DiscountPercent = 5,
                MaxDiscount = 1_000_000,
                MinOrderValue = 5_000_000,
                ExpiresAt = new DateTimeOffset(2026, 12, 31, 16, 59, 59, TimeSpan.Zero),
                IsActive = true,
            },
            new Voucher
            {
                Id = Guid.NewGuid(),
                Code = "PCSTORE500",
                DiscountPercent = 0,
                MaxDiscount = 500_000,
                MinOrderValue = 10_000_000,
                ExpiresAt = new DateTimeOffset(2026, 12, 31, 16, 59, 59, TimeSpan.Zero),
                IsActive = true,
            },
            new Voucher
            {
                Id = Guid.NewGuid(),
                Code = "GAME500",
                DiscountPercent = 0,
                MaxDiscount = 500_000,
                MinOrderValue = 15_000_000,
                ExpiresAt = new DateTimeOffset(2026, 12, 31, 16, 59, 59, TimeSpan.Zero),
                IsActive = true,
            },
        };

        foreach (var voucher in seedVouchers)
        {
            if (!existingVouchers.Contains(voucher.Code))
            {
                db.Vouchers.Add(voucher);
            }
        }

        await db.SaveChangesAsync(cancellationToken);

        // 5. Idempotent Sample Orders & Support Tickets Seeding (for Staff Workspace & Customer testing)
        var customerUser = passwordHasher is null ? null : await db.Users.FirstOrDefaultAsync(u => u.Email == "customer@pcstore.vn", cancellationToken);
        var staffUser = passwordHasher is null ? null : await db.Users.FirstOrDefaultAsync(u => u.Email == "staff@pcstore.vn", cancellationToken);
        var sampleProducts = await db.Products.Where(p => p.IsActive).OrderBy(p => p.Name).Take(8).ToListAsync(cancellationToken);

        if (customerUser is not null && sampleProducts.Count >= 4 && !await db.Orders.AnyAsync(cancellationToken))
        {
            var order1 = new Order
            {
                Id = Guid.NewGuid(),
                UserId = customerUser.Id,
                TotalAmount = sampleProducts[0].Price,
                DiscountAmount = 0,
                ShippingFee = 0,
                FinalAmount = sampleProducts[0].Price,
                Status = OrderStatus.Pending,
                ShippingAddress = CatalogMapper.WriteShipping(new ShippingSnapshot
                {
                    Name = customerUser.FullName,
                    Phone = customerUser.Phone ?? "0987654321",
                    Email = customerUser.Email,
                    Address = "Số 128 Thái Hà, Đống Đa, Hà Nội",
                    Note = "Giao giờ hành chính, gọi trước 15 phút",
                }),
                CreatedAt = now.AddMinutes(-25),
                UpdatedAt = now.AddMinutes(-25),
            };
            order1.Items.Add(new OrderItem { Id = Guid.NewGuid(), ProductId = sampleProducts[0].Id, Quantity = 1, UnitPrice = sampleProducts[0].Price });
            order1.Payments.Add(new PaymentTransaction { Id = Guid.NewGuid(), PaymentMethod = "COD - Thanh toán khi nhận hàng", Amount = order1.FinalAmount, Status = "pending" });

            var order2Total = sampleProducts[1].Price + sampleProducts[2].Price;
            var order2 = new Order
            {
                Id = Guid.NewGuid(),
                UserId = customerUser.Id,
                TotalAmount = order2Total,
                DiscountAmount = 0,
                ShippingFee = 0,
                FinalAmount = order2Total,
                Status = OrderStatus.Pending,
                ShippingAddress = CatalogMapper.WriteShipping(new ShippingSnapshot
                {
                    Name = "Lê Hoàng Minh",
                    Phone = "0934567890",
                    Email = "hoangminh@gmail.com",
                    Address = "45 Nguyễn Thị Minh Khai, Quận 1, TP. Hồ Chí Minh",
                    Note = "Kiểm tra kỹ tem bảo hành chính hãng",
                }),
                CreatedAt = now.AddHours(-1),
                UpdatedAt = now.AddHours(-1),
            };
            order2.Items.Add(new OrderItem { Id = Guid.NewGuid(), ProductId = sampleProducts[1].Id, Quantity = 1, UnitPrice = sampleProducts[1].Price });
            order2.Items.Add(new OrderItem { Id = Guid.NewGuid(), ProductId = sampleProducts[2].Id, Quantity = 1, UnitPrice = sampleProducts[2].Price });
            order2.Payments.Add(new PaymentTransaction { Id = Guid.NewGuid(), PaymentMethod = "Chuyển khoản ngân hàng QR", Amount = order2.FinalAmount, Status = "success", PaidAt = now.AddMinutes(-55) });

            var order3 = new Order
            {
                Id = Guid.NewGuid(),
                UserId = customerUser.Id,
                TotalAmount = sampleProducts[3].Price * 2,
                DiscountAmount = 0,
                ShippingFee = 0,
                FinalAmount = sampleProducts[3].Price * 2,
                Status = OrderStatus.Processing,
                ShippingAddress = CatalogMapper.WriteShipping(new ShippingSnapshot
                {
                    Name = customerUser.FullName,
                    Phone = customerUser.Phone ?? "0987654321",
                    Email = customerUser.Email,
                    Address = "Số 128 Thái Hà, Đống Đa, Hà Nội",
                    Note = "Lắp sẵn vào case và cài Windows giúp mình",
                }),
                CreatedAt = now.AddHours(-3),
                UpdatedAt = now.AddHours(-2),
            };
            order3.Items.Add(new OrderItem { Id = Guid.NewGuid(), ProductId = sampleProducts[3].Id, Quantity = 2, UnitPrice = sampleProducts[3].Price });
            order3.Payments.Add(new PaymentTransaction { Id = Guid.NewGuid(), PaymentMethod = "vietqr", Amount = order3.FinalAmount, Status = "success", PaidAt = now.AddHours(-3) });

            var order4 = new Order
            {
                Id = Guid.NewGuid(),
                UserId = customerUser.Id,
                TotalAmount = sampleProducts[0].Price,
                DiscountAmount = 0,
                ShippingFee = 0,
                FinalAmount = sampleProducts[0].Price,
                Status = OrderStatus.Delivered,
                ShippingAddress = CatalogMapper.WriteShipping(new ShippingSnapshot
                {
                    Name = "Phạm Tuấn Anh",
                    Phone = "0909888777",
                    Email = "tuananh.pc@gmail.com",
                    Address = "210 Cầu Giấy, Hà Nội",
                    Note = "",
                }),
                CreatedAt = now.AddHours(-5),
                UpdatedAt = now.AddHours(-1),
            };
            order4.Items.Add(new OrderItem { Id = Guid.NewGuid(), ProductId = sampleProducts[0].Id, Quantity = 1, UnitPrice = sampleProducts[0].Price });
            order4.Payments.Add(new PaymentTransaction { Id = Guid.NewGuid(), PaymentMethod = "COD - Thanh toán khi nhận hàng", Amount = order4.FinalAmount, Status = "success", PaidAt = now.AddHours(-1) });

            db.Orders.AddRange(order1, order2, order3, order4);
            await db.SaveChangesAsync(cancellationToken);
        }

        if (customerUser is not null && !await db.SupportTickets.AnyAsync(cancellationToken))
        {
            var ticket1 = new SupportTicket
            {
                Id = Guid.NewGuid(),
                UserId = customerUser.Id,
                IssueType = "Tư vấn cấu hình PC Gaming 25 triệu",
                Status = TicketStatus.Open,
                CreatedAt = now.AddMinutes(-18),
                UpdatedAt = now.AddMinutes(-18),
            };
            ticket1.Messages.Add(new SupportMessage
            {
                Id = Guid.NewGuid(),
                SenderId = customerUser.Id,
                Message = "Chào shop, mình có ngân sách khoảng 25 triệu cần build PC chơi Valorant, Cyberpunk 2077 2K và render nhẹ. Shop tư vấn giúp mình combo CPU + VGA tối ưu với ạ.",
                SentAt = now.AddMinutes(-18),
            });

            var ticket2 = new SupportTicket
            {
                Id = Guid.NewGuid(),
                UserId = customerUser.Id,
                IssueType = "Kiểm tra tương thích Mainboard & RAM DDR5",
                Status = TicketStatus.Open,
                CreatedAt = now.AddMinutes(-45),
                UpdatedAt = now.AddMinutes(-45),
            };
            ticket2.Messages.Add(new SupportMessage
            {
                Id = Guid.NewGuid(),
                SenderId = customerUser.Id,
                Message = "Mainboard B760M DDR5 bên shop có hỗ trợ XMP bus 6000MHz cho kit RAM Corsair Vengeance 32GB không ạ? Có sẵn hàng tại showroom Hà Nội không?",
                SentAt = now.AddMinutes(-45),
            });

            var ticket3 = new SupportTicket
            {
                Id = Guid.NewGuid(),
                UserId = customerUser.Id,
                IssueType = "Chính sách bảo hành đổi mới 30 ngày",
                Status = TicketStatus.Resolved,
                ResolutionNotes = "Đã giải thích chính sách bảo hành 1 đổi 1 trong 30 ngày đầu.",
                CreatedAt = now.AddHours(-4),
                UpdatedAt = now.AddHours(-3),
            };
            ticket3.Messages.Add(new SupportMessage
            {
                Id = Guid.NewGuid(),
                SenderId = customerUser.Id,
                Message = "Shop cho mình hỏi mua VGA mới nếu lỗi trong tháng đầu có được đổi mới luôn không?",
                SentAt = now.AddHours(-4),
            });
            if (staffUser is not null)
            {
                ticket3.Messages.Add(new SupportMessage
                {
                    Id = Guid.NewGuid(),
                    SenderId = staffUser.Id,
                    Message = "Dạ chào anh, tất cả linh kiện VGA chính hãng tại PCSTORE đều hỗ trợ 1 đổi 1 trong 30 ngày đầu nếu có lỗi từ nhà sản xuất và bảo hành chính hãng 36 tháng ạ.",
                    SentAt = now.AddHours(-3),
                });
            }

            db.SupportTickets.AddRange(ticket1, ticket2, ticket3);
            await db.SaveChangesAsync(cancellationToken);
        }

        // 6. Idempotent UC12 AI Prompt Configs & Sample Consult Logs Seeding
        try
        {
            if (!await db.AiPromptConfigs.AnyAsync(cancellationToken))
            {
                db.AiPromptConfigs.AddRange(
                    new AiPromptConfig
                    {
                        Id = Guid.NewGuid(),
                        ModelName = "gemini-3.5-flash-lite",
                        ScenarioType = "gaming",
                        SystemPrompt = "Bạn là chuyên gia tư vấn PC Gaming của PCSTORE.VN. Ưu tiên phân bổ 35-40% ngân sách cho VGA, đảm bảo không nghẽn cổ chai CPU/GPU, chỉ đề xuất linh kiện còn tồn kho và đạt chuẩn 4-Layer Compatibility Engine.",
                        Temperature = 0.25m,
                        TopP = 0.90m,
                        MaxTokens = 1024,
                        IsActive = true,
                        UpdatedAt = now,
                    },
                    new AiPromptConfig
                    {
                        Id = Guid.NewGuid(),
                        ModelName = "gemini-3.5-flash-lite",
                        ScenarioType = "graphics",
                        SystemPrompt = "Bạn là kỹ sư Workstation & Đồ họa 3D của PCSTORE.VN. Ưu tiên CPU đa nhân, RAM tối thiểu 32GB Dual-Channel và VGA NVIDIA có VRAM lớn cho Blender, Premiere, After Effects.",
                        Temperature = 0.20m,
                        TopP = 0.85m,
                        MaxTokens = 1200,
                        IsActive = true,
                        UpdatedAt = now,
                    },
                    new AiPromptConfig
                    {
                        Id = Guid.NewGuid(),
                        ModelName = "gemini-3.5-flash-lite",
                        ScenarioType = "office",
                        SystemPrompt = "Bạn là tư vấn viên PC Văn phòng & Học tập của PCSTORE.VN. Ưu tiên sự ổn định, tiết kiệm điện, SSD NVMe tốc độ cao và khả năng nâng cấp dễ dàng.",
                        Temperature = 0.30m,
                        TopP = 0.90m,
                        MaxTokens = 800,
                        IsActive = true,
                        UpdatedAt = now,
                    });
                await db.SaveChangesAsync(cancellationToken);
            }

            if (!await db.AiConsultLogs.AnyAsync(cancellationToken))
            {
                db.AiConsultLogs.AddRange(
                    new AIConsultLog
                    {
                        Id = Guid.NewGuid(),
                        UserId = customerUser?.Id,
                        PromptText = "Tư vấn PC Gaming 18 triệu chơi Valorant và Cyberpunk 2077 mượt",
                        AiResponseText = "Đề xuất combo Intel Core i5-13400F + Main B760M + RAM 16GB + RTX 4060 8GB + SSD 1TB + PSU 650W tương thích 100%.",
                        UserRating = 5,
                        CreatedAt = now.AddHours(-3),
                    },
                    new AIConsultLog
                    {
                        Id = Guid.NewGuid(),
                        UserId = customerUser?.Id,
                        PromptText = "Build PC Render 3D Blender ngân sách 32 triệu",
                        AiResponseText = "Đề xuất Core i5-14600KF + RTX 4070 Super + RAM 32GB DDR5 + Nguồn 750W Gold đạt headroom 25%.",
                        UserRating = 5,
                        CreatedAt = now.AddHours(-2),
                    },
                    new AIConsultLog
                    {
                        Id = Guid.NewGuid(),
                        UserId = customerUser?.Id,
                        PromptText = "PC đồ họa 4K chuyên nghiệp giá 9 triệu",
                        AiResponseText = "Đề xuất cấu hình văn phòng cơ bản chưa có VGA rời.",
                        UserRating = 1,
                        CreatedAt = now.AddMinutes(-35),
                    });
                await db.SaveChangesAsync(cancellationToken);
            }

            if (!await db.SystemAlertConfigs.AnyAsync(cancellationToken))
            {
                db.SystemAlertConfigs.Add(new SystemAlertConfig
                {
                    Id = Guid.NewGuid(),
                    Thresholds = SpecJson.Of(new { cpuPercent = 85, ramPercent = 90, dbPoolPercent = 80, errors5xxPerMin = 10 }),
                    NotifyChannels = SpecJson.Of(new { emailEnabled = true, email = "admin@pcstore.vn", telegramEnabled = false, telegramWebhook = "", discordEnabled = false, discordWebhook = "" }),
                    IsActive = true,
                    UpdatedAt = now,
                });
                await db.SaveChangesAsync(cancellationToken);
            }
        }
        catch
        {
            // Ignore if optional UC12 tables are unavailable
        }
    }

    private sealed class CatalogSeed
    {
        public string Id { get; set; } = "";
        public string? Sku { get; set; }
        public string? Brand { get; set; }
        public string Category { get; set; } = "";
        public string Type { get; set; } = "";
        public string Name { get; set; } = "";
        public string Image { get; set; } = "";
        public List<string> Images { get; set; } = [];
        public string? SourceUrl { get; set; }
        public string? Warranty { get; set; }
        public long Price { get; set; }
        public long OldPrice { get; set; }
        public string Badge { get; set; } = "";
        public decimal Rating { get; set; }
        public int Reviews { get; set; }
        public string Description { get; set; } = "";
        public int InStock { get; set; }
        public string? Socket { get; set; }
        public string? RamType { get; set; }
        public int? Wattage { get; set; }
        public string[]? Specs { get; set; }
    }
}
