import { Router } from "express";
import { IdempotencyKeyReusedError, type PaymentsRepository } from "./repository.js";
import { toResponse } from "./types.js";
import { validateCreatePayment, validateIdempotencyKey } from "./validation.js";

export function paymentsRouter(repo: PaymentsRepository): Router {
  const router = Router();

  router.post("/", async (req, res, next) => {
    try {
      const result = validateCreatePayment(req.body);
      if (!result.ok) {
        res.status(400).json({ error: "invalid_request", details: result.errors });
        return;
      }
      const keyResult = validateIdempotencyKey(req.get("Idempotency-Key"));
      if (!keyResult.ok) {
        res.status(400).json({ error: "invalid_request", details: [keyResult.error] });
        return;
      }
      const { payment, replayed } = await repo.create(result.value, keyResult.key);
      if (replayed) {
        res.set("Idempotency-Replayed", "true");
      }
      res.status(201).json(toResponse(payment));
    } catch (err) {
      if (err instanceof IdempotencyKeyReusedError) {
        res.status(422).json({ error: "idempotency_key_reused" });
        return;
      }
      next(err);
    }
  });

  router.get("/:id", async (req, res, next) => {
    try {
      const payment = await repo.findById(req.params.id);
      if (!payment) {
        res.status(404).json({ error: "not_found" });
        return;
      }
      res.json(toResponse(payment));
    } catch (err) {
      next(err);
    }
  });

  return router;
}
