using Microsoft.EntityFrameworkCore;
using NovaPc.Api.Data;

namespace NovaPc.Api.Services;

internal static class CatalogRetrieval
{
    internal static async Task<List<Guid>> FindAsync(ApplicationDbContext db, string prompt, CancellationToken token)
    {
        var query = AIPipelineRAG.GenerateEmbedding(prompt);
        var hasVector = await db.Database.SqlQueryRaw<bool>(
            """SELECT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'vector') AS "Value" """)
            .SingleAsync(token);
        // Stored keyword vectors and the query are already unit-normalized.
        if (hasVector)
        {
            return await db.Database.SqlQuery<Guid>($"""
                SELECT e.product_id AS "Value" FROM product_embeddings e
                JOIN products p ON p.id = e.product_id
                WHERE p.is_active AND p.stock_quantity > 0 AND cardinality(e.embedding) = 1024
                  AND (e.embedding::vector(1024) <#> {query}::real[]::vector(1024)) < 0
                ORDER BY e.embedding::vector(1024) <#> {query}::real[]::vector(1024)
                LIMIT 24
                """).ToListAsync(token);
        }

        return await db.Database.SqlQuery<Guid>($"""
            SELECT e.product_id AS "Value" FROM product_embeddings e
            JOIN products p ON p.id = e.product_id
            CROSS JOIN LATERAL (SELECT sum(a*b) AS score FROM unnest(e.embedding, {query}::real[]) AS pair(a,b)) similarity
            WHERE p.is_active AND p.stock_quantity > 0 AND similarity.score > 0
            ORDER BY similarity.score DESC, e.product_id
            LIMIT 24
            """).ToListAsync(token);
    }
}
