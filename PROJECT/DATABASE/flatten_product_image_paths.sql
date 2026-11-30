-- Rewrite product image URLs after moving all assets into DATABASE/data/images/products.
BEGIN;

UPDATE products
SET thumbnail_url = regexp_replace(
    thumbnail_url,
    '^/images/products/([^/]+)/([^/]+)$',
    '/images/products/\1--\2'
)
WHERE thumbnail_url ~ '^/images/products/[^/]+/[^/]+$';

UPDATE product_images
SET image_url = regexp_replace(
    image_url,
    '^/images/products/([^/]+)/([^/]+)$',
    '/images/products/\1--\2'
)
WHERE image_url ~ '^/images/products/[^/]+/[^/]+$';

COMMIT;
