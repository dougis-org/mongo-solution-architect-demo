import { describe, expect, it } from "vitest";
import {
  fingerprint,
  validateCreatePayment,
  validateIdempotencyKey,
} from "../src/payments/validation.js";

describe("validateIdempotencyKey", () => {
  it("treats an absent header as no key", () => {
    expect(validateIdempotencyKey(undefined)).toEqual({ ok: true, key: undefined });
  });

  it("trims the key", () => {
    expect(validateIdempotencyKey("  abc ")).toEqual({ ok: true, key: "abc" });
  });

  it.each(["", "   "])("rejects blank key %j", (key) => {
    expect(validateIdempotencyKey(key).ok).toBe(false);
  });

  it("accepts 255 characters and rejects 256", () => {
    expect(validateIdempotencyKey("k".repeat(255)).ok).toBe(true);
    expect(validateIdempotencyKey("k".repeat(256)).ok).toBe(false);
  });
});

describe("fingerprint", () => {
  it("is equal for requests normalized to the same input", () => {
    const a = validateCreatePayment({ amount: 100, currency: "usd", customerId: "c" });
    const b = validateCreatePayment({ customerId: "c", currency: "USD", amount: 100 });
    if (!a.ok || !b.ok) throw new Error("expected valid input");
    expect(fingerprint(a.value)).toBe(fingerprint(b.value));
  });

  it("differs when any field differs", () => {
    const base = { amount: 100, currency: "USD", customerId: "c" };
    const prints = [
      base,
      { ...base, amount: 101 },
      { ...base, currency: "EUR" },
      { ...base, customerId: "d" },
    ].map(fingerprint);
    expect(new Set(prints).size).toBe(4);
  });
});

describe("validateCreatePayment", () => {
  it("accepts a valid body and normalizes it", () => {
    const result = validateCreatePayment({
      amount: 1000,
      currency: "usd",
      customerId: " cust_1 ",
    });
    expect(result).toEqual({
      ok: true,
      value: { amount: 1000, currency: "USD", customerId: "cust_1" },
    });
  });

  it.each([
    [{ amount: 0, currency: "USD", customerId: "c" }, "amount"],
    [{ amount: 2 ** 53, currency: "USD", customerId: "c" }, "amount"],
    [{ amount: 1.5, currency: "USD", customerId: "c" }, "amount"],
    [{ amount: 100, currency: "US", customerId: "c" }, "currency"],
    [{ amount: 100, currency: "USD", customerId: "  " }, "customerId"],
  ])("rejects %j", (body, field) => {
    const result = validateCreatePayment(body);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors.join(" ")).toContain(field);
    }
  });

  it("rejects a missing body", () => {
    expect(validateCreatePayment(undefined).ok).toBe(false);
  });
});
