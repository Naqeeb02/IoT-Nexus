import { randomUUID, randomInt } from "node:crypto";
import { Router, json } from "express";
import { z } from "zod";
import {
  catalog,
  labs,
  labRanges,
  tankLevel,
  report,
  settings,
  ruleInput,
  offlineMs,
  type LabKey,
  type LabView,
  type Condition,
} from "@nexus/shared";
import { type PrismaClient, Prisma } from "../generated/prisma/client.js";
import type { startTransport } from "../transport.js";
import { ApiError } from "../errors.js";
import { fields } from "./rules.js";
import { events, waterAlerts } from "./labEvents.js";
import { clearDevice } from "./incidents.js";

export const labKey = z.enum(["classroom", "home", "water"]);
const name = (owner: string, key: LabKey) => "lab:" + owner + ":" + key;
function defaults(
  key: LabKey,
  type: string,
  scenario: string,
  resetAt: string,
) {
  const manual = type === "rfid" || type === "motion";
  return settings.parse({
    scenario,
    seed: randomInt(2147483647),
    mode: manual ? "Manual" : "Automatic",
    manual: type === "motion" ? 0 : null,
    lab: { key, paused: false, resetAt },
  });
}
type Template = [
  string,
  string,
  Condition["operator"],
  string | number,
  string,
  string,
];
const templates: Record<LabKey, Template[]> = {
  classroom: [
    ["Cooling above 35 °C", "temperature", ">", 35, "fan", "ON"],
    ["Stop cooling below 30 °C", "temperature", "<", 30, "fan", "OFF"],
    ["Motion lighting", "motion", "==", 1, "lamp", "ON"],
    ["Lights off after five quiet minutes", "motion", "==", 0, "lamp", "OFF"],
  ],
  home: [
    ["Resident access", "rfid", "==", "RESIDENT-01", "lock", "UNLOCKED"],
    ["Unknown card alarm", "rfid", "!=", "RESIDENT-01", "buzzer", "ON"],
    ["Entry lighting", "motion", "==", 1, "lamp", "ON"],
    ["Lights off after five quiet minutes", "motion", "==", 0, "lamp", "OFF"],
  ],
  water: [
    ["Low level refill", "water", "<", 20, "pump", "ON"],
    ["High level cut-off", "water", ">", 90, "pump", "OFF"],
  ],
};
async function provision(
  tx: Prisma.TransactionClient,
  ownerId: string,
  key: LabKey,
) {
  const title = labs[key].title;
  const scenario = await tx.simulationScenario.create({
    data: { name: name(ownerId, key), durationSeconds: 86400 },
  });
  const location = await tx.location.create({
    data: { code: randomUUID(), name: title },
  });
  const ids: Record<string, string> = {},
    sensors: Record<string, string> = {};
  const resetAt = new Date().toISOString();
  for (const type of labs[key].types) {
    const spec = catalog[type],
      range = labRanges[type];
    const d = await tx.device.create({
      data: {
        ownerId,
        locationId: location.id,
        name: title + " · " + spec.label,
        key: "lab-" + randomUUID(),
        groupName: title,
        type,
        kind: spec.states ? "ACTUATOR" : "SENSOR",
        configuration: {
          create: {
            enabled: true,
            intervalSeconds: 1,
            desired: spec.states?.[0],
            simulation: defaults(key, type, scenario.id, resetAt),
          },
        },
        sensors: spec.states
          ? undefined
          : {
              create: {
                metric: type,
                unit: spec.unit,
                minimum: range?.[0],
                maximum: range?.[1],
              },
            },
      },
      include: { sensors: true },
    });
    ids[type] = d.id;
    if (d.sensors[0]) sensors[type] = d.sensors[0].id;
  }
  const ruleIds: string[] = [];
  for (const [label, sensor, operator, value, target, state] of templates[
    key
  ]) {
    const input = ruleInput.parse({
      name: title + " · " + label,
      enabled: true,
      logic: "AND",
      cooldown: 0,
      window: null,
      conditions: [
        {
          deviceId: ids[sensor],
          operator,
          value,
          hysteresis: 0,
          hold: sensor === "motion" && value === 0 ? 300 : 0,
        },
      ],
      actions: [{ deviceId: ids[target], state }],
    });
    const r = await tx.automationRule.create({
      data: { authorId: ownerId, ...fields(input, sensors[sensor]) },
    });
    ruleIds.push(r.id);
  }
  await tx.scenarioDevice.createMany({
    data: Object.values(ids).map((deviceId) => ({
      scenarioId: scenario.id,
      deviceId,
      parameters: { ruleIds },
    })),
  });
}
const membership = (ownerId: string, key: LabKey) => ({
  scenario: { name: name(ownerId, key) },
  device: { ownerId, deletedAt: null },
});
const members = (db: Prisma.TransactionClient, ownerId: string, key: LabKey) =>
  db.scenarioDevice.findMany({
    where: membership(ownerId, key),
    include: {
      device: { include: { configuration: true, state: true, sensors: true } },
    },
  });
export async function labSnapshot(
  db: PrismaClient,
  ownerId: string,
  key: LabKey,
): Promise<LabView> {
  const rows = await members(db, ownerId, key);
  if (!rows.length)
    return { phase: "Ready", devices: [], rules: [], events: [], alerts: [] };
  const meta = settings.parse(rows[0].device.configuration!.simulation).lab!;
  const ids = new Set(rows.map((r) => r.deviceId));
  const since = new Date(meta.resetAt);
  // Read the latest command, ACK and sensor evidence for the entire room
  // in one statement, without competing for a pool connection per device.
  const evidence = await db.$queryRaw<
    {
      id: string;
      commandId: string | null;
      expiresAt: Date | null;
      outcome: string | null;
      detail: string | null;
      observedAt: Date | null;
      value: string | null;
    }[]
  >(Prisma.sql`
    SELECT d.id, c.id AS "commandId", c."expiresAt", a.outcome::text AS outcome,
      a.detail, sample."observedAt", sample.value
    FROM "Device" d
    LEFT JOIN LATERAL (
      SELECT id,"expiresAt" FROM "Command"
      WHERE "deviceId"=d.id AND "createdAt">=${since} AND action IN ('SET_STATE','SCAN')
      ORDER BY "createdAt" DESC,id DESC LIMIT 1
    ) c ON true
    LEFT JOIN "Acknowledgement" a ON a."commandId"=c.id
    LEFT JOIN LATERAL (
      (SELECT r."observedAt",r.value::text AS value,0 AS priority
       FROM "Sensor" s JOIN "SensorReading" r ON r."sensorId"=s.id
       WHERE s."deviceId"=d.id AND s.metric=d.type AND d.type<>'rfid'
       AND r."messageId" IS NOT NULL AND r."observedAt">=${since}
       ORDER BY r."observedAt" DESC LIMIT 1)
      UNION ALL
      (SELECT "observedAt",value,1 AS priority FROM "DeviceEvent"
       WHERE "deviceId"=d.id AND kind=d.type AND "observedAt">=${since}
       ORDER BY "observedAt" DESC LIMIT 1)
      ORDER BY "observedAt" DESC,priority LIMIT 1
    ) sample ON true
    WHERE d."ownerId"=${ownerId}::uuid AND d."deletedAt" IS NULL
      AND d.id IN (${Prisma.join([...ids].map((id) => Prisma.sql`${id}::uuid`))})
  `);
  const devices = rows.map(({ device: d }) => {
    const config = d.configuration!,
      s = settings.parse(config.simulation),
      type = d.type!;
    const checkpoint = report.safeParse(d.state?.attributes).data;
    const current =
      checkpoint?.generation === config.generation &&
      checkpoint.room === d.locationId;
    const recent =
      current &&
      d.state?.lastSeenAt &&
      Date.now() - d.state.lastSeenAt.getTime() < offlineMs;
    const online =
      current &&
      d.state?.connectivity === "ONLINE" &&
      d.state.lastSeenAt &&
      Date.now() - d.state.lastSeenAt.getTime() < offlineMs;
    const latest = evidence.find((row) => row.id === d.id);
    const command = latest?.commandId ? latest : null;
    const ack = command?.outcome ? command : null;
    const status = meta.paused
      ? "Paused"
      : !current && s.mode === "Network Failure"
        ? "Offline"
        : !current
          ? "Syncing"
          : recent && checkpoint.mode === "Device Failure"
            ? "Device failure"
            : online
              ? "Online"
              : "Offline";
    const sample =
      !(meta.external && checkpoint?.tank?.condition === "ERROR") &&
      latest?.observedAt &&
      latest.value !== null
        ? { observedAt: latest.observedAt, value: latest.value }
        : null;
    const value =
      d.kind === "ACTUATOR"
        ? current
          ? checkpoint.value
          : null
        : sample
          ? type === "rfid"
            ? sample.value
            : Number(sample.value)
          : null;
    const confirmed =
      !!online &&
      (meta.external !== undefined ||
        !command ||
        (ack?.outcome === "SUCCESS" && ack.detail === value));
    return {
      id: d.id,
      type,
      mode: s.mode,
      observedMode: current ? checkpoint.mode : undefined,
      status,
      value,
      confirmed,
      at:
        sample?.observedAt.toISOString() ??
        d.state?.lastSeenAt?.toISOString() ??
        null,
      command: command
        ? ack
          ? ack.outcome + " · " + ack.detail
          : command.expiresAt && command.expiresAt < new Date()
            ? "Expired"
            : "Awaiting ACK"
        : null,
    };
  });
  const rules = await db.automationRule.findMany({
    where: {
      authorId: ownerId,
      archivedAt: null,
      sensor: { deviceId: { in: [...ids] } },
    },
    include: {
      executions: {
        where: { executedAt: { gte: since } },
        orderBy: { executedAt: "desc" },
        take: 1,
      },
    },
  });
  const alerts = await db.alert.findMany({
    where: { deviceId: { in: [...ids] }, ...waterAlerts },
  });
  return {
    external: !!meta.external,
    tank: meta.external
      ? report.safeParse(
          rows.find((r) => r.device.type === "water")?.device.state?.attributes,
        ).data?.tank
      : undefined,
    phase: meta.paused ? "Paused" : "Running",
    devices,
    events: events(ownerId, ids, meta.resetAt),
    alerts: alerts.map((a) => a.message),
    rules: rules.map((r) => ({
      id: r.id,
      name: r.name,
      enabled: r.enabled,
      active:
        r.enabled &&
        !meta.external &&
        !meta.paused &&
        !!(r.memory as { latched?: boolean }).latched,
      last: r.executions[0]?.outcome ?? r.executions[0]?.detail ?? null,
    })),
  };
}
const mode = z.enum([
  "Automatic",
  "Manual",
  "Device Failure",
  "Network Failure",
]);
const action = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("source"), external: z.boolean() }),
  z.strictObject({ action: z.enum(["start", "pause", "resume", "reset"]) }),
  z.strictObject({
    action: z.literal("mode"),
    deviceId: z.uuid(),
    mode,
    value: z.number().optional(),
  }),
  z.strictObject({
    action: z.literal("scan"),
    tag: z.string().regex(/^[A-Za-z0-9_-]{1,64}$/),
  }),
]);
const reject = () =>
  new ApiError(
    409,
    "LAB_STATE",
    "Start or resume this scenario and check its devices.",
  );
export function labRouter(
  db: PrismaClient,
  transport: ReturnType<typeof startTransport>,
) {
  const router = Router();
  router.get("/water/connection", async (_req, res) => {
    const row = await db.scenarioDevice.findFirst({
      where: membership(res.locals.identity.user.id, "water"),
      select: {
        device: { select: { configuration: { select: { simulation: true } } } },
      },
    });
    const id = settings.parse(row?.device.configuration?.simulation ?? {}).lab
      ?.external;
    res.json({
      data: {
        available: transport.tank.available(),
        paired: !!id && transport.tank.paired(id),
        controllable: !!id && transport.tank.controllable(id),
      },
    });
  });
  router.post("/water/target", json({ limit: "1kb" }), async (req, res) => {
    const { level } = z.strictObject({ level: tankLevel }).parse(req.body);
    const distance = await transport.tank.move(
      res.locals.identity.user.id,
      level,
    );
    res.json({ data: { distance }, requestId: res.locals.requestId });
  });
  router.get("/:key", async (req, res) => {
    const data = await labSnapshot(
      db,
      res.locals.identity.user.id,
      labKey.parse(req.params.key),
    );
    res.json({ data, requestId: res.locals.requestId });
  });
  router.post("/:key", json({ limit: "4kb" }), async (req, res) => {
    const user = res.locals.identity.user,
      ownerId: string = user.id,
      key = labKey.parse(req.params.key),
      input = action.parse(req.body);
    if (input.action === "scan") {
      const member = (await members(db, ownerId, key)).find(
        (r) => r.device.type === "rfid",
      );
      if (!member) throw reject();
      const data = await transport.ping(
        member.deviceId,
        user,
        undefined,
        undefined,
        input.tag,
      );
      res.status(202).json({ data, requestId: res.locals.requestId });
      return;
    }
    const session =
      input.action === "source" && input.external ? randomUUID() : undefined;
    let previous: string | undefined;
    if (session && !transport.tank.available())
      throw new ApiError(
        503,
        "BRIDGE_OFFLINE",
        "Start the Tinkercad bridge first.",
      );
    await db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT set_config('nexus.actor',${user.id},true)`;
      await tx.$queryRaw`SELECT id FROM "User" WHERE id=${ownerId}::uuid FOR UPDATE`;
      const rows = await members(tx, ownerId, key);
      if (input.action === "start") {
        if (!rows.length) await provision(tx, ownerId, key);
        return;
      }
      if (!rows.length) throw reject();
      previous = settings.parse(rows[0].device.configuration!.simulation).lab
        ?.external;
      if (previous && input.action !== "source") throw reject();
      if (
        input.action === "source" &&
        (key !== "water" ||
          rows.length !== 2 ||
          rows.some((r) => !r.device.configuration?.enabled))
      )
        throw reject();
      const paused = settings.parse(rows[0].device.configuration!.simulation)
        .lab?.paused;
      if (
        (input.action === "resume" && !paused) ||
        (input.action === "pause" && paused)
      )
        throw reject();
      const ids = rows.map((r) => r.deviceId).sort();
      for (const id of ids)
        await tx.$queryRaw`SELECT id FROM "Device" WHERE id=${id}::uuid FOR NO KEY UPDATE`;
      if (input.action === "pause" || input.action === "reset") {
        await tx.command.updateMany({
          where: {
            deviceId: { in: ids },
            alertChecked: false,
            acknowledgement: null,
          },
          data: { alertChecked: true },
        });
        await tx.ruleExecution.updateMany({
          where: {
            rule: { sensor: { deviceId: { in: ids } } },
            alertChecked: false,
            outcome: null,
          },
          data: { alertChecked: true },
        });
      }
      const resetAt = new Date().toISOString();
      if (
        input.action === "mode" &&
        !rows.some((r) => r.deviceId === input.deviceId)
      )
        throw reject();
      for (const row of rows) {
        const d = row.device,
          type = d.type!,
          s = settings.parse(d.configuration!.simulation);
        if (!s.lab || s.lab.key !== key) throw reject();
        if (input.action === "source") {
          if (paused) throw reject();
          await clearDevice(tx, d.id, "Tank source switched.");
          await tx.deviceConfiguration.update({
            where: { deviceId: d.id },
            data: {
              generation: { increment: 1 },
              simulation: settings.parse({
                ...s,
                lab: { ...s.lab, resetAt, external: session },
              }),
            },
          });
          await tx.deviceState.updateMany({
            where: { deviceId: d.id },
            data: { attributes: {}, lastSeenAt: null, connectivity: "UNKNOWN" },
          });
          await tx.activityLog.create({
            data: {
              actorId: ownerId,
              deviceId: d.id,
              action: "tank.source",
              metadata: { source: session ? "Tinkercad" : "Internal" },
            },
          });
          continue;
        }
        if (input.action === "mode") {
          if (input.deviceId !== d.id) continue;
          if (s.lab.paused) throw reject();
          const manual = input.mode === "Manual",
            value = input.value;
          const range = labRanges[type] ?? [0, 1];
          if (value !== undefined && (!manual || type === "rfid"))
            throw reject();
          if (
            manual &&
            (d.kind === "ACTUATOR" ||
              (type !== "rfid" &&
                (value === undefined ||
                  value < range[0] ||
                  value > range[1] ||
                  (type === "motion" && ![0, 1].includes(value)))))
          )
            throw new ApiError(
              400,
              "INVALID_OVERRIDE",
              "Choose a valid sensor value.",
            );
          await tx.deviceConfiguration.update({
            where: { deviceId: d.id },
            data: {
              simulation: settings.parse({
                ...s,
                mode: input.mode,
                manual: manual ? (value ?? null) : null,
              }),
            },
          });
        } else {
          const reset = input.action === "reset";
          const simulation = reset
            ? defaults(key, type, row.scenarioId, resetAt)
            : { ...s, lab: { ...s.lab, paused: input.action === "pause" } };
          await tx.deviceConfiguration.update({
            where: { deviceId: d.id },
            data: {
              simulation,
              generation: { increment: 1 },
              ...(reset
                ? {
                    enabled: true,
                    intervalSeconds: 1,
                    desired: catalog[type].states?.[0] ?? null,
                  }
                : {}),
            },
          });
        }
      }
      if (input.action === "reset") {
        for (const id of ids) await clearDevice(tx, id, "Scenario reset.");
        await tx.automationRule.updateMany({
          where: {
            authorId: ownerId,
            id: { in: (rows[0].parameters as { ruleIds: string[] }).ruleIds },
            archivedAt: null,
          },
          data: { memory: {}, lastRunAt: null },
        });
      }
    });
    if (previous) transport.tank.revoke(previous);
    transport.changed?.(ownerId);
    if (session) {
      const code = await transport.tank.pair(session, ownerId);
      res.set("Cache-Control", "no-store").json({ data: { code } });
      return;
    }
    res.status(204).end();
  });
  return router;
}
