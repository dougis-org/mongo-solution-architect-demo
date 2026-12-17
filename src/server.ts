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
  server.close();
  await client.close();
  process.exit(0);
}
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
