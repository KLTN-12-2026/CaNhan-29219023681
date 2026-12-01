using Microsoft.EntityFrameworkCore;
using NovaPc.Api.Models;

namespace NovaPc.Api.Data;

public sealed class ApplicationDbContext(DbContextOptions<ApplicationDbContext> options) : DbContext(options)
{
    public DbSet<User> Users => Set<User>();
    public DbSet<UserSession> UserSessions => Set<UserSession>();
    public DbSet<UserAddress> UserAddresses => Set<UserAddress>();
    public DbSet<Category> Categories => Set<Category>();
    public DbSet<Product> Products => Set<Product>();
    public DbSet<ProductSpecification> ProductSpecifications => Set<ProductSpecification>();
    public DbSet<ProductImage> ProductImages => Set<ProductImage>();
    public DbSet<Cpu> Cpus => Set<Cpu>();
    public DbSet<Mainboard> Mainboards => Set<Mainboard>();
    public DbSet<Ram> Rams => Set<Ram>();
    public DbSet<Gpu> Gpus => Set<Gpu>();
    public DbSet<Ssd> Ssds => Set<Ssd>();
    public DbSet<Hdd> Hdds => Set<Hdd>();
    public DbSet<Psu> Psus => Set<Psu>();
    public DbSet<PcCase> Cases => Set<PcCase>();
    public DbSet<CpuCooler> CpuCoolers => Set<CpuCooler>();
    public DbSet<ProductEmbedding> ProductEmbeddings => Set<ProductEmbedding>();
    public DbSet<CompatibilityRule> CompatibilityRules => Set<CompatibilityRule>();
    public DbSet<Cart> Carts => Set<Cart>();
    public DbSet<CartItem> CartItems => Set<CartItem>();
    public DbSet<Voucher> Vouchers => Set<Voucher>();
    public DbSet<Order> Orders => Set<Order>();
    public DbSet<OrderItem> OrderItems => Set<OrderItem>();
    public DbSet<PaymentTransaction> PaymentTransactions => Set<PaymentTransaction>();
    public DbSet<RmaRequest> RmaRequests => Set<RmaRequest>();
    public DbSet<AIConsultLog> AiConsultLogs => Set<AIConsultLog>();
    public DbSet<SupportTicket> SupportTickets => Set<SupportTicket>();
    public DbSet<SupportAttachment> SupportAttachments => Set<SupportAttachment>();
    public DbSet<SupportMessage> SupportMessages => Set<SupportMessage>();
    public DbSet<AssemblyRequest> AssemblyRequests => Set<AssemblyRequest>();
    public DbSet<PCBuildSession> PcBuildSessions => Set<PCBuildSession>();
    public DbSet<SystemAuditLog> SystemAuditLogs => Set<SystemAuditLog>();
    public DbSet<SystemBackup> SystemBackups => Set<SystemBackup>();
    public DbSet<AiPromptConfig> AiPromptConfigs => Set<AiPromptConfig>();
    public DbSet<AiFinetuneDataset> AiFinetuneDatasets => Set<AiFinetuneDataset>();
    public DbSet<SystemAlertConfig> SystemAlertConfigs => Set<SystemAlertConfig>();

    public static string Translate(string value, string from, string to) =>
        throw new NotSupportedException("This function is evaluated by PostgreSQL.");

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        modelBuilder.HasDbFunction(typeof(ApplicationDbContext).GetMethod(nameof(Translate))!)
            .HasName("translate").IsBuiltIn();

        modelBuilder.Entity<User>(entity =>
        {
            entity.ToTable("users");
            entity.Property(user => user.Email).HasMaxLength(255).IsRequired();
            entity.Property(user => user.PasswordHash).IsRequired();
            entity.Property(user => user.FullName).HasMaxLength(100).IsRequired();
            entity.Property(user => user.Phone).HasMaxLength(20);
            entity.Property(user => user.AvatarUrl).HasColumnType("text");
            entity.Property(user => user.Role).HasConversion<string>().HasMaxLength(20);
            entity.HasIndex(user => user.Email).IsUnique();
        });

        modelBuilder.Entity<UserSession>(entity =>
        {
            entity.ToTable("user_sessions");
            entity.Property(session => session.RefreshToken).IsRequired();
            entity.Property(session => session.IpAddress).HasMaxLength(45);
            entity.Property(session => session.UserAgent).HasColumnType("text");
            entity.HasOne(session => session.User).WithMany(user => user.Sessions).HasForeignKey(session => session.UserId);
            entity.HasIndex(session => session.RefreshToken).IsUnique();
        });

        modelBuilder.Entity<UserAddress>(entity =>
        {
            entity.ToTable("user_addresses");
            entity.Property(address => address.RecipientName).HasMaxLength(100).IsRequired();
            entity.Property(address => address.Phone).HasMaxLength(20).IsRequired();
            entity.Property(address => address.Province).HasMaxLength(100).IsRequired();
            entity.Property(address => address.District).HasMaxLength(100).IsRequired();
            entity.Property(address => address.AddressDetail).HasColumnType("text").IsRequired();
            entity.HasOne(address => address.User).WithMany(user => user.Addresses).HasForeignKey(address => address.UserId);
        });

        modelBuilder.Entity<Category>(entity =>
        {
            entity.ToTable("categories");
            entity.Property(category => category.Name).HasMaxLength(255).IsRequired();
            entity.Property(category => category.Slug).HasMaxLength(255).IsRequired();
            entity.HasIndex(category => category.Slug).IsUnique();
            entity.HasOne(category => category.Parent)
                .WithMany(category => category.Children)
                .HasForeignKey(category => category.ParentId)
                .OnDelete(DeleteBehavior.Restrict);
        });

        modelBuilder.Entity<Product>(entity =>
        {
            entity.ToTable("products");
            entity.Property(product => product.Name).HasMaxLength(255).IsRequired();
            entity.Property(product => product.Slug).HasMaxLength(255).IsRequired();
            entity.Property(product => product.Sku).HasMaxLength(100).IsRequired();
            entity.Property(product => product.Price).HasPrecision(12, 2);
            entity.Property(product => product.Brand).HasMaxLength(100);
            entity.Property(product => product.ThumbnailUrl).HasColumnType("text");
            entity.Property(product => product.SourceUrl).HasColumnType("text");
            entity.HasIndex(product => product.Slug).IsUnique();
            entity.HasIndex(product => product.Sku).IsUnique();
            entity.HasOne(product => product.Category).WithMany(category => category.Products)
                .HasForeignKey(product => product.CategoryId).OnDelete(DeleteBehavior.Restrict);
        });

        modelBuilder.Entity<Cpu>(entity =>
        {
            entity.ToTable("cpus");
            entity.HasKey(cpu => cpu.CpuId);
            entity.Property(cpu => cpu.CpuId).HasColumnName("cpu_id").UseIdentityByDefaultColumn();
            entity.Property(cpu => cpu.ProductId).HasColumnName("product_id");
            entity.Property(cpu => cpu.ModelName).HasColumnName("model_name").HasMaxLength(150).IsRequired();
            entity.Property(cpu => cpu.Brand).HasColumnName("brand").HasMaxLength(50).IsRequired();
            entity.Property(cpu => cpu.Series).HasColumnName("series").HasMaxLength(50);
            entity.Property(cpu => cpu.Architecture).HasColumnName("architecture").HasMaxLength(50);
            entity.Property(cpu => cpu.Socket).HasColumnName("socket").HasMaxLength(30).IsRequired();
            entity.Property(cpu => cpu.TotalCores).HasColumnName("total_cores");
            entity.Property(cpu => cpu.PCores).HasColumnName("p_cores");
            entity.Property(cpu => cpu.ECores).HasColumnName("e_cores");
            entity.Property(cpu => cpu.Threads).HasColumnName("threads");
            entity.Property(cpu => cpu.BaseClockGhz).HasColumnName("base_clock_ghz").HasPrecision(4, 2);
            entity.Property(cpu => cpu.BoostClockGhz).HasColumnName("boost_clock_ghz").HasPrecision(4, 2);
            entity.Property(cpu => cpu.L2CacheMb).HasColumnName("l2_cache_mb").HasPrecision(6, 2);
            entity.Property(cpu => cpu.L3CacheMb).HasColumnName("l3_cache_mb").HasPrecision(6, 2);
            entity.Property(cpu => cpu.TdpWatts).HasColumnName("tdp_watts");
            entity.Property(cpu => cpu.MaxTdpWatts).HasColumnName("max_tdp_watts");
            entity.Property(cpu => cpu.LithographyNm).HasColumnName("lithography_nm").HasMaxLength(30);
            entity.Property(cpu => cpu.IntegratedGraphics).HasColumnName("integrated_graphics").HasMaxLength(100);
            entity.Property(cpu => cpu.SupportedRam).HasColumnName("supported_ram").HasMaxLength(50);
            entity.Property(cpu => cpu.PcieVersion).HasColumnName("pcie_version").HasMaxLength(20);
            entity.Property(cpu => cpu.ReleaseYear).HasColumnName("release_year");
            entity.Property(cpu => cpu.PriceUsd).HasColumnName("price_usd").HasPrecision(10, 2);
            entity.HasIndex(cpu => cpu.ModelName).IsUnique();
            entity.HasIndex(cpu => new { cpu.Brand, cpu.Socket });
            entity.HasOne(cpu => cpu.Product)
                .WithOne(product => product.Cpu)
                .HasForeignKey<Cpu>(cpu => cpu.ProductId)
                .OnDelete(DeleteBehavior.SetNull);
        });

        modelBuilder.Entity<Mainboard>(entity =>
        {
            entity.ToTable("mainboards");
            entity.HasKey(mainboard => mainboard.Id);
            entity.Property(mainboard => mainboard.Id).HasColumnName("mainboard_id");
            entity.Property(mainboard => mainboard.ProductId).HasColumnName("product_id");
            entity.Property(mainboard => mainboard.ModelName).HasColumnName("model_name").HasMaxLength(120).IsRequired();
            entity.Property(mainboard => mainboard.Brand).HasColumnName("brand").HasMaxLength(50).IsRequired();
            entity.Property(mainboard => mainboard.Chipset).HasColumnName("chipset").HasMaxLength(30).IsRequired();
            entity.Property(mainboard => mainboard.Socket).HasColumnName("socket").HasMaxLength(30).IsRequired();
            entity.Property(mainboard => mainboard.FormFactor).HasColumnName("form_factor").HasMaxLength(20).IsRequired();
            entity.Property(mainboard => mainboard.RamType).HasColumnName("ram_type").HasMaxLength(10).IsRequired();
            entity.Property(mainboard => mainboard.RamSlots).HasColumnName("ram_slots");
            entity.Property(mainboard => mainboard.MaxRamGb).HasColumnName("max_ram_gb");
            entity.Property(mainboard => mainboard.MaxRamSpeedMhz).HasColumnName("max_ram_speed_mhz");
            entity.Property(mainboard => mainboard.PcieX16Slots).HasColumnName("pcie_x16_slots");
            entity.Property(mainboard => mainboard.PcieVersion).HasColumnName("pcie_version").HasMaxLength(20);
            entity.Property(mainboard => mainboard.M2Slots).HasColumnName("m2_slots");
            entity.Property(mainboard => mainboard.SataPorts).HasColumnName("sata_ports");
            entity.Property(mainboard => mainboard.VrmPhases).HasColumnName("vrm_phases").HasMaxLength(30);
            entity.Property(mainboard => mainboard.HasWifi).HasColumnName("has_wifi");
            entity.Property(mainboard => mainboard.WifiStandard).HasColumnName("wifi_standard").HasMaxLength(30);
            entity.Property(mainboard => mainboard.LanSpeed).HasColumnName("lan_speed").HasMaxLength(20);
            entity.Property(mainboard => mainboard.AudioCodec).HasColumnName("audio_codec").HasMaxLength(50);
            entity.Property(mainboard => mainboard.ReleaseYear).HasColumnName("release_year");
            entity.Property(mainboard => mainboard.PriceUsd).HasColumnName("price_usd").HasPrecision(10, 2);
            entity.HasIndex(mainboard => mainboard.ModelName).IsUnique();
            entity.HasIndex(mainboard => new { mainboard.Brand, mainboard.Chipset });
            entity.HasIndex(mainboard => mainboard.Socket);
            entity.HasOne(mainboard => mainboard.Product)
                .WithOne(product => product.Mainboard)
                .HasForeignKey<Mainboard>(mainboard => mainboard.ProductId)
                .OnDelete(DeleteBehavior.SetNull);
        });

        modelBuilder.Entity<Ram>(entity =>
        {
            entity.ToTable("rams");
            entity.HasKey(ram => ram.Id);
            entity.Property(ram => ram.Id).HasColumnName("ram_id");
            entity.Property(ram => ram.ProductId).HasColumnName("product_id");
            entity.Property(ram => ram.ModelName).HasColumnName("model_name").HasMaxLength(120).IsRequired();
            entity.Property(ram => ram.Brand).HasColumnName("brand").HasMaxLength(50).IsRequired();
            entity.Property(ram => ram.Series).HasColumnName("series").HasMaxLength(50);
            entity.Property(ram => ram.RamType).HasColumnName("ram_type").HasMaxLength(10).IsRequired();
            entity.Property(ram => ram.FormFactor).HasColumnName("form_factor").HasMaxLength(20).IsRequired();
            entity.Property(ram => ram.TotalCapacityGb).HasColumnName("total_capacity_gb");
            entity.Property(ram => ram.StickCount).HasColumnName("stick_count");
            entity.Property(ram => ram.CapacityPerStickGb).HasColumnName("capacity_per_stick_gb");
            entity.Property(ram => ram.SpeedMhz).HasColumnName("speed_mhz");
            entity.Property(ram => ram.CasLatency).HasColumnName("cas_latency");
            entity.Property(ram => ram.Timings).HasColumnName("timings").HasMaxLength(30);
            entity.Property(ram => ram.Voltage).HasColumnName("voltage").HasPrecision(4, 2);
            entity.Property(ram => ram.OverclockProfile).HasColumnName("overclock_profile").HasMaxLength(50);
            entity.Property(ram => ram.EccSupport).HasColumnName("ecc_support");
            entity.Property(ram => ram.HasHeatsink).HasColumnName("has_heatsink");
            entity.Property(ram => ram.HasRgb).HasColumnName("has_rgb");
            entity.Property(ram => ram.Color).HasColumnName("color").HasMaxLength(30);
            entity.Property(ram => ram.ReleaseYear).HasColumnName("release_year");
            entity.Property(ram => ram.PriceUsd).HasColumnName("price_usd").HasPrecision(10, 2);
            entity.HasIndex(ram => ram.ModelName).IsUnique();
            entity.HasIndex(ram => new { ram.Brand, ram.Series });
            entity.HasIndex(ram => ram.RamType);
            entity.HasOne(ram => ram.Product)
                .WithOne(product => product.Ram)
                .HasForeignKey<Ram>(ram => ram.ProductId)
                .OnDelete(DeleteBehavior.SetNull);
        });

        modelBuilder.Entity<Gpu>(entity =>
        {
            entity.ToTable("gpus");
            entity.HasKey(gpu => gpu.GpuId);
            entity.Property(gpu => gpu.GpuId).HasColumnName("gpu_id").UseIdentityByDefaultColumn();
            entity.Property(gpu => gpu.ProductId).HasColumnName("product_id");
            entity.Property(gpu => gpu.ModelName).HasColumnName("model_name");
            entity.Property(gpu => gpu.ChipsetBrand).HasColumnName("chipset_brand");
            entity.Property(gpu => gpu.BoardPartner).HasColumnName("board_partner");
            entity.Property(gpu => gpu.Chipset).HasColumnName("chipset");
            entity.Property(gpu => gpu.Architecture).HasColumnName("architecture");
            entity.Property(gpu => gpu.CoresCount).HasColumnName("cores_count");
            entity.Property(gpu => gpu.BaseClockMhz).HasColumnName("base_clock_mhz");
            entity.Property(gpu => gpu.BoostClockMhz).HasColumnName("boost_clock_mhz");
            entity.Property(gpu => gpu.VramGb).HasColumnName("vram_gb");
            entity.Property(gpu => gpu.VramType).HasColumnName("vram_type");
            entity.Property(gpu => gpu.MemoryBusBit).HasColumnName("memory_bus_bit");
            entity.Property(gpu => gpu.PcieInterface).HasColumnName("pcie_interface");
            entity.Property(gpu => gpu.DisplayOutputs).HasColumnName("display_outputs");
            entity.Property(gpu => gpu.TdpWatts).HasColumnName("tdp_watts");
            entity.Property(gpu => gpu.RecommendedPsuWatts).HasColumnName("recommended_psu_watts");
            entity.Property(gpu => gpu.PowerConnectors).HasColumnName("power_connectors");
            entity.Property(gpu => gpu.LengthMm).HasColumnName("length_mm");
            entity.Property(gpu => gpu.SlotWidth).HasColumnName("slot_width");
            entity.Property(gpu => gpu.CoolingType).HasColumnName("cooling_type");
            entity.Property(gpu => gpu.ReleaseYear).HasColumnName("release_year");
            entity.Property(gpu => gpu.PriceUsd).HasColumnName("price_usd");
            entity.Property(gpu => gpu.ModelName).HasMaxLength(150).IsRequired();
            entity.Property(gpu => gpu.ChipsetBrand).HasMaxLength(30).IsRequired();
            entity.Property(gpu => gpu.BoardPartner).HasMaxLength(50);
            entity.Property(gpu => gpu.Chipset).HasMaxLength(50).IsRequired();
            entity.Property(gpu => gpu.Architecture).HasMaxLength(50);
            entity.Property(gpu => gpu.VramType).HasMaxLength(20).IsRequired();
            entity.Property(gpu => gpu.PcieInterface).HasMaxLength(30).IsRequired();
            entity.Property(gpu => gpu.DisplayOutputs).HasMaxLength(120);
            entity.Property(gpu => gpu.PowerConnectors).HasMaxLength(50);
            entity.Property(gpu => gpu.SlotWidth).HasPrecision(3, 1);
            entity.Property(gpu => gpu.CoolingType).HasMaxLength(30);
            entity.Property(gpu => gpu.PriceUsd).HasPrecision(10, 2);
            entity.HasIndex(gpu => gpu.ModelName).IsUnique();
            entity.HasOne(gpu => gpu.Product)
                .WithOne(product => product.Gpu)
                .HasForeignKey<Gpu>(gpu => gpu.ProductId)
                .OnDelete(DeleteBehavior.SetNull);
        });

        modelBuilder.Entity<Ssd>(entity =>
        {
            entity.ToTable("ssds");
            entity.HasKey(ssd => ssd.SsdId);
            entity.Property(ssd => ssd.SsdId).HasColumnName("ssd_id").UseIdentityByDefaultColumn();
            entity.Property(ssd => ssd.ProductId).HasColumnName("product_id");
            entity.Property(ssd => ssd.ModelName).HasColumnName("model_name");
            entity.Property(ssd => ssd.Brand).HasColumnName("brand");
            entity.Property(ssd => ssd.Series).HasColumnName("series");
            entity.Property(ssd => ssd.CapacityGb).HasColumnName("capacity_gb");
            entity.Property(ssd => ssd.FormFactor).HasColumnName("form_factor");
            entity.Property(ssd => ssd.Interface).HasColumnName("interface");
            entity.Property(ssd => ssd.Protocol).HasColumnName("protocol");
            entity.Property(ssd => ssd.NandType).HasColumnName("nand_type");
            entity.Property(ssd => ssd.HasDram).HasColumnName("has_dram");
            entity.Property(ssd => ssd.ReadSpeedMbps).HasColumnName("read_speed_mbps");
            entity.Property(ssd => ssd.WriteSpeedMbps).HasColumnName("write_speed_mbps");
            entity.Property(ssd => ssd.Tbw).HasColumnName("tbw");
            entity.Property(ssd => ssd.HasHeatsink).HasColumnName("has_heatsink");
            entity.Property(ssd => ssd.ReleaseYear).HasColumnName("release_year");
            entity.Property(ssd => ssd.PriceUsd).HasColumnName("price_usd");
            entity.Property(ssd => ssd.ModelName).HasMaxLength(150).IsRequired();
            entity.Property(ssd => ssd.Brand).HasMaxLength(50).IsRequired();
            entity.Property(ssd => ssd.Series).HasMaxLength(50);
            entity.Property(ssd => ssd.FormFactor).HasMaxLength(30);
            entity.Property(ssd => ssd.Interface).HasMaxLength(40);
            entity.Property(ssd => ssd.Protocol).HasMaxLength(20);
            entity.Property(ssd => ssd.NandType).HasMaxLength(50);
            entity.Property(ssd => ssd.HasDram).HasDefaultValue(false);
            entity.Property(ssd => ssd.HasHeatsink).HasDefaultValue(false);
            entity.Property(ssd => ssd.PriceUsd).HasPrecision(10, 2);
            entity.HasIndex(ssd => ssd.ModelName).IsUnique();
            entity.HasOne(ssd => ssd.Product)
                .WithOne(product => product.Ssd)
                .HasForeignKey<Ssd>(ssd => ssd.ProductId)
                .OnDelete(DeleteBehavior.SetNull);
        });

        modelBuilder.Entity<Hdd>(entity =>
        {
            entity.ToTable("hdds");
            entity.HasKey(hdd => hdd.HddId);
            entity.Property(hdd => hdd.HddId).UseIdentityByDefaultColumn();
            entity.Property(hdd => hdd.ProductId).HasColumnName("product_id");
            entity.Property(hdd => hdd.ModelName).HasColumnName("model_name").HasMaxLength(150).IsRequired();
            entity.Property(hdd => hdd.Brand).HasColumnName("brand").HasMaxLength(50).IsRequired();
            entity.Property(hdd => hdd.Series).HasColumnName("series").HasMaxLength(50);
            entity.Property(hdd => hdd.CapacityTb).HasColumnName("capacity_tb").HasPrecision(5, 2);
            entity.Property(hdd => hdd.FormFactor).HasColumnName("form_factor").HasMaxLength(20).IsRequired();
            entity.Property(hdd => hdd.Interface).HasColumnName("interface").HasMaxLength(30).IsRequired();
            entity.Property(hdd => hdd.Rpm).HasColumnName("rpm");
            entity.Property(hdd => hdd.CacheMb).HasColumnName("cache_mb");
            entity.Property(hdd => hdd.RecordingTech).HasColumnName("recording_tech").HasMaxLength(10);
            entity.Property(hdd => hdd.MaxTransferRateMbps).HasColumnName("max_transfer_rate_mbps");
            entity.Property(hdd => hdd.UseCase).HasColumnName("use_case").HasMaxLength(50);
            entity.Property(hdd => hdd.WorkloadRateTbPerYear).HasColumnName("workload_rate_tb_per_year");
            entity.Property(hdd => hdd.ReleaseYear).HasColumnName("release_year");
            entity.Property(hdd => hdd.PriceUsd).HasColumnName("price_usd").HasPrecision(10, 2);
            entity.HasIndex(hdd => hdd.ModelName).IsUnique();
            entity.HasIndex(hdd => new { hdd.Brand, hdd.Series });
            entity.HasOne(hdd => hdd.Product)
                .WithOne(product => product.Hdd)
                .HasForeignKey<Hdd>(hdd => hdd.ProductId)
                .OnDelete(DeleteBehavior.SetNull);
        });

        modelBuilder.Entity<Psu>(entity =>
        {
            entity.ToTable("psus");
            entity.HasKey(psu => psu.PsuId);
            entity.Property(psu => psu.PsuId).UseIdentityByDefaultColumn();
            entity.Property(psu => psu.ProductId).HasColumnName("product_id");
            entity.Property(psu => psu.ModelName).HasColumnName("model_name").HasMaxLength(150).IsRequired();
            entity.Property(psu => psu.Brand).HasColumnName("brand").HasMaxLength(50).IsRequired();
            entity.Property(psu => psu.Series).HasColumnName("series").HasMaxLength(50);
            entity.Property(psu => psu.Wattage).HasColumnName("wattage");
            entity.Property(psu => psu.EfficiencyRating).HasColumnName("efficiency_rating").HasMaxLength(30).IsRequired();
            entity.Property(psu => psu.ModularType).HasColumnName("modular_type").HasMaxLength(30);
            entity.Property(psu => psu.FormFactor).HasColumnName("form_factor").HasMaxLength(20).IsRequired();
            entity.Property(psu => psu.AtxStandard).HasColumnName("atx_standard").HasMaxLength(20);
            entity.Property(psu => psu.Has12vhpwr).HasColumnName("has_12vhpwr").HasDefaultValue(false);
            entity.Property(psu => psu.Pcie8PinConnectors).HasColumnName("pcie_8pin_connectors").HasDefaultValue(0);
            entity.Property(psu => psu.CpuEpsConnectors).HasColumnName("cpu_eps_connectors").HasDefaultValue(1);
            entity.Property(psu => psu.SataConnectors).HasColumnName("sata_connectors").HasDefaultValue(0);
            entity.Property(psu => psu.FanSizeMm).HasColumnName("fan_size_mm");
            entity.Property(psu => psu.LengthMm).HasColumnName("length_mm");
            entity.Property(psu => psu.WarrantyYears).HasColumnName("warranty_years");
            entity.Property(psu => psu.ReleaseYear).HasColumnName("release_year");
            entity.Property(psu => psu.PriceUsd).HasColumnName("price_usd").HasPrecision(10, 2);
            entity.HasIndex(psu => psu.ModelName).IsUnique();
            entity.HasIndex(psu => new { psu.Brand, psu.Series });
            entity.HasIndex(psu => psu.Wattage);
            entity.HasOne(psu => psu.Product)
                .WithOne(product => product.Psu)
                .HasForeignKey<Psu>(psu => psu.ProductId)
                .OnDelete(DeleteBehavior.SetNull);
        });

        modelBuilder.Entity<PcCase>(entity =>
        {
            entity.ToTable("cases");
            entity.HasKey(pcCase => pcCase.CaseId);
            entity.Property(pcCase => pcCase.CaseId).UseIdentityByDefaultColumn();
            entity.Property(pcCase => pcCase.ProductId).HasColumnName("product_id");
            entity.Property(pcCase => pcCase.ModelName).HasColumnName("model_name").HasMaxLength(150).IsRequired();
            entity.Property(pcCase => pcCase.Brand).HasColumnName("brand").HasMaxLength(50).IsRequired();
            entity.Property(pcCase => pcCase.CaseType).HasColumnName("case_type").HasMaxLength(30);
            entity.Property(pcCase => pcCase.SupportedMoboFormFactors).HasColumnName("supported_mobo_form_factors").HasMaxLength(100);
            entity.Property(pcCase => pcCase.SupportedPsuFormFactors).HasColumnName("supported_psu_form_factors").HasMaxLength(50);
            entity.Property(pcCase => pcCase.MaxGpuLengthMm).HasColumnName("max_gpu_length_mm");
            entity.Property(pcCase => pcCase.MaxCpuCoolerHeightMm).HasColumnName("max_cpu_cooler_height_mm");
            entity.Property(pcCase => pcCase.MaxPsuLengthMm).HasColumnName("max_psu_length_mm");
            entity.Property(pcCase => pcCase.ExpansionSlots).HasColumnName("expansion_slots").HasDefaultValue(7);
            entity.Property(pcCase => pcCase.DriveBays35).HasColumnName("drive_bays_35").HasDefaultValue(0);
            entity.Property(pcCase => pcCase.DriveBays25).HasColumnName("drive_bays_25").HasDefaultValue(0);
            entity.Property(pcCase => pcCase.PreinstalledFans).HasColumnName("preinstalled_fans").HasDefaultValue(0);
            entity.Property(pcCase => pcCase.MaxRadiatorSizeMm).HasColumnName("max_radiator_size_mm");
            entity.Property(pcCase => pcCase.FrontPanelType).HasColumnName("front_panel_type").HasMaxLength(30);
            entity.Property(pcCase => pcCase.SidePanel).HasColumnName("side_panel").HasMaxLength(30);
            entity.Property(pcCase => pcCase.HasUsbC).HasColumnName("has_usb_c").HasDefaultValue(false);
            entity.Property(pcCase => pcCase.Color).HasColumnName("color").HasMaxLength(30);
            entity.Property(pcCase => pcCase.ReleaseYear).HasColumnName("release_year");
            entity.Property(pcCase => pcCase.PriceUsd).HasColumnName("price_usd").HasPrecision(10, 2);
            entity.HasIndex(pcCase => pcCase.ModelName).IsUnique();
            entity.HasIndex(pcCase => new { pcCase.Brand, pcCase.CaseType });
            entity.HasOne(pcCase => pcCase.Product)
                .WithOne(product => product.PcCase)
                .HasForeignKey<PcCase>(pcCase => pcCase.ProductId)
                .OnDelete(DeleteBehavior.SetNull);
        });

        modelBuilder.Entity<CpuCooler>(entity =>
        {
            entity.ToTable("cpu_coolers");
            entity.HasKey(cooler => cooler.CoolerId);
            entity.Property(cooler => cooler.CoolerId).HasColumnName("cooler_id").UseIdentityByDefaultColumn();
            entity.Property(cooler => cooler.ProductId).HasColumnName("product_id");
            entity.Property(cooler => cooler.ModelName).HasColumnName("model_name").HasMaxLength(150).IsRequired();
            entity.Property(cooler => cooler.Brand).HasColumnName("brand").HasMaxLength(50).IsRequired();
            entity.Property(cooler => cooler.CoolerType).HasColumnName("cooler_type").HasMaxLength(20).IsRequired();
            entity.Property(cooler => cooler.SupportedSockets).HasColumnName("supported_sockets").HasMaxLength(150);
            entity.Property(cooler => cooler.MaxTdpWatts).HasColumnName("max_tdp_watts");
            entity.Property(cooler => cooler.HeightMm).HasColumnName("height_mm");
            entity.Property(cooler => cooler.TowerType).HasColumnName("tower_type").HasMaxLength(30);
            entity.Property(cooler => cooler.HeatpipesCount).HasColumnName("heatpipes_count");
            entity.Property(cooler => cooler.RadiatorSizeMm).HasColumnName("radiator_size_mm");
            entity.Property(cooler => cooler.FanCount).HasColumnName("fan_count");
            entity.Property(cooler => cooler.FanSizeMm).HasColumnName("fan_size_mm");
            entity.Property(cooler => cooler.MaxRpm).HasColumnName("max_rpm");
            entity.Property(cooler => cooler.MaxNoiseDba).HasColumnName("max_noise_dba").HasPrecision(4, 1);
            entity.Property(cooler => cooler.HasRgb).HasColumnName("has_rgb").HasDefaultValue(false);
            entity.Property(cooler => cooler.Color).HasColumnName("color").HasMaxLength(30);
            entity.Property(cooler => cooler.ReleaseYear).HasColumnName("release_year");
            entity.Property(cooler => cooler.PriceUsd).HasColumnName("price_usd").HasPrecision(10, 2);
            entity.HasIndex(cooler => cooler.ModelName).IsUnique();
            entity.HasIndex(cooler => new { cooler.Brand, cooler.CoolerType });
            entity.HasOne(cooler => cooler.Product)
                .WithOne(product => product.CpuCooler)
                .HasForeignKey<CpuCooler>(cooler => cooler.ProductId)
                .OnDelete(DeleteBehavior.SetNull);
        });

        modelBuilder.Entity<ProductSpecification>(entity =>
        {
            entity.ToTable("product_specifications");
            entity.HasKey(spec => spec.ProductId);
            entity.Property(spec => spec.Specs).HasColumnType("jsonb").IsRequired();
            entity.HasOne(spec => spec.Product).WithOne(product => product.Specification)
                .HasForeignKey<ProductSpecification>(spec => spec.ProductId).OnDelete(DeleteBehavior.Cascade);
        });

        modelBuilder.Entity<ProductImage>(entity =>
        {
            entity.ToTable("product_images");
            entity.Property(image => image.ImageUrl).HasColumnType("text").IsRequired();
            entity.Property(image => image.AltText).HasMaxLength(255);
            entity.HasIndex(image => new { image.ProductId, image.DisplayOrder });
            entity.HasOne(image => image.Product).WithMany(product => product.Images)
                .HasForeignKey(image => image.ProductId).OnDelete(DeleteBehavior.Cascade);
        });

        modelBuilder.Entity<ProductEmbedding>(entity =>
        {
            entity.ToTable("product_embeddings");
            entity.Property(embedding => embedding.ContentChunk).HasColumnType("text").IsRequired();
            entity.Property(embedding => embedding.Embedding).HasColumnType("real[]");
            entity.HasOne(embedding => embedding.Product).WithMany(product => product.Embeddings)
                .HasForeignKey(embedding => embedding.ProductId).OnDelete(DeleteBehavior.Cascade);
        });

        modelBuilder.Entity<CompatibilityRule>(entity =>
        {
            entity.ToTable("compatibility_rules");
            entity.Property(rule => rule.RuleType).HasMaxLength(100).IsRequired();
            entity.Property(rule => rule.RuleExpression).HasColumnType("jsonb").IsRequired();
            entity.HasOne(rule => rule.CategoryA).WithMany().HasForeignKey(rule => rule.CategoryAId).OnDelete(DeleteBehavior.Restrict);
            entity.HasOne(rule => rule.CategoryB).WithMany().HasForeignKey(rule => rule.CategoryBId).OnDelete(DeleteBehavior.Restrict);
        });

        modelBuilder.Entity<Cart>(entity =>
        {
            entity.ToTable("carts");
            entity.HasIndex(cart => cart.UserId).IsUnique();
            entity.HasOne(cart => cart.User).WithOne(user => user.Cart).HasForeignKey<Cart>(cart => cart.UserId);
        });

        modelBuilder.Entity<CartItem>(entity =>
        {
            entity.ToTable("cart_items");
            entity.Property(item => item.Id).ValueGeneratedNever();
            entity.HasIndex(item => new { item.CartId, item.ProductId }).IsUnique();
            entity.HasOne(item => item.Cart).WithMany(cart => cart.Items).HasForeignKey(item => item.CartId).OnDelete(DeleteBehavior.Cascade);
            entity.HasOne(item => item.Product).WithMany().HasForeignKey(item => item.ProductId).OnDelete(DeleteBehavior.Restrict);
        });

        modelBuilder.Entity<Voucher>(entity =>
        {
            entity.ToTable("vouchers");
            entity.Property(voucher => voucher.Code).HasMaxLength(50).IsRequired();
            entity.Property(voucher => voucher.DiscountPercent).HasPrecision(12, 2);
            entity.Property(voucher => voucher.MaxDiscount).HasPrecision(12, 2);
            entity.Property(voucher => voucher.MinOrderValue).HasPrecision(12, 2);
            entity.HasIndex(voucher => voucher.Code).IsUnique();
        });

        modelBuilder.Entity<Order>(entity =>
        {
            entity.ToTable("orders");
            entity.Property(order => order.TotalAmount).HasPrecision(12, 2);
            entity.Property(order => order.DiscountAmount).HasPrecision(12, 2);
            entity.Property(order => order.ShippingFee).HasPrecision(12, 2);
            entity.Property(order => order.FinalAmount).HasPrecision(12, 2);
            entity.Property(order => order.Status).HasConversion<string>().HasMaxLength(30);
            entity.Property(order => order.ShippingAddress).HasColumnType("text").IsRequired();
            entity.Property(order => order.TrackingCode).HasMaxLength(100);
            entity.Property(order => order.CancelReason).HasColumnType("text");
            entity.HasOne(order => order.User).WithMany().HasForeignKey(order => order.UserId).OnDelete(DeleteBehavior.SetNull);
            entity.HasOne(order => order.Voucher).WithMany().HasForeignKey(order => order.VoucherId).OnDelete(DeleteBehavior.SetNull);
            entity.HasIndex(order => new { order.UserId, order.CreatedAt });
        });

        modelBuilder.Entity<OrderItem>(entity =>
        {
            entity.ToTable("order_items");
            entity.Property(item => item.UnitPrice).HasPrecision(12, 2);
            entity.HasOne(item => item.Order).WithMany(order => order.Items).HasForeignKey(item => item.OrderId).OnDelete(DeleteBehavior.Cascade);
            entity.HasOne(item => item.Product).WithMany().HasForeignKey(item => item.ProductId).OnDelete(DeleteBehavior.Restrict);
        });

        modelBuilder.Entity<PaymentTransaction>(entity =>
        {
            entity.ToTable("payment_transactions");
            entity.Property(payment => payment.PaymentMethod).HasMaxLength(50).IsRequired();
            entity.Property(payment => payment.Amount).HasPrecision(12, 2);
            entity.Property(payment => payment.TransactionNo).HasMaxLength(100);
            entity.Property(payment => payment.Status).HasMaxLength(30).IsRequired();
            entity.HasOne(payment => payment.Order).WithMany(order => order.Payments).HasForeignKey(payment => payment.OrderId).OnDelete(DeleteBehavior.Cascade);
        });

        modelBuilder.Entity<RmaRequest>(entity =>
        {
            entity.ToTable("rma_requests");
            entity.Property(request => request.ReturnItems).HasColumnType("jsonb").IsRequired();
            entity.Property(request => request.Reason).HasColumnType("text").IsRequired();
            entity.Property(request => request.Status).HasMaxLength(30).IsRequired();
            entity.Property(request => request.RmaCode).HasMaxLength(50).IsRequired();
            entity.HasIndex(request => request.RmaCode).IsUnique();
            entity.HasOne(request => request.Order).WithMany().HasForeignKey(request => request.OrderId).OnDelete(DeleteBehavior.Cascade);
        });

        modelBuilder.Entity<AIConsultLog>(entity =>
        {
            entity.ToTable("ai_consult_logs");
            entity.Property(log => log.PromptText).HasColumnType("text").IsRequired();
            entity.Property(log => log.AiResponseText).HasColumnType("text").IsRequired();
            entity.HasOne(log => log.User).WithMany().HasForeignKey(log => log.UserId).OnDelete(DeleteBehavior.SetNull);
            entity.HasOne(log => log.ConvertedOrder).WithMany().HasForeignKey(log => log.ConvertedOrderId).OnDelete(DeleteBehavior.SetNull);
        });

        modelBuilder.Entity<SupportTicket>(entity =>
        {
            entity.HasOne(t => t.AssignedStaff).WithMany().HasForeignKey(t => t.AssignedStaffId).OnDelete(DeleteBehavior.SetNull);
            entity.ToTable("support_tickets");
            entity.Property(ticket => ticket.IssueType).HasMaxLength(100).IsRequired();
            entity.Property(ticket => ticket.AttachmentName).HasMaxLength(150);
            entity.Property(ticket => ticket.Status)
                .HasConversion(
                    status => status == TicketStatus.Pending ? "in_progress" : status.ToString().ToLowerInvariant(),
                    status => status == "in_progress" ? TicketStatus.Pending : Enum.Parse<TicketStatus>(status, true))
                .HasMaxLength(20);
            entity.Property(ticket => ticket.ResolutionNotes).HasColumnType("text");
            entity.HasOne(ticket => ticket.User).WithMany().HasForeignKey(ticket => ticket.UserId).OnDelete(DeleteBehavior.Cascade);
            entity.HasOne(ticket => ticket.Order).WithMany().HasForeignKey(ticket => ticket.OrderId).OnDelete(DeleteBehavior.SetNull);
        });

        modelBuilder.Entity<SupportAttachment>(entity =>
        {
            entity.ToTable("support_attachments");
            entity.HasKey(attachment => attachment.TicketId);
            entity.Property(attachment => attachment.ContentType).HasMaxLength(40);
            entity.HasOne(attachment => attachment.Ticket).WithOne().HasForeignKey<SupportAttachment>(attachment => attachment.TicketId);
        });

        modelBuilder.Entity<SupportMessage>(entity =>
        {
            entity.ToTable("support_messages");
            entity.Property(message => message.Message).HasColumnType("text").IsRequired();
            entity.HasOne(message => message.Ticket).WithMany(ticket => ticket.Messages).HasForeignKey(message => message.TicketId).OnDelete(DeleteBehavior.Cascade);
            entity.HasOne(message => message.Sender).WithMany().HasForeignKey(message => message.SenderId).OnDelete(DeleteBehavior.Restrict);
        });

        modelBuilder.Entity<AssemblyRequest>(entity =>
        {
            entity.ToTable("assembly_requests");
            entity.Property(request => request.CustomerName).HasMaxLength(150);
            entity.Property(request => request.Phone).HasMaxLength(30);
            entity.Property(request => request.Email).HasMaxLength(254);
            entity.Property(request => request.ServiceLevel).HasMaxLength(20);
            entity.Property(request => request.Status).HasMaxLength(20);
            entity.Property(request => request.PartsEstimate).HasPrecision(12, 2);
            entity.Property(request => request.ServiceFee).HasPrecision(12, 2);
            entity.HasOne(request => request.User).WithMany().HasForeignKey(request => request.UserId)
                .OnDelete(DeleteBehavior.SetNull);
        });

        modelBuilder.Entity<PCBuildSession>(entity =>
        {
            entity.ToTable("pc_build_sessions");
            entity.Property(session => session.SelectedProductIds).HasColumnType("uuid[]");
            entity.Property(session => session.TotalEstimatedPrice).HasPrecision(12, 2);
            entity.Property(session => session.Status).HasMaxLength(40).IsRequired();
            entity.HasOne(session => session.User).WithMany().HasForeignKey(session => session.UserId).OnDelete(DeleteBehavior.SetNull);
        });

        modelBuilder.Entity<SystemAuditLog>(entity =>
        {
            entity.ToTable("system_audit_logs");
            entity.Property(log => log.Action).HasMaxLength(200).IsRequired();
            entity.Property(log => log.IpAddress).HasMaxLength(45);
            entity.Property(log => log.LogLevel).HasMaxLength(20).IsRequired();
            entity.HasOne(log => log.User).WithMany().HasForeignKey(log => log.UserId).OnDelete(DeleteBehavior.SetNull);
        });

        modelBuilder.Entity<SystemBackup>(entity =>
        {
            entity.ToTable("system_backups");
            entity.Property(backup => backup.FileName).HasMaxLength(255).IsRequired();
            entity.Property(backup => backup.StorageUrl).HasColumnType("text").IsRequired();
            entity.Property(backup => backup.Status).HasMaxLength(30).IsRequired();
        });

        modelBuilder.Entity<AiPromptConfig>(entity =>
        {
            entity.ToTable("ai_prompt_configs");
            entity.Property(c => c.Id).HasColumnName("id");
            entity.Property(c => c.ModelName).HasColumnName("model_name").HasMaxLength(100).IsRequired();
            entity.Property(c => c.SystemPrompt).HasColumnName("system_prompt").HasColumnType("text").IsRequired();
            entity.Property(c => c.Temperature).HasColumnName("temperature").HasPrecision(4, 2);
            entity.Property(c => c.TopP).HasColumnName("top_p").HasPrecision(4, 2);
            entity.Property(c => c.MaxTokens).HasColumnName("max_tokens");
            entity.Property(c => c.ScenarioType).HasColumnName("scenario_type").HasMaxLength(40).IsRequired();
            entity.Property(c => c.IsActive).HasColumnName("is_active");
            entity.Property(c => c.UpdatedAt).HasColumnName("updated_at");
        });

        modelBuilder.Entity<AiFinetuneDataset>(entity =>
        {
            entity.ToTable("ai_finetune_datasets");
            entity.Property(d => d.Id).HasColumnName("id");
            entity.Property(d => d.LogId).HasColumnName("log_id");
            entity.Property(d => d.Prompt).HasColumnName("prompt").HasColumnType("text").IsRequired();
            entity.Property(d => d.Completion).HasColumnName("completion").HasColumnType("text").IsRequired();
            entity.Property(d => d.Status).HasColumnName("status").HasMaxLength(30).IsRequired();
            entity.Property(d => d.CreatedAt).HasColumnName("created_at");
            entity.HasOne(d => d.Log).WithMany().HasForeignKey(d => d.LogId).OnDelete(DeleteBehavior.SetNull);
        });

        modelBuilder.Entity<SystemAlertConfig>(entity =>
        {
            entity.ToTable("system_alert_configs");
            entity.Property(c => c.Id).HasColumnName("id");
            entity.Property(c => c.Thresholds).HasColumnName("thresholds").HasColumnType("jsonb").IsRequired();
            entity.Property(c => c.NotifyChannels).HasColumnName("notify_channels").HasColumnType("jsonb").IsRequired();
            entity.Property(c => c.IsActive).HasColumnName("is_active");
            entity.Property(c => c.UpdatedAt).HasColumnName("updated_at");
        });

        foreach (var entityType in modelBuilder.Model.GetEntityTypes())
        {
            foreach (var property in entityType.GetProperties())
            {
                if (property.FindAnnotation("Relational:ColumnName") is null)
                    property.SetColumnName(ToSnakeCase(property.Name));
            }
        }
    }

    private static string ToSnakeCase(string name)
    {
        var builder = new System.Text.StringBuilder(name.Length + 4);
        for (var index = 0; index < name.Length; index++)
        {
            var character = name[index];
            if (char.IsUpper(character) && index > 0)
            {
                builder.Append('_');
            }
            builder.Append(char.ToLowerInvariant(character));
        }
        return builder.ToString();
    }
}
