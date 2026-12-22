import { createApp } from "./app.js";
import { loadConfig } from "./config.js";
import { connect } from "./db.js";

const config = loadConfig();
const { client, db } = await connect(config.mongoUri, config.mongoDb);
const app = createApp(db);

const server = app.listen(config.port, () => {
  console.log(`payments-demo listening on :${config.port}`);
});

async function shutdown(): Promise<void> {
  // Stop accepting connections and let in-flight requests finish, but force
  // exit after a bounded wait so a stuck request cannot hang shutdown.
  const forceExit = setTimeout(() => process.exit(1), 10_000);
  forceExit.unref();
  await new Promise<void>((resolve) => server.close(() => resolve()));
  server.closeIdleConnections();
  await client.close();
  process.exit(0);
}
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
