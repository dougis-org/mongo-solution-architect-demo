import { Router } from "express";
import type { PaymentsRepository } from "./repository.js";
import { toResponse } from "./types.js";
import { validateCreatePayment } from "./validation.js";

export function paymentsRouter(repo: PaymentsRepository): Router {
  const router = Router();

  router.post("/", async (req, res, next) => {
    try {
      const result = validateCreatePayment(req.body);
      if (!result.ok) {
        res.status(400).json({ error: "invalid_request", details: result.errors });
        return;
      }
      const payment = await repo.create(result.value);
      res.status(201).json(toResponse(payment));
    } catch (err) {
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
