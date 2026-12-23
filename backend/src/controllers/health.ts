import { Router } from "express";
import type { Health } from "@nexus/shared";
import { ApiError } from "../errors.js";
export function healthController(
  check: () => Promise<Health>,
  database: () => Promise<boolean>,
) {
  const router = Router();
  router.get("/health", async (_req, res) => {
    const checks = await check();
    res.status(Object.values(checks).every(Boolean) ? 200 : 503).json(checks);
  });
  router.get("/health/db", async (_req, res) => {
    const available = await database();
    if (!available)
      throw new ApiError(503, "DATABASE_UNAVAILABLE", "Database unavailable.");
    res.json({
      data: { database: available },
      requestId: res.locals.requestId,
    });
  });
  return router;
}
