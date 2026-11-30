using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using NovaPc.Api.Models;

namespace NovaPc.Api.Services;

public sealed record CompatibilityResult(bool IsCompatible, IReadOnlyList<string> Issues);

public static class CompatibilityEngine
{
    public static bool CheckSocketMatch(CatalogDetails cpu, CatalogDetails mainboard)
    {
        if (string.IsNullOrWhiteSpace(cpu.Socket) || string.IsNullOrWhiteSpace(mainboard.Socket))
        {
            return false;
        }

        return string.Equals(cpu.Socket.Trim(), mainboard.Socket.Trim(), StringComparison.OrdinalIgnoreCase);
    }

    public static bool CheckRamMatch(CatalogDetails ram, CatalogDetails mainboard)
    {
        if (string.IsNullOrWhiteSpace(ram.RamType) || string.IsNullOrWhiteSpace(mainboard.RamType))
        {
            return true;
        }

        return mainboard.RamType.Contains(ram.RamType, StringComparison.OrdinalIgnoreCase)
            || ram.RamType.Contains(mainboard.RamType, StringComparison.OrdinalIgnoreCase);
    }

    public static bool CheckPsuRequirement(int requiredWattage, int psuWattage) => psuWattage >= requiredWattage;

    public static CompatibilityResult ValidateFullBuild(IReadOnlyList<Product> products)
    {
        var details = products.Select(product => (product, CatalogMapper.Read(product))).ToList();
        var issues = new List<string>();
        var cpu = details.FirstOrDefault(item => item.Item2.Type == "CPU");
        var board = details.FirstOrDefault(item => item.Item2.Type == "Mainboard");
        var ram = details.FirstOrDefault(item => item.Item2.Type == "RAM");
        var psu = details.FirstOrDefault(item => item.Item2.Type == "PSU");

        if (cpu.product is not null && board.product is not null && !CheckSocketMatch(cpu.Item2, board.Item2))
        {
            issues.Add($"CPU {cpu.product.Name} không cùng socket với mainboard {board.product.Name}.");
        }
        if (ram.product is not null && board.product is not null && !CheckRamMatch(ram.Item2, board.Item2))
        {
            issues.Add($"RAM {ram.product.Name} không khớp loại bộ nhớ của mainboard {board.product.Name}.");
        }
        if (psu.product is not null && psu.Item2.Wattage is int watt)
        {
            var required = details
                .Where(item => item.Item2.Type is "CPU" or "VGA")
                .Sum(item => item.Item2.Wattage ?? 0);
            if (required > 0 && !CheckPsuRequirement(required, watt))
            {
                issues.Add($"Nguồn {watt}W thấp hơn mức khoảng {required}W của CPU và VGA đã chọn.");
            }
        }

        return new CompatibilityResult(issues.Count == 0, issues);
    }
}

public static class AIPipelineRAG
{
    public const int EmbeddingSize = 1024;

    public static float[] GenerateEmbedding(string text)
    {
        var vector = new float[EmbeddingSize];
        foreach (var token in Tokenize(text))
        {
            var hash = SHA256.HashData(Encoding.UTF8.GetBytes(token));
            var index = BitConverter.ToUInt32(hash, 0) % EmbeddingSize;
            vector[index] += 1;
        }

        var norm = Math.Sqrt(vector.Sum(value => value * value));
        if (norm == 0)
        {
            return vector;
        }

        for (var index = 0; index < vector.Length; index++)
        {
            vector[index] = (float)(vector[index] / norm);
        }

        return vector;
    }

    public static IReadOnlyList<Product> QuerySimilarProducts(string query, IReadOnlyList<Product> products, decimal budget, int limit = 5)
    {
        var queryVector = GenerateEmbedding(query);
        return products
            .Where(product => product.IsAvailable() && product.Price <= budget)
            .Select(product =>
            {
                var embedding = product.Embeddings.FirstOrDefault()?.Embedding ?? GenerateEmbedding(product.Name);
                return (product, Score: Cosine(queryVector, embedding));
            })
            .OrderByDescending(item => item.Score)
            .Take(limit)
            .Select(item => item.product)
            .ToList();
    }

    public static string Consult(string prompt, IReadOnlyList<Product> matches)
    {
        if (matches.Count == 0)
        {
            return "Chưa tìm thấy sản phẩm phù hợp ngân sách. Bạn thử tăng ngân sách hoặc đổi mục đích sử dụng.";
        }

        return "Gợi ý theo nội dung tư vấn: " + string.Join(", ", matches.Select(product => product.Name)) + ".";
    }

    private static IEnumerable<string> Tokenize(string text) =>
        text.ToLowerInvariant()
            .Split([' ', ',', '.', '/', '-', '—', '(', ')'], StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);

    private static double Cosine(float[] left, float[] right)
    {
        var length = Math.Min(left.Length, right.Length);
        double dot = 0;
        double leftNorm = 0;
        double rightNorm = 0;
        for (var index = 0; index < length; index++)
        {
            dot += left[index] * right[index];
            leftNorm += left[index] * left[index];
            rightNorm += right[index] * right[index];
        }

        var denominator = Math.Sqrt(leftNorm) * Math.Sqrt(rightNorm);
        return denominator == 0 ? 0 : dot / denominator;
    }
}
