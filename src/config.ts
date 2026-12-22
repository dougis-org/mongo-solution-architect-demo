export interface Config {
  port: number;
  mongoUri: string;
  mongoDb: string;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  return {
    port: Number(env.PORT ?? 3000),
    mongoUri: env.MONGODB_URI ?? "mongodb://localhost:27017",
    mongoDb: env.MONGODB_DB ?? "payments_demo",
  };
}
