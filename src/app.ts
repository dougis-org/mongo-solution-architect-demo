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
    console.error(err);
    res.status(500).json({ error: "internal_error" });
  };
  app.use(onError);

  return app;
}
