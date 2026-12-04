# NOVA PC database

`schema.sql` creates the PostgreSQL tables from the class diagram and ERD: users and sessions, addresses, categories, products and product images, specifications, embeddings, compatibility rules, carts, vouchers, orders, payments, RMA, AI consult logs, support tickets, assembly requests, PC build sessions, audit logs and backups.

Apply it to an empty database:

```sh
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f DATABASE/schema.sql
```

Start the API once to seed storefront categories, the CPU–mainboard socket rule, and the `NOVA5` / `GAME500` vouchers, then load the hardware catalog:

```sh
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f DATABASE/catalog_seed.sql
```

Product prices are stored in VND in `products.price`; optional USD reference prices are kept in each component table's `price_usd`. Products without a verified listed price are stored at `0` and marked inactive rather than assigned an invented price. Unknown specifications remain `NULL`. `products.source_url` records the product reference. Local image assets belong in the single flat folder `data/images/products`; filenames are prefixed with the product slug to avoid collisions. Vite serves this data folder as its public directory, so database URLs use `/images/products/<slug>--<filename>`. Check model accuracy and usage rights before publishing an image. Use the local placeholder for products without a vetted asset. Product descriptions are original text; presentation fields (old price, badge, rating, reviews, description and spec lines) live in `product_specifications.specs`. Embeddings are `real[]` of 1024 values so the database does not require pgvector.

For an existing database using the current schema, apply the updated script after backing up. It adds the email verification field and tables for assembly requests and support attachments. The earlier PascalCase schema requires a separate migration.

After moving an existing image collection into the flat folder, update stored image URLs once with `psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f DATABASE/flatten_product_image_paths.sql`.

The support update adds the assigned employee to each ticket and tracks staff availability by session. Apply the idempotent schema before restarting the updated API. For PostgreSQL servers with pgvector installed, run `psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f DATABASE/enable_pgvector.sql` to enable the extension and the 1024-dimensional inner-product index. Re-index products from the AI management page. The consultation endpoint detects pgvector at runtime and otherwise uses a dot product over the normalized arrays.

## Khôi phục bản sao lưu của cửa hàng

Tải tệp ZIP từ trang quản trị và giải nén vào thư mục riêng. Khôi phục `database.dump` vào một cơ sở dữ liệu trống bằng `pg_restore --exit-on-error --no-owner -d "$TARGET_DATABASE_URL" database.dump`. Chép nội dung `uploads/products/` vào thư mục cấu hình bởi `ProductPhotos__Directory` (mặc định `DATABASE/uploads/products`). Kiểm tra một đơn hàng và ảnh sản phẩm trước khi chuyển ứng dụng sang dữ liệu đã khôi phục. Các ảnh danh mục có sẵn trong `DATABASE/data` đi cùng bản phát hành.
