using Microsoft.AspNetCore.Identity;
using NovaPc.Api.Models;

namespace NovaPc.Api.Services;

/// <summary>
/// BCrypt password hasher for UC01 with transparent one-time upgrade for legacy PBKDF2 hashes.
/// </summary>
public sealed class BcryptPasswordHasher : IPasswordHasher<User>
{
    private const int WorkFactor = 11;
    private readonly PasswordHasher<User> _legacyFallback = new();

    public string HashPassword(User user, string password) =>
        BCrypt.Net.BCrypt.HashPassword(password, workFactor: WorkFactor);

    public PasswordVerificationResult VerifyHashedPassword(User user, string hashedPassword, string providedPassword)
    {
        if (string.IsNullOrWhiteSpace(hashedPassword) || string.IsNullOrEmpty(providedPassword))
        {
            return PasswordVerificationResult.Failed;
        }

        if (hashedPassword.StartsWith("$2a$", StringComparison.Ordinal)
            || hashedPassword.StartsWith("$2b$", StringComparison.Ordinal)
            || hashedPassword.StartsWith("$2y$", StringComparison.Ordinal))
        {
            try
            {
                return BCrypt.Net.BCrypt.Verify(providedPassword, hashedPassword)
                    ? PasswordVerificationResult.Success
                    : PasswordVerificationResult.Failed;
            }
            catch
            {
                return PasswordVerificationResult.Failed;
            }
        }

        // Legacy ASP.NET Identity PBKDF2 hash fallback -> auto-rehash to BCrypt on next successful login
        var legacyResult = _legacyFallback.VerifyHashedPassword(user, hashedPassword, providedPassword);
        return legacyResult == PasswordVerificationResult.Failed
            ? PasswordVerificationResult.Failed
            : PasswordVerificationResult.SuccessRehashNeeded;
    }
}
