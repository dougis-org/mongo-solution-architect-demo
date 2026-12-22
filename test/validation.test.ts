import { describe, expect, it } from "vitest";
import { validateCreatePayment } from "../src/payments/validation.js";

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
