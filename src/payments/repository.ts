import { MongoServerError, ObjectId, type Collection, type Db } from "mongodb";
import type { CreatePaymentInput, PaymentDoc } from "./types.js";
import { fingerprint } from "./validation.js";

/** A key stops deduplicating this long after its payment was created. */
export const IDEMPOTENCY_WINDOW_MS = 72 * 60 * 60 * 1000;

const MAX_CREATE_ATTEMPTS = 5;

export interface CreateResult {
  payment: PaymentDoc;
  replayed: boolean;
}

/** The key was already used by a request with a different amount, currency or customer. */
export class IdempotencyKeyReusedError extends Error {
  constructor() {
    super("idempotency_key_reused");
    this.name = "IdempotencyKeyReusedError";
  }
}

function isIdempotencyKeyConflict(err: unknown): boolean {
  return (
    err instanceof MongoServerError &&
    err.code === 11000 &&
    err.keyPattern !== undefined &&
    "idempotencyKey" in err.keyPattern
  );
}

export class PaymentsRepository {
  private readonly payments: Collection<PaymentDoc>;

  constructor(db: Db) {
    this.payments = db.collection<PaymentDoc>("payments");
  }

  async create(input: CreatePaymentInput, idempotencyKey?: string): Promise<CreateResult> {
    if (idempotencyKey === undefined) {
      const payment = this.newDoc(input);
      await this.payments.insertOne(payment);
      return { payment, replayed: false };
    }

    const requestFingerprint = fingerprint(input);

    for (let attempt = 0; attempt < MAX_CREATE_ATTEMPTS; attempt++) {
      const payment: PaymentDoc = { ...this.newDoc(input), idempotencyKey, requestFingerprint };
      try {
        await this.payments.insertOne(payment);
        return { payment, replayed: false };
      } catch (err) {
        if (!isIdempotencyKeyConflict(err)) {
          throw err;
        }
      }

      const existing = await this.payments.findOne({ idempotencyKey });
      if (!existing) {
        continue; // key was released between the insert and the read
      }

      const cutoff = new Date(Date.now() - IDEMPOTENCY_WINDOW_MS);
      if (existing.createdAt <= cutoff) {
        // Expired: release the key (the payment stays) and retry the insert.
        // The conditional update is atomic, so concurrent requests race safely.
        await this.payments.updateOne(
          { _id: existing._id, idempotencyKey, createdAt: { $lte: cutoff } },
          { $unset: { idempotencyKey: "", requestFingerprint: "" } },
        );
        continue;
      }

      if (existing.requestFingerprint !== requestFingerprint) {
        throw new IdempotencyKeyReusedError();
      }
      return { payment: existing, replayed: true };
    }

    throw new Error("could not create payment: idempotency key contention");
  }

  private newDoc(input: CreatePaymentInput): PaymentDoc {
    return {
      _id: new ObjectId(),
      amount: input.amount,
      currency: input.currency,
      customerId: input.customerId,
      status: "captured",
      createdAt: new Date(),
    };
  }

  async findById(id: string): Promise<PaymentDoc | null> {
    if (!ObjectId.isValid(id)) {
      return null;
    }
    return this.payments.findOne({ _id: new ObjectId(id) });
  }

  async count(): Promise<number> {
    return this.payments.countDocuments();
  }
}
