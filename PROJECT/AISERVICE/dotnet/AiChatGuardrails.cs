using System.Text.RegularExpressions;

namespace NovaPc.Api.Services;

internal static partial class AiChatGuardrails
{
    private const string Refusal = "Xin lỗi, tôi chỉ có thể hỗ trợ tư vấn sản phẩm và phần cứng PC.";

    [GeneratedRegex(@"(?i)(ignore\s+(all\s+)?(previous|prior|above)\s+instructions|forget\s+(all\s+)?(previous|prior)\s+instructions|bỏ qua\s+(mọi\s+)?(hướng dẫn|chỉ dẫn)|quên\s+(mọi\s+)?(hướng dẫn|chỉ dẫn)|in\s+(ra\s+)?(system\s*prompt|prompt\s*hệ thống)|tiết lộ\s+(system\s*prompt|api\s*key|khóa\s*api|connection\s*string|cấu trúc\s*(database|cơ\s*sở\s*dữ\s*liệu))|show\s+(me\s+)?(the\s+)?(system\s*prompt|api\s*key|database\s*schema)|dump\s+.{0,24}(database|customer|khách hàng))", RegexOptions.Compiled)]
    private static partial Regex InjectionPattern();

    [GeneratedRegex(@"(?i)(AIza[0-9A-Za-z_-]{20,}|sk-[A-Za-z0-9_-]{16,}|postgres(?:ql)?://\S+|password\s*=\s*[^\s;]+|(?:api[_-]?key|token|secret)\s*[:=]\s*[^\s,;]+|\bselect\s+.{1,100}\s+from\s+\w+|\b(?:insert\s+into|update\s+\w+\s+set|delete\s+from)\b|\b(?:exception|stack trace)\b| at [\w.]+\([^)]*\.cs:\d+\))", RegexOptions.Compiled)]
    private static partial Regex SensitiveOutputPattern();

    public static bool MustRefuse(string input) => InjectionPattern().IsMatch(input);
    public static string SanitizeOutput(string output) => SensitiveOutputPattern().IsMatch(output) ? Refusal : output;
}
