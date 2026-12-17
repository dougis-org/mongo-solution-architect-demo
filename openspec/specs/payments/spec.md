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
