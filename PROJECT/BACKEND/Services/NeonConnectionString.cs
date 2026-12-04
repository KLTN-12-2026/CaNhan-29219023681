using Npgsql;

namespace NovaPc.Api.Services;

internal static class NeonConnectionString
{
    public static string FromDatabaseUrl(string databaseUrl)
    {
        if (!Uri.TryCreate(databaseUrl, UriKind.Absolute, out var uri)
            || uri.Scheme is not ("postgres" or "postgresql")
            || string.IsNullOrWhiteSpace(uri.Host))
        {
            throw new InvalidOperationException("DATABASE_URL must be a valid PostgreSQL connection URL.");
        }

        var credentials = uri.UserInfo.Split(':', 2);
        if (credentials.Length != 2 || string.IsNullOrWhiteSpace(credentials[0]))
        {
            throw new InvalidOperationException("DATABASE_URL must include PostgreSQL credentials.");
        }

        var databaseName = Uri.UnescapeDataString(uri.AbsolutePath.TrimStart('/'));
        if (string.IsNullOrWhiteSpace(databaseName))
        {
            throw new InvalidOperationException("DATABASE_URL must include a database name.");
        }

        return new NpgsqlConnectionStringBuilder
        {
            Host = uri.Host,
            Port = uri.IsDefaultPort ? 5432 : uri.Port,
            Database = databaseName,
            Username = Uri.UnescapeDataString(credentials[0]),
            Password = Uri.UnescapeDataString(credentials[1]),
            SslMode = SslMode.VerifyFull,
            Timeout = 15,
            CommandTimeout = 30,
            Pooling = true,
        }.ConnectionString;
    }
}
