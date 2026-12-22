import express, { type ErrorRequestHandler, type Express } from "express";
import type { Db } from "mongodb";
import { PaymentsRepository } from "./payments/repository.js";
import { paymentsRouter } from "./payments/routes.js";

export function createApp(db: Db): Express {
  const app = express();
  app.use(express.json());

  app.get("/health", (_req, res) => {
    res.json({ status: "ok" });
  });

  app.use("/payments", paymentsRouter(new PaymentsRepository(db)));

  const onError: ErrorRequestHandler = (err, _req, res, _next) => {
    const status = (err as { status?: unknown }).status;
    if (typeof status === "number" && status >= 400 && status < 500) {
      res.status(status).json({ error: "invalid_request" });
      return;
    }
    console.error(err);
    res.status(500).json({ error: "internal_error" });
  };
  app.use(onError);

  return app;
}
