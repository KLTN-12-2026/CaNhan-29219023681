using System.Security.Cryptography;
using System.Text.RegularExpressions;

namespace NovaPc.Api.Services;

public static class ProductPhotos
{
    public const int MaxBytes = 5 * 1024 * 1024;
    private const string Prefix = "/api/product-images/";
    private static readonly Dictionary<string, string> Formats = new()
    {
        ["image/jpeg"] = "jpg", ["image/png"] = "png", ["image/webp"] = "webp"
    };

    internal static string DirectoryPath(IWebHostEnvironment env, IConfiguration config) =>
        Path.GetFullPath(config["ProductPhotos:Directory"] ?? Path.Combine(env.ContentRootPath, "..", "DATABASE", "uploads", "products"));

    public static bool IsUpload(string? image) => image?.StartsWith("data:", StringComparison.OrdinalIgnoreCase) == true;

    public static async Task<string> Save(string image, IWebHostEnvironment env, IConfiguration config, CancellationToken ct)
    {
        if (!IsUpload(image)) return image.Trim();
        int comma = image.IndexOf(',');
        var format = Formats.FirstOrDefault(f => comma > 0 && image.AsSpan(0, comma).SequenceEqual($"data:{f.Key};base64"));
        if (format.Key == null || image.Length - comma - 1 > 4 * ((MaxBytes + 2) / 3))
            throw new InvalidDataException("Chọn ảnh JPG, PNG hoặc WebP tối đa 5 MB.");
        byte[] bytes;
        try { bytes = Convert.FromBase64String(image[(comma + 1)..]); }
        catch (FormatException) { throw new InvalidDataException("Dữ liệu ảnh không hợp lệ."); }
        if (bytes.Length > MaxBytes || !Matches(bytes, format.Value))
            throw new InvalidDataException("Nội dung tệp không khớp định dạng ảnh.");
        string name = Convert.ToHexStringLower(SHA256.HashData(bytes)) + "." + format.Value;
        var dir = Directory.CreateDirectory(DirectoryPath(env, config)).FullName;
        var target = Path.Combine(dir, name);
        if (!File.Exists(target))
        {
            var temporary = Path.Combine(dir, Guid.NewGuid().ToString("N") + ".tmp");
            try
            {
                await File.WriteAllBytesAsync(temporary, bytes, ct);
                try { File.Move(temporary, target); }
                catch (IOException) when (File.Exists(target)) { }
            }
            finally { File.Delete(temporary); }
        }
        return Prefix + name;
    }

    private static bool Matches(ReadOnlySpan<byte> b, string extension) => extension switch
    {
        "jpg" => b.Length > 8 && b.StartsWith(new byte[] {255,216,255}) && b.EndsWith(new byte[] {255,217}),
        "png" => b.Length >= 45 && b.StartsWith(new byte[] {137,80,78,71,13,10,26,10}) && b.Slice(12,4).SequenceEqual("IHDR"u8) && b.Slice(b.Length-8,4).SequenceEqual("IEND"u8),
        "webp" => b.Length >= 30 && b.StartsWith("RIFF"u8) && b.Slice(8,4).SequenceEqual("WEBP"u8) && b.Slice(12,3).SequenceEqual("VP8"u8),
        _ => false
    };

    public static void Map(WebApplication app)
    {
        app.MapGet(Prefix + "{name}", (string name, HttpResponse response) =>
        {
            if (!Regex.IsMatch(name, @"\A[a-f0-9]{64}\.(jpg|png|webp)\z")) return Results.NotFound();
            var path = Path.Combine(DirectoryPath(app.Environment, app.Configuration), name);
            if (!File.Exists(path)) return Results.NotFound();
            response.Headers.CacheControl = "public,max-age=31536000,immutable";
            return Results.File(path, Formats.Single(f => name.EndsWith("." + f.Value)).Key);
        });
    }
}
