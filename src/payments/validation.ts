import { createHash } from "node:crypto";
import type { CreatePaymentInput } from "./types.js";

export const MAX_IDEMPOTENCY_KEY_LENGTH = 255;

export type IdempotencyKeyResult =
  | { ok: true; key: string | undefined }
  | { ok: false; error: string };

/** Absent header is fine (no idempotency); a present one must be non-blank and <= 255 chars. */
export function validateIdempotencyKey(header: string | undefined): IdempotencyKeyResult {
  if (header === undefined) {
    return { ok: true, key: undefined };
  }
  const key = header.trim();
  if (key === "") {
    return { ok: false, error: "Idempotency-Key must not be blank" };
  }
  if (key.length > MAX_IDEMPOTENCY_KEY_LENGTH) {
    return {
      ok: false,
      error: `Idempotency-Key must be at most ${MAX_IDEMPOTENCY_KEY_LENGTH} characters`,
    };
  }
  return { ok: true, key };
}

/**
 * SHA-256 over the normalized input, in a fixed field order.
 * If CreatePaymentInput gains fields, add them here or distinct requests could replay.
 */
export function fingerprint(input: CreatePaymentInput): string {
  return createHash("sha256")
    .update(JSON.stringify([input.amount, input.currency, input.customerId]))
    .digest("hex");
}

export type ValidationResult =
  | { ok: true; value: CreatePaymentInput }
  | { ok: false; errors: string[] };

export function validateCreatePayment(body: unknown): ValidationResult {
  const errors: string[] = [];
  const input = (body ?? {}) as Record<string, unknown>;

  const { amount, currency, customerId } = input;

  if (typeof amount !== "number" || !Number.isSafeInteger(amount) || amount <= 0) {
    errors.push("amount must be a positive integer in minor units");
  }
  if (typeof currency !== "string" || !/^[A-Za-z]{3}$/.test(currency)) {
    errors.push("currency must be a 3-letter ISO 4217 code");
  }
  if (typeof customerId !== "string" || customerId.trim() === "") {
    errors.push("customerId is required");
  }

  if (errors.length > 0) {
    return { ok: false, errors };
  }

  return {
    ok: true,
    value: {
      amount: amount as number,
      currency: (currency as string).toUpperCase(),
      customerId: (customerId as string).trim(),
    },
  };
}
