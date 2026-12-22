# Proposal

## Why

Clients and gateways retry `POST /payments` in production. Today every retry inserts a new captured payment, so a retry double-charges the customer. Clients already send an `Idempotency-Key` header (the web UI in `public/` and the Bruno requests in `bruno/`), but the server ignores it.

## What Changes

- `POST /payments` honors an optional `Idempotency-Key` request header.
- A repeat request with the same key and the same body returns the original payment (status 201, same `id`) and creates nothing. The response carries `Idempotency-Replayed: true`.
- A repeat request with the same key but a different body is rejected with 422 `idempotency_key_reused`.
- Concurrent requests with the same key create exactly one payment; the others replay it.
- Requests without the header behave as today (every request creates a payment).
- An empty or over-long (more than 255 characters) key is rejected with 400 `invalid_request`.
- A key stops deduplicating 72 hours after the payment it belongs to was created; after that, the same key creates a new payment. Expiry needs no cleanup job and never deletes the payment.
- The "retries today" test that documents the gap is replaced by tests of the new behavior.

## Capabilities

### New Capabilities
<!-- None: this extends the existing payments capability. -->

### Modified Capabilities
- `payments`: ADDED requirements for idempotent creation (replay, key reuse conflict, concurrent retries, optional header, key validation, 72-hour key expiry).

## Impact

- Code: `src/payments/routes.ts`, `src/payments/repository.ts`, `src/payments/types.ts`, `src/payments/validation.ts`, `src/db.ts` (new index), `test/payments.test.ts`.
- Data: `payments` documents gain optional `idempotencyKey` and `requestFingerprint` fields; a new partial unique index. Existing documents are unaffected. When a key is reused after its 72 hours, the old payment document has those two fields removed (the payment itself is kept) so the key can be bound to the new payment.
- API: backward compatible. No change for clients that omit the header.

## Out of Scope

- Changing `public/` or `bruno/` to send the header: they already send it. (Their hint text and the Bruno "(today)" request/test describe the old behavior and are not touched here.)
- Idempotency for endpoints other than `POST /payments` (there are no other writes).
- Making the key mandatory.
- A background cleanup job or TTL index for expired keys (expiry is applied lazily on reuse; see design Decision 6).
- Making the 72-hour window configurable.
- Payment-provider or gateway-level deduplication.
