# payments Specification

## Purpose
Create and retrieve card-style payments through an HTTP API backed by MongoDB. This spec describes the behavior of the service today.

## Requirements

### Requirement: Create a payment
The API SHALL create a captured payment when `POST /payments` receives a valid `amount`, `currency` and `customerId`, and SHALL respond with status 201 and the stored payment.

#### Scenario: Valid request
- **WHEN** a client sends `POST /payments` with `amount` 1999, `currency` "usd" and `customerId` "cust_1"
- **THEN** the API responds 201 with a payment whose `status` is "captured", whose `currency` is "USD" and whose `id` is set

### Requirement: Validate payment input
The API SHALL reject a create request with status 400 when `amount` is not a positive integer in minor units, when `currency` is not a 3-letter code, or when `customerId` is missing or blank.

#### Scenario: Invalid amount
- **WHEN** a client sends `POST /payments` with `amount` -5
- **THEN** the API responds 400 with error "invalid_request" and no payment is stored

#### Scenario: Missing customer
- **WHEN** a client sends `POST /payments` without a `customerId`
- **THEN** the API responds 400 with error "invalid_request" and no payment is stored

### Requirement: Retrieve a payment
The API SHALL return a stored payment for `GET /payments/:id` and SHALL respond 404 when no payment has that id.

#### Scenario: Existing payment
- **WHEN** a client requests a payment that was created earlier
- **THEN** the API responds 200 with the same payment

#### Scenario: Unknown id
- **WHEN** a client requests an id that does not exist
- **THEN** the API responds 404 with error "not_found"

### Requirement: Replay a repeated create request
The API SHALL treat `POST /payments` requests that carry the same `Idempotency-Key` and an equivalent body as one payment: the first creates it, and each repeat creates nothing and returns the original payment with status 201 and the response header `Idempotency-Replayed: true`.

#### Scenario: Retry with the same key and body
- **WHEN** a client sends `POST /payments` with `Idempotency-Key` "key-1" and a valid body, then sends the identical request again
- **THEN** both responses are 201 with the same payment `id`, only the second has `Idempotency-Replayed: true`, and exactly one payment exists for that key

#### Scenario: Equivalent body after normalization
- **WHEN** a client sends `POST /payments` with key "key-2" and currency "usd", then repeats it with key "key-2" and currency "USD" and the same `amount` and `customerId`
- **THEN** the second response is 201 with the same payment `id` and no second payment is created

#### Scenario: Replay returns the stored payment unchanged
- **WHEN** a client repeats a request whose key was used earlier, and `GET /payments/:id` is called for the id in the replay
- **THEN** the replayed body equals the body of the first response and the payment count did not increase

### Requirement: Reject key reuse with a different request
The API SHALL respond 422 with error "idempotency_key_reused" and create no payment when an `Idempotency-Key` that was already used is sent with a body whose `amount`, `currency` or `customerId` differs from the original request.

#### Scenario: Same key, different amount
- **WHEN** a client sends `POST /payments` with key "key-3" and `amount` 1000, then sends key "key-3" with `amount` 2000
- **THEN** the second response is 422 with error "idempotency_key_reused" and only the first payment exists

### Requirement: Concurrent retries create one payment
The API SHALL create exactly one payment when several `POST /payments` requests with the same `Idempotency-Key` and an equivalent body are in flight at the same time, and every one of them SHALL respond 201 with that payment.

#### Scenario: Five simultaneous requests
- **WHEN** a client sends five identical `POST /payments` requests with key "key-4" at the same time
- **THEN** all five responses are 201 with the same payment `id` and exactly one payment exists for that key

### Requirement: Idempotency key is optional
The API SHALL keep creating a new payment for every `POST /payments` request that has no `Idempotency-Key` header.

#### Scenario: Repeat without a key
- **WHEN** a client sends the same valid `POST /payments` body twice without an `Idempotency-Key`
- **THEN** both responses are 201 with different payment ids and two payments exist

#### Scenario: Different keys, same body
- **WHEN** a client sends the same valid body with key "key-5" and then with key "key-6"
- **THEN** both responses are 201 with different payment ids and two payments exist

### Requirement: Validate the idempotency key
The API SHALL respond 400 with error "invalid_request" and create no payment when the `Idempotency-Key` header is blank or longer than 255 characters, and SHALL NOT bind a key to a request that fails validation.

#### Scenario: Blank key
- **WHEN** a client sends a valid `POST /payments` body with `Idempotency-Key` set to whitespace only
- **THEN** the API responds 400 with error "invalid_request" and no payment is stored

#### Scenario: Key longer than 255 characters
- **WHEN** a client sends a valid `POST /payments` body with a 256-character `Idempotency-Key`
- **THEN** the API responds 400 with error "invalid_request" and no payment is stored

#### Scenario: Failed validation does not consume the key
- **WHEN** a client sends `POST /payments` with key "key-7" and `amount` -5, then sends a valid body with key "key-7"
- **THEN** the first response is 400, the second is 201 and does not carry `Idempotency-Replayed`, and one payment exists

### Requirement: Idempotency keys expire
An idempotency key SHALL stop deduplicating requests 72 hours after the payment it belongs to was created. After that, the same key SHALL create a new payment. Expiry SHALL NOT require a cleanup job and SHALL NOT delete the payment itself.

#### Scenario: Key reuse after expiry
- **WHEN** a client sends `POST /payments` with a key more than 72 hours after the first request that used it
- **THEN** a new payment is created and the response is 201 without a replay marker
