# NOVA PC database

`schema.sql` creates the PostgreSQL tables used by the API, product specification tables, promotion and assembly-request tables, plus a starter product catalog. It seeds the `NOVA5` and `GAME500` coupons. Orders may be linked to an authenticated user while guest checkout remains available; chatbot conversations/messages are persisted in the existing AI tables. Run it against an empty database before starting the API:

```sh
psql "$DATABASE_URL" -f DATABASE/schema.sql
```

The script uses quoted PascalCase identifiers to match the EF Core model. It can be re-run without duplicating seed data. Use versioned EF Core migrations for production schema changes.
