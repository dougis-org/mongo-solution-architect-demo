# mongo-solution-architect-demo

A small MongoDB-backed payments service used to demo [OpenSpec](https://github.com/Fission-AI/OpenSpec): spec-driven development with AI coding agents. The demo shows one change, "make `POST /payments` idempotent", going from reviewed spec to merged code.

See [DEMO.md](DEMO.md) for the runbook and answer key.

## Quick start

**One command for the demo:** `npm run demo` starts MongoDB 9 and the data browser in Docker, waits until they are healthy, then runs the API with the data generator page, and prints the URLs. If a default port (27017, 8081, 3000) is busy it picks the next free one. `npm run db:down` stops the containers.

Step by step:

```bash
npm install
npm run db:up        # MongoDB 9 via Docker
npm test             # integration tests need MongoDB on localhost:27017
npm run dev          # API on http://localhost:3000
```

To generate data, run `npm run dev` and open http://localhost:3000: a page with buttons to send one payment, send a retry (twice), send 5 at once (race), or create 20 random payments, with an optional `Idempotency-Key`. `POST /payments` honors the `Idempotency-Key` header: a repeat with the same key and body returns the original payment (201, same `id`, `Idempotency-Replayed: true`) and creates nothing; the same key with a different body is rejected with 422 `idempotency_key_reused`. A key stops deduplicating 72 hours after its payment was created; after that the same key creates a new payment (the old payment is kept). Without the header every request creates a payment.

To look at the data: `npm run db:ui` starts a no-auth web browser at http://localhost:8081 (localhost only; `MONGO_UI_PORT` changes the port), or `npm run db:shell` opens mongosh on `payments_demo`. You can also point MongoDB Compass at `mongodb://localhost:27017`. `npm run db:down` stops everything.

Set `MONGODB_URI` and `MONGODB_DB` (see `.env.example`) to use another database. If port 27017 is busy, run `MONGO_PORT=27018 npm run db:up` and use `MONGODB_URI=mongodb://localhost:27018`.

## API (today)

- `POST /payments` with `{ "amount": 1999, "currency": "USD", "customerId": "cust_1" }` returns 201. Amounts are integers in minor units.
- `GET /payments/:id` returns the payment, or 404.
- `GET /health`

## Layout

- `src/` service code: `app.ts`, `db.ts`, `payments/`
- `test/` Vitest tests (integration tests use a throwaway database per run)
- `openspec/` specs of current behavior, project config, and in-flight changes
