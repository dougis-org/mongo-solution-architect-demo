import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { createTestDb, type TestDb } from "./helpers.js";

let testDb: TestDb;
let app: ReturnType<typeof createApp>;

beforeAll(async () => {
  testDb = await createTestDb();
  app = createApp(testDb.db);
});

afterAll(async () => {
  await testDb.cleanup();
});

describe("POST /payments (baseline behavior)", () => {
  it("creates a payment and returns 201", async () => {
    const res = await request(app)
      .post("/payments")
      .send({ amount: 1999, currency: "usd", customerId: "cust_1" });

    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      amount: 1999,
      currency: "USD",
      customerId: "cust_1",
      status: "captured",
    });
    expect(typeof res.body.id).toBe("string");
  });

  it("rejects an invalid amount with 400", async () => {
    const res = await request(app)
      .post("/payments")
      .send({ amount: -5, currency: "USD", customerId: "cust_1" });

    expect(res.status).toBe(400);
    expect(res.body.error).toBe("invalid_request");
  });

  it("rejects malformed JSON with 400, not 500", async () => {
    const res = await request(app)
      .post("/payments")
      .set("content-type", "application/json")
      .send("{not json");

    expect(res.status).toBe(400);
    expect(res.body.error).toBe("invalid_request");
  });

  it("rejects an oversized body with 413", async () => {
    const res = await request(app)
      .post("/payments")
      .send({ amount: 1, currency: "USD", customerId: "x".repeat(200_000) });

    expect(res.status).toBe(413);
  });

  it("rejects a missing customer with 400", async () => {
    const res = await request(app)
      .post("/payments")
      .send({ amount: 500, currency: "USD" });

    expect(res.status).toBe(400);
  });
});

describe("data generator page", () => {
  it("serves the demo UI at /", async () => {
    const res = await request(app).get("/");
    expect(res.status).toBe(200);
    expect(res.text).toContain("Payments demo");
  });
});

describe("GET /payments/:id (baseline behavior)", () => {
  it("returns a created payment", async () => {
    const created = await request(app)
      .post("/payments")
      .send({ amount: 250, currency: "EUR", customerId: "cust_2" });

    const res = await request(app).get(`/payments/${created.body.id}`);

    expect(res.status).toBe(200);
    expect(res.body.id).toBe(created.body.id);
  });

  it("returns 404 for an unknown id", async () => {
    const res = await request(app).get("/payments/64b7f0f0f0f0f0f0f0f0f0f0");
    expect(res.status).toBe(404);
  });
});

/**
 * KNOWN GAP (the problem the demo solves): a retried request is a new charge.
 * This test documents today's behavior. The OpenSpec change
 * `add-payment-idempotency` replaces it with spec-driven behavior.
 */
describe("retries today", () => {
  it("creates a second payment when the same request is sent twice", async () => {
    const body = { amount: 4200, currency: "USD", customerId: "cust_retry" };
    const first = await request(app).post("/payments").send(body);
    const second = await request(app).post("/payments").send(body);

    expect(first.status).toBe(201);
    expect(second.status).toBe(201);
    expect(second.body.id).not.toBe(first.body.id);
  });
});
