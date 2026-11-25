using Microsoft.EntityFrameworkCore;
using NovaPc.Api.Models;

namespace NovaPc.Api.Data;

public sealed class ApplicationDbContext(DbContextOptions<ApplicationDbContext> options) : DbContext(options)
{
    public DbSet<Category> Categories => Set<Category>();
    public DbSet<Product> Products => Set<Product>();
    public DbSet<User> Users => Set<User>();
    public DbSet<Order> Orders => Set<Order>();
    public DbSet<OrderItem> OrderItems => Set<OrderItem>();
    public DbSet<Promotion> Promotions => Set<Promotion>();
    public DbSet<AssemblyRequest> AssemblyRequests => Set<AssemblyRequest>();
    public DbSet<AiConversation> AiConversations => Set<AiConversation>();
    public DbSet<AiMessage> AiMessages => Set<AiMessage>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        modelBuilder.Entity<Category>(entity =>
        {
            entity.ToTable("Categories");
            entity.HasKey(category => category.Id);
            entity.Property(category => category.Name).HasMaxLength(100).IsRequired();
            entity.Property(category => category.Slug).HasMaxLength(100).IsRequired();
            entity.HasIndex(category => category.Slug).IsUnique();
        });

        modelBuilder.Entity<Product>(entity =>
        {
            entity.ToTable("Products");
            entity.HasKey(product => product.Id);
            entity.Property(product => product.Id).HasMaxLength(80);
            entity.Property(product => product.Name).HasMaxLength(240).IsRequired();
            entity.Property(product => product.Type).HasMaxLength(50).IsRequired();
            entity.Property(product => product.Image).HasMaxLength(1000).IsRequired();
            entity.Property(product => product.Price).HasPrecision(18, 0);
            entity.Property(product => product.OldPrice).HasPrecision(18, 0);
            entity.Property(product => product.Rating).HasPrecision(2, 1);
            entity.Property(product => product.Badge).HasMaxLength(40).IsRequired();
            entity.Property(product => product.Description).HasMaxLength(2000).IsRequired();
            entity.Property(product => product.Socket).HasMaxLength(40);
            entity.Property(product => product.Specs).HasColumnType("text[]");
            entity.HasOne(product => product.Category)
                .WithMany(category => category.Products)
                .HasForeignKey(product => product.CategoryId)
                .OnDelete(DeleteBehavior.Restrict);
            entity.HasIndex(product => new { product.CategoryId, product.IsActive });
            entity.HasIndex(product => product.Name);
        });

        modelBuilder.Entity<Order>(entity =>
        {
            entity.ToTable("Orders");
            entity.HasKey(order => order.Id);
            entity.Property(order => order.UserId);
            entity.Property(order => order.CustomerName).HasMaxLength(150).IsRequired();
            entity.Property(order => order.Phone).HasMaxLength(30).IsRequired();
            entity.Property(order => order.Email).HasMaxLength(254);
            entity.Property(order => order.Address).HasMaxLength(500).IsRequired();
            entity.Property(order => order.Note).HasMaxLength(1000);
            entity.Property(order => order.PaymentMethod).HasMaxLength(30).IsRequired();
            entity.Property(order => order.Status).HasMaxLength(40).IsRequired();
            entity.Property(order => order.PromotionCode).HasMaxLength(50);
            entity.Property(order => order.CancellationReason).HasMaxLength(500);
            entity.Property(order => order.DiscountAmount).HasPrecision(18, 0);
            entity.HasMany(order => order.Items).WithOne(item => item.Order).HasForeignKey(item => item.OrderId);
            entity.HasIndex(order => order.CreatedAt);
            entity.HasIndex(order => new { order.UserId, order.CreatedAt });
            entity.HasOne<User>()
                .WithMany()
                .HasForeignKey(order => order.UserId)
                .OnDelete(DeleteBehavior.SetNull);
        });

        modelBuilder.Entity<User>(entity =>
        {
            entity.ToTable("Users");
            entity.HasKey(user => user.Id);
            entity.Property(user => user.FullName).HasMaxLength(150).IsRequired();
            entity.Property(user => user.Email).HasMaxLength(254).IsRequired();
            entity.Property(user => user.PasswordHash).IsRequired();
            entity.Property(user => user.Phone).HasMaxLength(30);
            entity.HasIndex(user => user.Email).IsUnique();
        });

        modelBuilder.Entity<OrderItem>(entity =>
        {
            entity.ToTable("OrderItems");
            entity.HasKey(item => item.Id);
            entity.Property(item => item.ProductId).HasMaxLength(80).IsRequired();
            entity.Property(item => item.ProductName).HasMaxLength(240).IsRequired();
            entity.Property(item => item.UnitPrice).HasPrecision(18, 0);
            entity.HasIndex(item => item.ProductId);
        });

        modelBuilder.Entity<Promotion>(entity =>
        {
            entity.ToTable("Promotions");
            entity.HasKey(promotion => promotion.Id);
            entity.Property(promotion => promotion.Code).HasMaxLength(50).IsRequired();
            entity.Property(promotion => promotion.Description).HasMaxLength(300).IsRequired();
            entity.Property(promotion => promotion.DiscountPercent).HasPrecision(5, 2);
            entity.Property(promotion => promotion.DiscountAmount).HasPrecision(18, 0);
            entity.Property(promotion => promotion.MinimumOrderAmount).HasPrecision(18, 0);
            entity.Property(promotion => promotion.MaximumDiscountAmount).HasPrecision(18, 0);
            entity.HasIndex(promotion => promotion.Code).IsUnique();
        });

        modelBuilder.Entity<AssemblyRequest>(entity =>
        {
            entity.ToTable("AssemblyRequests");
            entity.HasKey(request => request.Id);
            entity.Property(request => request.CustomerName).HasMaxLength(150).IsRequired();
            entity.Property(request => request.Phone).HasMaxLength(30).IsRequired();
            entity.Property(request => request.Email).HasMaxLength(254);
            entity.Property(request => request.ServiceLevel).HasMaxLength(40).IsRequired();
            entity.Property(request => request.Status).HasMaxLength(40).IsRequired();
            entity.Property(request => request.Notes).HasMaxLength(1000);
            entity.Property(request => request.ProductIds).HasColumnType("text[]");
            entity.Property(request => request.PartsEstimate).HasPrecision(18, 0);
            entity.Property(request => request.ServiceFee).HasPrecision(18, 0);
            entity.HasIndex(request => request.CreatedAt);
        });

        modelBuilder.Entity<AiConversation>(entity =>
        {
            entity.ToTable("AiConversations");
            entity.HasKey(conversation => conversation.Id);
            entity.Property(conversation => conversation.Title).HasMaxLength(200).IsRequired();
            entity.HasMany(conversation => conversation.Messages)
                .WithOne(message => message.Conversation)
                .HasForeignKey(message => message.ConversationId)
                .OnDelete(DeleteBehavior.Cascade);
        });

        modelBuilder.Entity<AiMessage>(entity =>
        {
            entity.ToTable("AiMessages");
            entity.HasKey(message => message.Id);
            entity.Property(message => message.Role).HasMaxLength(20).IsRequired();
            entity.Property(message => message.Content).IsRequired();
            entity.HasIndex(message => new { message.ConversationId, message.CreatedAt });
        });
    }
}
