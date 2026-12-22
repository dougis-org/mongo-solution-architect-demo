import { MongoClient, type Db } from "mongodb";

export interface Database {
  client: MongoClient;
  db: Db;
}

export async function connect(uri: string, dbName: string): Promise<Database> {
  const client = new MongoClient(uri);
  await client.connect();
  const db = client.db(dbName);
  await ensureIndexes(db);
  return { client, db };
}

/**
 * Indexes the service relies on. Add new indexes here so they are created at
 * startup and in tests.
 */
export async function ensureIndexes(db: Db): Promise<void> {
  await db.collection("payments").createIndex({ createdAt: -1 });
}
