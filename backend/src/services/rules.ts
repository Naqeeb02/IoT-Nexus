import { Router, json } from "express";
import { z } from "zod";
import { ruleInput, catalog, type RuleInput } from "@nexus/shared";
import { Prisma, type PrismaClient } from "../generated/prisma/client.js";
import { ApiError } from "../errors.js";
const codes = {
  ">": "GT",
  "<": "LT",
  ">=": "GTE",
  "<=": "LTE",
  "==": "EQ",
  "!=": "NE",
} as const;
const missing = () => new ApiError(404, "RULE_NOT_FOUND", "Rule not found.");
function invalid(message: string): never {
  throw new ApiError(400, "INVALID_RULE", message);
}
async function validate(db: PrismaClient, ownerId: string, input: RuleInput) {
  const devices = await db.device.findMany({
    where: {
      ownerId,
      deletedAt: null,
      id: {
        in: [...input.conditions, ...input.actions].map((a) => a.deviceId),
      },
    },
    include: { sensors: true, configuration: true },
  });
  const find = (id: string) =>
    devices.find((d) => d.id === id && d.configuration);
  const sensors = input.conditions.map((c) => {
    const d = find(c.deviceId);
    const sensor = d?.sensors.find((s) => s.metric === d.type);
    if (!d || !sensor || d.kind !== "SENSOR")
      return invalid("Choose a sensor from your own active inventory.");
    const equality = c.operator === "==" || c.operator === "!=";
    if (d.type === "rfid") {
      if (typeof c.value !== "string" || !equality || c.hold)
        invalid(
          "RFID requires a tag list, equality or inequality, and no hold.",
        );
    } else if (
      typeof c.value !== "number" ||
      sensor.minimum?.gt(c.value) ||
      sensor.maximum?.lt(c.value) ||
      (d.type === "motion" && ![0, 1].includes(c.value))
    )
      invalid("Threshold is outside the sensor range.");
    if (c.hysteresis && (equality || d.type === "motion"))
      invalid("Hysteresis requires an ordered numeric threshold.");
    return sensor;
  });
  for (const a of input.actions) {
    const d = find(a.deviceId);
    if (!d?.type || !catalog[d.type]?.states?.includes(a.state))
      invalid(
        "Choose a compatible actuator and state from your own inventory.",
      );
  }
  return sensors[0].id;
}
export function rulesController(db: PrismaClient) {
  const router = Router();
  router.use(json({ limit: "32kb" }));
  router.get("/", async (_req, res) => {
    const data = await db.automationRule.findMany({
      where: {
        authorId: res.locals.identity.user.id,
        archivedAt: null,
        definition: { not: Prisma.DbNull },
      },
      select: { id: true, definition: true, lastRunAt: true, enabled: true },
      orderBy: { createdAt: "desc" },
    });
    res.json({ data, requestId: res.locals.requestId });
  });
  router.get("/history", async (req, res) => {
    const { ruleId } = z
      .strictObject({ ruleId: z.uuid().optional() })
      .parse(req.query);
    const data = await db.ruleExecution.findMany({
      where: { ruleId, rule: { authorId: res.locals.identity.user.id } },
      orderBy: { executedAt: "desc" },
      take: 50,
      include: {
        rule: { select: { name: true } },
        commands: {
          select: {
            id: true,
            parameters: true,
            expiresAt: true,
            device: { select: { name: true } },
            acknowledgement: {
              select: { outcome: true, detail: true, receivedAt: true },
            },
          },
        },
      },
    });
    res.json({ data, requestId: res.locals.requestId });
  });
  router.post("/", async (req, res) => {
    const input = ruleInput.parse(req.body),
      authorId = res.locals.identity.user.id;
    const sensorId = await validate(db, authorId, input);
    const data = await db.automationRule.create({
      data: { authorId, ...fields(input, sensorId) },
    });
    res.status(201).json({ data, requestId: res.locals.requestId });
  });
  router.patch("/:id", async (req, res) => {
    const { enabled } = z
      .strictObject({ enabled: z.boolean() })
      .parse(req.body);
    const where = {
      id: z.uuid().parse(req.params.id),
      authorId: res.locals.identity.user.id,
      archivedAt: null,
    };
    const current = await db.automationRule.findFirst({ where });
    if (!current?.definition) throw missing();
    const input = ruleInput.parse(current.definition);
    if (enabled) await validate(db, where.authorId, input);
    // A removed device must never prevent its owner from switching a rule off.
    if (current.enabled !== enabled) {
      const updated = await db.automationRule.updateMany({
        where: { ...where, definition: { equals: input } },
        data: { enabled, definition: { ...input, enabled }, memory: {} },
      });
      if (!updated.count)
        throw new ApiError(
          409,
          "RULE_CHANGED",
          "Rule changed. Reload before trying again.",
        );
    }
    res.status(204).end();
  });
  router.put("/:id", async (req, res) => {
    const input = ruleInput.parse(req.body),
      authorId = res.locals.identity.user.id;
    const sensorId = await validate(db, authorId, input);
    const result = await db.automationRule.updateMany({
      where: { id: z.uuid().parse(req.params.id), authorId, archivedAt: null },
      data: fields(input, sensorId),
    });
    if (!result.count) throw missing();
    res.status(204).end();
  });
  router.delete("/:id", async (req, res) => {
    const result = await db.automationRule.updateMany({
      where: {
        id: z.uuid().parse(req.params.id),
        authorId: res.locals.identity.user.id,
        archivedAt: null,
      },
      data: { archivedAt: new Date(), enabled: false },
    });
    if (!result.count) throw missing();
    res.status(204).end();
  });
  return router;
}
export function fields(input: RuleInput, sensorId: string) {
  const first = input.conditions[0];
  return {
    sensorId,
    name: input.name,
    enabled: input.enabled,
    comparison: codes[first.operator],
    threshold: typeof first.value === "number" ? first.value : null,
    action: input.actions[0].state,
    definition: input,
    memory: {},
  };
}
