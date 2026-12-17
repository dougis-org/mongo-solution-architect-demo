import { MongoClient, type Db } from "mongodb";
import { ensureIndexes } from "../src/db.js";

const uri = process.env.MONGODB_URI ?? "mongodb://localhost:27017";

export interface TestDb {
  client: MongoClient;
  db: Db;
  cleanup: () => Promise<void>;
}

/** A throwaway database per test file so runs never touch real data. */
export async function createTestDb(): Promise<TestDb> {
  const client = new MongoClient(uri, { serverSelectionTimeoutMS: 3000 });
  await client.connect();
  const db = client.db(`payments_demo_test_${process.pid}_${Date.now()}`);
  await ensureIndexes(db);
  return {
    client,
    db,
    cleanup: async () => {
      await db.dropDatabase();
      await client.close();
    },
  };
}
