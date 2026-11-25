# NOVA PC

The project is separated into four modules:

| Folder | Responsibility |
|---|---|
| `FRONTEND/` | Responsive React/Vite storefront, campaign carousel and ads, promotions/coupons, catalog, product details, cart/checkout, PC Builder, assembly booking, AI Builder, customer account, order details/progress/cancellation/reorder, support chat, and demo admin |
| `BACKEND/` | ASP.NET Core 8 API, EF Core data access, catalog, JWT account authentication, customer order history and cancellation, validated promotion codes, transactional orders, database-backed Admin product/inventory management, PC assembly requests, persisted support chat, and AI-service proxy |
| `DATABASE/` | PostgreSQL schema, PC component specification tables, promotions, assembly requests, compatibility rules, and starter catalog |
| `AISERVICE/` | FastAPI configuration recommender with budget and CPU/mainboard socket checks |

## Local development

### 1. Initialize PostgreSQL

Create an empty PostgreSQL database and apply the starter schema:

```sh
psql "$DATABASE_URL" -f DATABASE/schema.sql
```

### 2. Start the API

Set `Jwt__Secret` to a unique random secret of at least 32 bytes in the environment or a secret manager. Never commit it to source control.

```sh
export ConnectionStrings__DefaultConnection='Host=localhost;Port=5432;Database=novapc;Username=postgres;Password=YOUR_LOCAL_PASSWORD'
dotnet run --project BACKEND/NovaPc.Api.csproj
```

The API listens on `http://localhost:5000` when configured with `ASPNETCORE_URLS=http://localhost:5000`.

### 3. Start the AI service

```sh
cd AISERVICE
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8001
```

### 4. Start the frontend

```sh
cd FRONTEND
npm install
cp .env.example .env.local
npm run dev
```

The frontend works without an API using its clearly labeled browser-only demo data. Configure `VITE_API_BASE_URL` to connect catalog, product details, checkout, account registration/login, order history, support chat, and AI recommendations to the backend.

The API hashes passwords and signs 8-hour JWTs; configure a unique strong secret outside source control. Admin product, inventory, and order operations are role-protected; customers may cancel their own orders while they are awaiting confirmation, and eligible cancellations return reserved stock transactionally. Apply the updated `DATABASE/schema.sql` to existing databases to add the cancellation-reason column. Order progress currently reflects the store's order status and is not synchronized with a shipping carrier. The support assistant currently uses FAQ/catalog intent matching rather than a generative language model, and the AI recommender uses sample catalog data. Checkout supports cash on delivery and bank-transfer orders but does not yet verify payments through a gateway or bank webhook. Live catalog, shipping, payment, and generative-AI integrations still need to be configured and reviewed before production deployment.
