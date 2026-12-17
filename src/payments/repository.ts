import { ObjectId, type Collection, type Db } from "mongodb";
import type { CreatePaymentInput, PaymentDoc } from "./types.js";

export class PaymentsRepository {
  private readonly payments: Collection<PaymentDoc>;

  constructor(db: Db) {
    this.payments = db.collection<PaymentDoc>("payments");
  }

  async create(input: CreatePaymentInput): Promise<PaymentDoc> {
    const doc: PaymentDoc = {
      _id: new ObjectId(),
      amount: input.amount,
      currency: input.currency,
      customerId: input.customerId,
      status: "captured",
      createdAt: new Date(),
    };
    await this.payments.insertOne(doc);
    return doc;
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
