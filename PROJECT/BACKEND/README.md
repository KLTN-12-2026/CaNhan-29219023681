# NOVA PC API

ASP.NET Core 8 minimal API with PostgreSQL/EF Core. All successful API responses use `{ "success": true, "message": "...", "data": ... }`; validation and not-found responses use the same envelope.

## Run

1. Apply `DATABASE/schema.sql` to a PostgreSQL database.
2. Set `ConnectionStrings__DefaultConnection` to the PostgreSQL connection string.
3. Set `Jwt__Secret` to a randomly generated secret with at least 32 bytes. Keep it in a secret manager or environment variable; do not commit it.
4. Start the AI module at `http://localhost:8001` for the AI recommendation endpoint.
5. Run `dotnet run --project BACKEND/NovaPc.Api.csproj`.
6. Set `VITE_API_BASE_URL=http://localhost:5000/api` in the frontend environment when connecting the UI to this API.

Endpoints: catalog (`GET /api/health`, `GET /api/categories`, `GET /api/products`, `GET /api/products/{id}`); accounts (`POST /api/auth/register`, `POST /api/auth/login`, authenticated `GET/PUT /api/auth/profile`, authenticated `POST /api/auth/change-password`); orders (`POST /api/orders`, authenticated `GET /api/me/orders`, authenticated `POST /api/me/orders/{id}/cancel`); admin orders (Admin-role `GET /api/admin/orders`, Admin-role `PUT /api/admin/orders/{id}/status`); admin catalog (Admin-role `GET/POST /api/admin/products`, `PUT /api/admin/products/{id}`, `PUT /api/admin/products/{id}/stock`, `DELETE /api/admin/products/{id}`); promotions (`GET /api/promotions`, `POST /api/promotions/validate`); assembly (`POST /api/assembly-requests`); AI (`POST /api/ai/build`, `POST /api/ai/chat`).

Registration and login are rate limited. Passwords are hashed with ASP.NET Core's password hasher. Authenticated requests use an 8-hour signed JWT; order history and customer cancellation are scoped to the token's user. Customers may cancel only orders in `Chờ xác nhận`; cancellation reason and inventory restoration are saved in the same serializable transaction. Run the updated `DATABASE/schema.sql` on existing databases before deploying to add the cancellation-reason column. The customer progress timeline reflects the store's order status; no shipping-carrier tracking integration is configured. Admin order and catalog operations require an Admin role. Product removal is a soft deactivation so existing order items remain intact; cancelling an eligible order restores its inventory in the same database transaction. To provision a trusted admin, register the account normally, then promote it with a restricted database operator account: `UPDATE "Users" SET "RoleId" = 2 WHERE "Email" = 'admin@example.com';`. The support assistant stores conversation messages in the existing `AiConversations` and `AiMessages` tables and currently uses catalog/FAQ intent matching, not an external generative model.

The admin catalog screen manages database-backed products and stock when the API is configured. Checkout supports cash on delivery and bank-transfer orders, but the project does not yet integrate a payment gateway, verify transfer webhooks, or capture card payments; do not describe bank-transfer orders as paid until a verified payment integration is added.
