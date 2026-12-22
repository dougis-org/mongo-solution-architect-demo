import type { ObjectId } from "mongodb";

export type PaymentStatus = "captured";

export interface PaymentDoc {
  _id: ObjectId;
  amount: number; // minor units, for example cents
  currency: string; // ISO 4217 code, upper case
  customerId: string;
  status: PaymentStatus;
  createdAt: Date;
  idempotencyKey?: string;
  requestFingerprint?: string;
}

/** Shape returned by the API. */
export interface PaymentResponse {
  id: string;
  amount: number;
  currency: string;
  customerId: string;
  status: PaymentStatus;
  createdAt: string;
}

export interface CreatePaymentInput {
  amount: number;
  currency: string;
  customerId: string;
}

export function toResponse(doc: PaymentDoc): PaymentResponse {
  return {
    id: doc._id.toHexString(),
    amount: doc.amount,
    currency: doc.currency,
    customerId: doc.customerId,
    status: doc.status,
    createdAt: doc.createdAt.toISOString(),
  };
}
