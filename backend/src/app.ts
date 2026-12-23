import express from "express";
import { operations } from "./controllers/operations.js";
import { analytics } from "./controllers/analytics.js";
import type { startTransport } from "./transport.js";
import { z } from "zod";
import { authController } from "./controllers/auth.js";
import type { authService } from "./services/auth.js";
import type { Health } from "@nexus/shared";
import { devicesController } from "./controllers/devices.js";
import { healthController } from "./controllers/health.js";
import { deviceService } from "./services/devices.js";
import { requestLog } from "./logger.js";
import { ApiError, handleError } from "./errors.js";
import type { monitoring } from "./services/monitor.js";
import type { PrismaClient } from "./generated/prisma/client.js";
import { rulesController } from "./services/rules.js";
import { labRouter } from "./services/lab.js";
import { alertsController } from "./services/alerts.js";

export function createApp(
  check: () => Promise<Health>,
  database: () => Promise<boolean>,
  devices: ReturnType<typeof deviceService>,
  auth?: ReturnType<typeof authService>,
  transport?: ReturnType<typeof startTransport>,
  monitor?: ReturnType<typeof monitoring>,
  db?: PrismaClient,
) {
  const app = express();
  app.disable("x-powered-by");
  app.use(requestLog);
  app.use(healthController(check, database));
  if (auth) {
    app.use(authController(auth));
    if (db) {
      app.use("/api/v1", operations(db));
      app.use("/api/v1/analytics", analytics(db));
    }
    if (db) app.use("/api/v1/alerts", alertsController(db, transport?.changed));
    if (db) app.use("/api/v1/rules", rulesController(db));
    if (monitor) {
      app.get("/api/v1/monitor", async (_req, res) => {
        const data = await monitor.snapshot(res.locals.identity.user);
        res.json({ data, requestId: res.locals.requestId });
      });
      app.get("/api/v1/devices/:id/history", async (req, res) => {
        const data = await monitor.history(
          res.locals.identity.user,
          req.params.id,
          req.query,
        );
        res.json({ data, requestId: res.locals.requestId });
      });
    }
    if (transport) {
      if (db) app.use("/api/v1/lab", labRouter(db, transport));
      app.post(
        "/api/v1/devices/:id/simulation",
        express.json({ limit: "8kb" }),
        async (req, res) => {
          const data = await transport.configure(
            z.uuid().parse(req.params.id),
            res.locals.identity.user,
            req.body,
          );
          res.json({ data, requestId: res.locals.requestId });
        },
      );
      app.post(
        "/api/v1/devices/:id/commands",
        express.json({ limit: "8kb" }),
        async (req, res) => {
          const { state } = z
            .strictObject({ state: z.string().min(1).max(16) })
            .parse(req.body);
          const data = await transport.ping(
            z.uuid().parse(req.params.id),
            res.locals.identity.user,
            state,
          );
          res.status(202).json({ data, requestId: res.locals.requestId });
        },
      );
      app.post("/api/v1/devices/:id/ping", async (req, res) => {
        const data = await transport.ping(
          z.uuid().parse(req.params.id),
          res.locals.identity.user,
        );
        res.status(202).json({ data, requestId: res.locals.requestId });
      });
      app.get("/api/v1/devices/:id/commands/:commandId", async (req, res) => {
        const data = await transport.result(
          z.uuid().parse(req.params.id),
          z.uuid().parse(req.params.commandId),
          res.locals.identity.user,
        );
        res.json({ data, requestId: res.locals.requestId });
      });
    }
    app.use(devicesController(devices));
  }
  app.use((_req, _res, next) =>
    next(new ApiError(404, "NOT_FOUND", "Route not found.")),
  );
  app.use(handleError);
  return app;
}
