import { Router, json } from "express";
import { z } from "zod";
import { alertLabels, type AlertSummary } from "@nexus/shared";
import { Prisma, type PrismaClient } from "../generated/prisma/client.js";
import { ApiError } from "../errors.js";

const query = z.strictObject({
  q: z.string().trim().max(100).optional(),
  page: z.coerce.number().int().min(1).max(1000000).default(1),
  severity: z.enum(["INFO", "WARNING", "CRITICAL"]).optional(),
  status: z.enum(["active", "acknowledged", "resolved", "open"]).optional(),
  type: z.enum(Object.keys(alertLabels)).optional(),
  unread: z.literal("true").optional(),
});
const action = z.discriminatedUnion("action", [
  z.strictObject({ action: z.enum(["read", "acknowledge"]) }),
  z.strictObject({
    action: z.literal("resolve"),
    reason: z.string().trim().min(1).max(500),
  }),
]);
const include = {
  device: { select: { name: true, location: { select: { name: true } } } },
} as const;
function present(row: Prisma.AlertGetPayload<{ include: typeof include }>) {
  const { device, ...item } = row;
  return {
    ...item,
    trackingKey: undefined,
    deviceName: item.deviceName ?? device.name,
    locationName: item.locationName ?? device.location.name,
  };
}
const missing = () =>
  new ApiError(404, "ALERT_NOT_FOUND", "Incident not found.");

export async function alertSummary(
  db: PrismaClient,
  owner: string,
): Promise<AlertSummary> {
  if (!("trackingKey" in Prisma.AlertScalarFieldEnum))
    throw new ApiError(
      503,
      "ALERT_SETUP",
      "Apply the incident migration and regenerate Prisma first.",
    );
  const [counts] = await db.$queryRaw<Omit<AlertSummary, "revision">[]>`
    SELECT
      (count(*) FILTER (WHERE a."readAt" IS NULL))::int AS unread,
      (count(*) FILTER (WHERE a."resolvedAt" IS NULL AND a."acknowledgedAt" IS NULL))::int AS active,
      (count(*) FILTER (WHERE a."resolvedAt" IS NULL AND a."acknowledgedAt" IS NOT NULL))::int AS acknowledged,
      (count(*) FILTER (WHERE a."resolvedAt" IS NULL AND a.severity='CRITICAL'))::int AS critical,
      (count(*) FILTER (WHERE a."resolvedAt" IS NOT NULL))::int AS resolved
    FROM "Alert" a JOIN "Device" d ON d.id=a."deviceId"
    WHERE d."ownerId"=${owner}::uuid`;
  return { ...counts, revision: JSON.stringify(counts) };
}

export function alertsController(
  db: PrismaClient,
  changed?: (owner: string) => void,
) {
  const router = Router();
  router.use((_req, _res, next) => {
    if (!("trackingKey" in Prisma.AlertScalarFieldEnum))
      throw new ApiError(
        503,
        "ALERT_SETUP",
        "Apply the incident migration and regenerate Prisma first.",
      );
    next();
  });
  router.use(json({ limit: "4kb" }));
  router.get("/summary", async (_req, res) => {
    const data = await alertSummary(db, res.locals.identity.user.id);
    res.json({ data, requestId: res.locals.requestId });
  });
  router.get("/", async (req, res) => {
    const ownerId: string = res.locals.identity.user.id;
    const { q, page, severity, type, status, unread } = query.parse(req.query);
    const where: Prisma.AlertWhereInput = {
      device: { ownerId },
      severity,
      type,
      readAt: unread ? null : undefined,
      resolvedAt:
        status === "resolved" ? { not: null } : status ? null : undefined,
      acknowledgedAt:
        status === "acknowledged"
          ? { not: null }
          : status === "active"
            ? null
            : undefined,
    };
    if (q) {
      const filter = {
        contains: q.replace(/[\\%_]/g, "\\$&"),
        mode: "insensitive" as const,
      };
      where.OR = [
        { message: filter },
        { deviceName: filter },
        { locationName: filter },
        { actual: filter },
        { resolutionReason: filter },
        { type: filter },
      ];
      if (z.uuid().safeParse(q).success)
        where.OR.push({ id: q }, { deviceId: q });
    }
    const data = await db.$transaction(
      async (tx) => {
        const total = await tx.alert.count({ where });
        const pages = Math.max(1, Math.ceil(total / 12));
        const current = Math.min(page, pages);
        const rows = await tx.alert.findMany({
          where,
          include,
          orderBy: [{ createdAt: "desc" }, { id: "desc" }],
          take: 12,
          skip: (current - 1) * 12,
        });
        return { total, page: current, pages, items: rows.map(present) };
      },
      { isolationLevel: "RepeatableRead" },
    );
    res.json({ data, requestId: res.locals.requestId });
  });
  router.get("/:id", async (req, res) => {
    const row = await db.alert.findFirst({
      where: {
        id: z.uuid().parse(req.params.id),
        device: { ownerId: res.locals.identity.user.id },
      },
      include,
    });
    if (!row) throw missing();
    res.json({ data: present(row), requestId: res.locals.requestId });
  });
  router.post("/read-all", async (req, res) => {
    z.strictObject({}).parse(req.body);
    const ownerId: string = res.locals.identity.user.id;
    await db.alert.updateMany({
      where: { device: { ownerId }, readAt: null },
      data: { readAt: new Date() },
    });
    changed?.(ownerId);
    res.status(204).end();
  });
  router.patch("/:id", async (req, res) => {
    const id = z.uuid().parse(req.params.id),
      ownerId: string = res.locals.identity.user.id;
    const input = action.parse(req.body);
    const where = { id, device: { ownerId } };
    await db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT set_config('nexus.actor',${ownerId},true)`;
      const found = await tx.alert.findFirst({
        where,
        select: { deviceId: true },
      });
      if (!found) throw missing();
      await tx.$queryRaw`SELECT id FROM "Device" WHERE id=${found.deviceId}::uuid FOR NO KEY UPDATE`;
      const row = await tx.alert.findFirst({ where });
      if (!row) throw missing();
      const now = new Date();
      if (input.action === "read") {
        await tx.alert.updateMany({
          where: { ...where, readAt: null },
          data: { readAt: now },
        });
        return;
      }
      if (row.resolvedAt)
        throw new ApiError(
          409,
          "RESOLVED",
          "This incident is already resolved.",
        );
      if (input.action === "resolve") {
        const continuous = [
          "THRESHOLD",
          "WATER_LOW",
          "WATER_OVERFLOW",
          "MALFUNCTION",
          "DISCONNECTED",
          "NETWORK",
        ].includes(row.type);
        await tx.alert.updateMany({
          where: { ...where, resolvedAt: null },
          data: {
            resolvedAt: now,
            resolutionReason: input.reason,
            trackingKey: continuous ? row.trackingKey : null,
          },
        });
      } else {
        await tx.alert.updateMany({
          where: { ...where, acknowledgedAt: null, resolvedAt: null },
          data: { acknowledgedAt: now },
        });
      }
    });
    changed?.(ownerId);
    res.status(204).end();
  });
  return router;
}
