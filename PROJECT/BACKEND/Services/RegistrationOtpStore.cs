using System.Security.Cryptography;
using Microsoft.Extensions.Caching.Memory;

namespace NovaPc.Api.Services;

public sealed class RegistrationOtpStore(IMemoryCache cache)
{
    private static readonly TimeSpan Lifetime = TimeSpan.FromMinutes(10);
    private readonly object _gate = new();

    private sealed record Entry(string Code, DateTimeOffset IssuedAt, int FailedAttempts);

    public string? Issue(string key, TimeSpan cooldown = default)
    {
        lock (_gate)
        {
            var now = DateTimeOffset.UtcNow;
            if (cache.TryGetValue(key, out Entry? current) && current is not null && now - current.IssuedAt < cooldown)
            {
                return null;
            }
            var code = RandomNumberGenerator.GetInt32(0, 1_000_000).ToString("D6");
            cache.Set(key, new Entry(code, now, 0), now.Add(Lifetime));
            return code;
        }
    }

    public void Discard(string key, string code)
    {
        lock (_gate)
        {
            if (cache.TryGetValue(key, out Entry? entry) && entry?.Code == code)
            {
                cache.Remove(key);
            }
        }
    }

    public bool Verify(string key, string providedCode)
    {
        lock (_gate)
        {
            if (!cache.TryGetValue(key, out Entry? entry) || entry is null) return false;
            if (entry.FailedAttempts >= 5) return false;

            if (entry.Code == providedCode)
            {
                cache.Remove(key);
                return true;
            }

            cache.Set(key, entry with { FailedAttempts = entry.FailedAttempts + 1 }, entry.IssuedAt.Add(Lifetime));
            return false;
        }
    }
}
