import type { CreatePaymentInput } from "./types.js";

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
