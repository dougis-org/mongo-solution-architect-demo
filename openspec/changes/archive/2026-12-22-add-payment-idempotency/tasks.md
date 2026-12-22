# Tasks

## 1. Storage and index

- [x] 1.1 Add optional `idempotencyKey` and `requestFingerprint` to `PaymentDoc` in `src/payments/types.ts`; verify `npm run build` (or `tsc --noEmit`) passes and `toResponse` output is unchanged.
- [x] 1.2 Add the partial unique index on `{ idempotencyKey: 1 }` (filter `$type: "string"`, no TTL) to `ensureIndexes` in `src/db.ts`; verify with a test that inserting two documents with the same key fails with code 11000 and that several documents without a key insert fine.

## 2. Key handling and replay

- [x] 2.1 Add a fingerprint helper (SHA-256 over normalized `amount`, `currency`, `customerId`) and `Idempotency-Key` validation (trim, non-blank, max 255) in `src/payments/validation.ts`; verify with unit tests in `test/validation.test.ts` for blank, 255-char (accepted) and 256-char (rejected) keys and for equal fingerprints across `"usd"`/`"USD"`.
- [x] 2.2 Extend `PaymentsRepository.create` to accept an optional key, store key and fingerprint, and on duplicate-key error on `idempotencyKey` return the existing payment as a replay or signal a fingerprint mismatch; rethrow any other error; verify via the route tests in 2.3–2.6.
- [x] 2.3 Wire the header into `POST /payments` in `src/payments/routes.ts`: 400 for an invalid key, 201 + `Idempotency-Replayed: true` on replay, 422 `idempotency_key_reused` on mismatch, unchanged behavior with no header; verify `npm test` passes.
- [x] 2.4 Test scenario "Retry with the same key and body" in `test/payments.test.ts`; verify same id, replay header only on the second response, one payment (use `repo.count()` or a DB count).
- [x] 2.5 Test scenario "Equivalent body after normalization" (`usd` then `USD`); verify same id and no second payment.
- [x] 2.6 Test scenario "Replay returns the stored payment unchanged" (replay body equals first body, payment count unchanged); verify the test passes.
- [x] 2.7 Test scenario "Same key, different amount"; verify 422 `idempotency_key_reused` and only one payment stored.

## 2b. Key expiry (72 hours)

- [x] 2b.1 Add `IDEMPOTENCY_WINDOW_MS` (72 hours) and, in `PaymentsRepository.create`, handle an existing payment older than the window by releasing its key with the conditional `$unset` and retrying the insert (bounded attempts, then error); verify with the tests below.
- [x] 2b.2 Test scenario "Key reuse after expiry": backdate the first payment's `createdAt` by more than 72 hours directly in the DB, repeat the request; verify 201, a new id, no replay header, two payments stored, and the old payment still exists without `idempotencyKey`.
- [x] 2b.3 Test the boundary: a payment just under 72 hours old still replays, one just over does not.
- [x] 2b.4 Test an expired key with a different body creates a new payment (201), not 422 `idempotency_key_reused`.
- [x] 2b.5 Test five simultaneous requests on an expired key; verify all 201, one new id, and two payments in total (old and new).

## 3. Concurrency, optional key, validation

- [x] 3.1 Test scenario "Five simultaneous requests" using `Promise.all` of five identical requests; verify all 201, one distinct id, one stored payment.
- [x] 3.2 Test scenario "Repeat without a key"; verify two different ids and two payments.
- [x] 3.3 Test scenario "Different keys, same body"; verify two different ids and two payments.
- [x] 3.4 Test scenario "Blank key"; verify 400 `invalid_request` and no payment stored.
- [x] 3.5 Test scenario "Key longer than 255 characters"; verify 400 `invalid_request` and no payment stored.
- [x] 3.6 Test scenario "Failed validation does not consume the key" (invalid body then valid body with the same key); verify 400 then 201 without the replay header and one payment.

## 4. Cleanup and docs

- [x] 4.1 Remove the "retries today" describe block (and its KNOWN GAP comment) from `test/payments.test.ts`, since 2.4 supersedes it; verify `npm test` passes with no reference to the old behavior in `test/`.
- [x] 4.2 Update `README.md` where it says the key is ignored today (lines about the demo page) to describe replay behavior and the 72-hour key expiry; verify the text matches the spec. Do not change `public/` or `bruno/`.
- [x] 4.3 Run `openspec validate add-payment-idempotency --strict` and the full `npm test` against MongoDB; verify both pass.

## Workflow follow-up

- Archive the change after review so `openspec/specs/payments/spec.md` receives the new requirements.
