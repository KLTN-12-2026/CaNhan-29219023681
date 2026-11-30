-- Optional for servers with pgvector installed for their PostgreSQL major version.
CREATE EXTENSION IF NOT EXISTS vector;
CREATE INDEX IF NOT EXISTS ix_product_embeddings_vector_ip
    ON product_embeddings USING hnsw ((embedding::vector(1024)) vector_ip_ops)
    WHERE cardinality(embedding) = 1024;
