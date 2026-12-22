# Design

## Context

`POST /payments` validates the body, then `PaymentsRepository.create` does a single `insertOne` into `payments` (`src/payments/routes.ts`, `src/payments/repository.ts`). The only index is `{ createdAt: -1 }`, declared in `ensureIndexes` (`src/db.ts`) so tests get it too. Requirements are in `specs/payments/spec.md`; motivation is in `proposal.md`.

## Goals / Non-Goals

**Goals:**
- A retry can never produce a second payment, including when retries race.
- No state that can be left half-written by a crash between "charge created" and "key recorded".

**Non-Goals:**
- A cleanup job or TTL index for expired keys (see Decisions 2 and 6).
- Locking or queueing in-flight requests; the database enforces uniqueness.

## Decisions

**1. Store the key on the payment document and let a unique index arbitrate.**
`payments` documents gain optional `idempotencyKey` and `requestFingerprint`. `create` does one `insertOne`; on a duplicate-key error (code 11000 on the idempotency index) it reads the existing payment by key and compares fingerprints: equal → return it as a replay, different → 422 `idempotency_key_reused`.
- Atomic: the payment and its key are one document, so there is no window where a payment exists without its key, and concurrent requests are serialized by the index (one insert wins, the rest take the duplicate path).
- Alternative: a separate `idempotency_keys` collection that stores the response. Rejected: it needs a reserve/complete protocol with an "in progress" state, and a crash after the charge but before completion leaves a key that is stuck or, worse, a charge with no key. Transactions would fix that but require a replica set, which this service does not assume.
- Alternative: look up by key, then insert. Rejected: check-then-insert races.

**2. Index: partial unique index on `{ idempotencyKey: 1 }`, no TTL.**
Declared in `ensureIndexes` as `createIndex({ idempotencyKey: 1 }, { unique: true, partialFilterExpression: { idempotencyKey: { $type: "string" } } })`.
- Unique: this is the guarantee that two payments never share a key.
- Partial (only documents that have a string key): payments created without a header, and all existing documents, are not indexed, so they do not collide on a missing/null value.
- No TTL: the key lives on the payment itself, and a TTL index would delete the payment record, which the expiry requirement forbids. Expiry is instead applied lazily when a key is reused (Decision 6). Expired keys stay indexed until reused, at a cost of one small indexed string per keyed payment.
- The existing `{ createdAt: -1 }` index is unchanged.
- Key scope is global, not per customer. A key reused with a different customer or body is caught by the fingerprint check and returns 422 rather than leaking another customer's payment.

**3. Fingerprint = SHA-256 of the normalized input.**
Computed from the validated `amount`, `currency` (already upper-cased by validation) and `customerId`, serialized in a fixed order, so `"usd"` and `"USD"` match and key order or whitespace in the JSON does not matter. Only the digest is stored. Alternative: compare the stored fields directly; the fingerprint is kept so the check does not depend on which fields the payment document happens to carry later.

**4. Header handling in the route, after body validation.**
Read `req.get("Idempotency-Key")`; absent → current behavior. Present but blank (after trim) or over 255 characters → 400 `invalid_request`. Validation of the body runs first and a failed request never reaches the insert, so it cannot consume a key. The replay response sets `Idempotency-Replayed: true`; the first response does not.

**5. Replay returns the current stored payment.**
The replay body is built from the stored document with the existing `toResponse`, not a saved copy of the first response. Payments are immutable today (`status` is always `captured`), so the two are identical.

**6. Expiry after 72 hours is applied lazily, by releasing the key on the old payment.**
The window is a constant (`IDEMPOTENCY_WINDOW_MS = 72 * 60 * 60 * 1000`) measured from the original payment's `createdAt`. The unique index still covers expired keys, so a new insert with a reused key hits the duplicate-key path. There, after reading the existing payment by key:
- If `createdAt` is within the window → replay or 422, as in Decision 1.
- If it is older than the window → run `updateOne({ _id, idempotencyKey: key, createdAt: { $lte: cutoff } }, { $unset: { idempotencyKey: "", requestFingerprint: "" } })`, then retry the `insertOne`. The payment stays; it just no longer holds the key. The fingerprint is not compared for an expired key, so a different body is accepted as a new payment, not a 422.
- The conditional update is atomic, so concurrent requests on an expired key race safely: one releases the key, and all of them retry the insert, where the index again lets exactly one win and the rest replay it. If the update matches nothing (someone else already released it), just retry. Bound the loop (e.g. 3 attempts) and fail with a 500 rather than spin.
- Atomic and crash-safe: a crash after the release and before the insert leaves no new charge and an old payment without a key, so the client's next retry simply creates the payment.
- Alternative: TTL index on a separate timestamp. Rejected: a TTL index deletes the whole document, and a partial TTL index cannot just unset fields. This would need the separate `idempotency_keys` collection from Decision 1's rejected alternative.
- Alternative: make the unique index compound with a 72-hour time bucket. Rejected: the window would be fixed calendar buckets, not 72 hours from creation.
- Alternative: a scheduled job that unsets expired keys. Rejected: the requirement forbids a cleanup job, and lazy release is exact without one.
- The window is anchored to the original payment's `createdAt`, so it does not slide when a key is replayed.

## Risks / Trade-offs

- [Expired keys stay in the index until reused, so it grows with keyed payments] → Accepted; they are small, and a later cleanup can unset them without a schema change.
- [Releasing the key mutates a stored payment document] → Only the two idempotency fields are removed; payments remain otherwise immutable, so Decision 5 still holds.
- [Clock skew between app instances shifts the 72-hour cutoff slightly] → Use the application clock for the cutoff against the stored `createdAt`; skew of seconds is acceptable against a 72-hour window.
- [Fingerprint covers only `amount`, `currency`, `customerId`; if the request later gains fields, they must be added or two different requests could replay] → Note in the validation/fingerprint code; the 422 scenarios cover the current fields.
- [Existing production data: building a unique index on a live collection] → Documents without the field are excluded by the partial filter, so the build cannot fail on existing data; it is a normal online index build run by `ensureIndexes` at startup.
- [A duplicate-key error on the index may come from a different unique index in future] → Check the error's `keyPattern` for `idempotencyKey` before taking the replay path; rethrow otherwise.
- [Existing "retries today" test asserts the old behavior] → It is replaced as part of this change.
