import { Router, json } from "express";
import { deviceInput } from "@nexus/shared";
import { z } from "zod";
import { DeviceKind } from "../generated/prisma/client.js";
import type { deviceService } from "../services/devices.js";

const integer = z.string().regex(/^\d+$/).transform(Number);
const filters = z.strictObject({
  kind: z.enum(DeviceKind).optional(),
  locationId: z.uuid().optional(),
  limit: integer.pipe(z.int().min(1).max(100)).default(25),
  offset: integer.pipe(z.int().min(0).max(1000000)).default(0),
});

export function devicesController(service: ReturnType<typeof deviceService>) {
  const router = Router();
  const path = "/api/v1/devices";
  router.post(path, json({ limit: "8kb" }), async (req, res) => {
    const data = await service.save(
      deviceInput.parse(req.body),
      res.locals.identity.user,
    );
    res.status(201).json({ data, requestId: res.locals.requestId });
  });
  router.put(path + "/:id", json({ limit: "8kb" }), async (req, res) => {
    const data = await service.save(
      deviceInput.parse(req.body),
      res.locals.identity.user,
      z.uuid().parse(req.params.id),
    );
    res.json({ data, requestId: res.locals.requestId });
  });
  router.delete(path + "/:id", async (req, res) => {
    await service.remove(
      z.uuid().parse(req.params.id),
      res.locals.identity.user,
    );
    res.status(204).end();
  });
  router.get("/api/v1/devices", async (req, res) => {
    const query = filters.parse(req.query);
    const data = await service.list(query, res.locals.identity.user);
    res.json({
      data,
      meta: { limit: query.limit, offset: query.offset, count: data.length },
      requestId: res.locals.requestId,
    });
  });
  router.get("/api/v1/devices/:id", async (req, res) => {
    z.strictObject({}).parse(req.query);
    const data = await service.get(
      z.uuid().parse(req.params.id),
      res.locals.identity.user,
    );
    res.json({ data, requestId: res.locals.requestId });
  });
  return router;
}
