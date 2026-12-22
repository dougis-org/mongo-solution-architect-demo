import { ObjectId } from "mongodb";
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

const HOUR_MS = 60 * 60 * 1000;

function post(body: object, key?: string) {
  const req = request(app).post("/payments");
  if (key !== undefined) req.set("Idempotency-Key", key);
  return req.send(body);
}

function payments() {
  return testDb.db.collection("payments");
}

async function countWithKey(key: string) {
  return payments().countDocuments({ idempotencyKey: key });
}

describe("idempotent POST /payments", () => {
  it("replays a retry with the same key and body", async () => {
    const body = { amount: 4200, currency: "USD", customerId: "cust_retry" };
    const before = await payments().countDocuments();
    const first = await post(body, "key-1");
    const second = await post(body, "key-1");

    expect(first.status).toBe(201);
    expect(second.status).toBe(201);
    expect(second.body.id).toBe(first.body.id);
    expect(first.headers["idempotency-replayed"]).toBeUndefined();
    expect(second.headers["idempotency-replayed"]).toBe("true");
    expect(await payments().countDocuments()).toBe(before + 1);
  });

  it("treats an equivalent body after normalization as the same request", async () => {
    const first = await post({ amount: 700, currency: "usd", customerId: "cust_norm" }, "key-2");
    const before = await payments().countDocuments();
    const second = await post({ amount: 700, currency: "USD", customerId: "cust_norm" }, "key-2");

    expect(second.status).toBe(201);
    expect(second.body.id).toBe(first.body.id);
    expect(await payments().countDocuments()).toBe(before);
  });

  it("returns the stored payment unchanged on replay", async () => {
    const body = { amount: 810, currency: "USD", customerId: "cust_same" };
    const first = await post(body, "key-same");
    const before = await payments().countDocuments();
    const replay = await post(body, "key-same");
    const stored = await request(app).get(`/payments/${replay.body.id}`);

    expect(replay.body).toEqual(first.body);
    expect(stored.body).toEqual(first.body);
    expect(await payments().countDocuments()).toBe(before);
  });

  it("rejects the same key with a different amount", async () => {
    await post({ amount: 1000, currency: "USD", customerId: "cust_3" }, "key-3");
    const before = await payments().countDocuments();
    const res = await post({ amount: 2000, currency: "USD", customerId: "cust_3" }, "key-3");

    expect(res.status).toBe(422);
    expect(res.body.error).toBe("idempotency_key_reused");
    expect(await payments().countDocuments()).toBe(before);
    expect(await countWithKey("key-3")).toBe(1);
  });

  it("creates one payment for five simultaneous requests", async () => {
    const body = { amount: 5000, currency: "USD", customerId: "cust_race" };
    const results = await Promise.all(Array.from({ length: 5 }, () => post(body, "key-4")));

    expect(results.map((r) => r.status)).toEqual([201, 201, 201, 201, 201]);
    expect(new Set(results.map((r) => r.body.id)).size).toBe(1);
    expect(await countWithKey("key-4")).toBe(1);
    expect(await payments().countDocuments({ customerId: "cust_race" })).toBe(1);
  });

  it("creates a payment per request without a key", async () => {
    const body = { amount: 300, currency: "USD", customerId: "cust_nokey" };
    const a = await post(body);
    const b = await post(body);

    expect(a.body.id).not.toBe(b.body.id);
    expect(await payments().countDocuments({ customerId: "cust_nokey" })).toBe(2);
  });

  it("creates a payment per distinct key", async () => {
    const body = { amount: 300, currency: "USD", customerId: "cust_keys" };
    const a = await post(body, "key-5");
    const b = await post(body, "key-6");

    expect(a.body.id).not.toBe(b.body.id);
    expect(await payments().countDocuments({ customerId: "cust_keys" })).toBe(2);
  });

  it("rejects a blank key", async () => {
    const body = { amount: 300, currency: "USD", customerId: "cust_blank" };
    const res = await post(body, "   ");

    expect(res.status).toBe(400);
    expect(res.body.error).toBe("invalid_request");
    expect(await payments().countDocuments({ customerId: "cust_blank" })).toBe(0);
  });

  it("rejects a key longer than 255 characters", async () => {
    const body = { amount: 300, currency: "USD", customerId: "cust_long" };
    const res = await post(body, "k".repeat(256));

    expect(res.status).toBe(400);
    expect(res.body.error).toBe("invalid_request");
    expect(await payments().countDocuments({ customerId: "cust_long" })).toBe(0);
  });

  it("does not consume the key on failed validation", async () => {
    const bad = await post({ amount: -5, currency: "USD", customerId: "cust_fail" }, "key-7");
    const good = await post({ amount: 5, currency: "USD", customerId: "cust_fail" }, "key-7");

    expect(bad.status).toBe(400);
    expect(good.status).toBe(201);
    expect(good.headers["idempotency-replayed"]).toBeUndefined();
    expect(await payments().countDocuments({ customerId: "cust_fail" })).toBe(1);
  });
});

describe("idempotency key expiry (72 hours)", () => {
  async function backdate(id: string, hours: number) {
    await payments().updateOne(
      { _id: new ObjectId(id) },
      { $set: { createdAt: new Date(Date.now() - hours * HOUR_MS) } },
    );
  }

  it("creates a new payment when the key is reused after expiry", async () => {
    const body = { amount: 900, currency: "USD", customerId: "cust_exp" };
    const first = await post(body, "exp-1");
    await backdate(first.body.id, 73);
    const second = await post(body, "exp-1");

    expect(second.status).toBe(201);
    expect(second.body.id).not.toBe(first.body.id);
    expect(second.headers["idempotency-replayed"]).toBeUndefined();
    expect(await payments().countDocuments({ customerId: "cust_exp" })).toBe(2);

    const old =await payments().findOne({ _id: new ObjectId(first.body.id) });
    expect(old).not.toBeNull();
    expect(old).not.toHaveProperty("idempotencyKey");
    expect(old).not.toHaveProperty("requestFingerprint");
  });

  it("replays just under 72 hours and does not just over", async () => {
    const body = { amount: 910, currency: "USD", customerId: "cust_edge" };
    const first = await post(body, "exp-2");
    await backdate(first.body.id, 72 - 0.01);
    const within = await post(body, "exp-2");
    expect(within.body.id).toBe(first.body.id);
    expect(within.headers["idempotency-replayed"]).toBe("true");

    await backdate(first.body.id, 72 + 0.01);
    const after = await post(body, "exp-2");
    expect(after.body.id).not.toBe(first.body.id);
    expect(after.headers["idempotency-replayed"]).toBeUndefined();
  });

  it("accepts a different body on an expired key instead of 422", async () => {
    const first = await post({ amount: 100, currency: "USD", customerId: "cust_diff" }, "exp-3");
    await backdate(first.body.id, 100);
    const second = await post({ amount: 200, currency: "USD", customerId: "cust_diff" }, "exp-3");

    expect(second.status).toBe(201);
    expect(second.body.id).not.toBe(first.body.id);
    expect(second.body.amount).toBe(200);
  });

  it("creates one new payment for five simultaneous requests on an expired key", async () => {
    const body = { amount: 920, currency: "USD", customerId: "cust_exprace" };
    const first = await post(body, "exp-4");
    await backdate(first.body.id, 80);
    const results = await Promise.all(Array.from({ length: 5 }, () => post(body, "exp-4")));

    expect(results.map((r) => r.status)).toEqual([201, 201, 201, 201, 201]);
    const ids = new Set(results.map((r) => r.body.id));
    expect(ids.size).toBe(1);
    expect(ids.has(first.body.id)).toBe(false);
    expect(await payments().countDocuments({ customerId: "cust_exprace" })).toBe(2);
  });
});

describe("idempotency index", () => {
  it("rejects a duplicate key but allows many documents without one", async () => {
    const doc = (extra: object) => ({ amount: 1, currency: "USD", customerId: "idx", ...extra });

    await payments().insertOne(doc({ idempotencyKey: "idx-1" }));
    await expect(payments().insertOne(doc({ idempotencyKey: "idx-1" }))).rejects.toMatchObject({
      code: 11000,
    });
    await payments().insertMany([doc({}), doc({}), doc({})]);
    expect(await payments().countDocuments({ customerId: "idx" })).toBe(4);
  });
});
