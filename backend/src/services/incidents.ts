import {
  fresh,
  offlineMs,
  report,
  settings,
  ruleInput,
  type AlertType,
} from "@nexus/shared";
import {
  Prisma,
  type PrismaClient,
  type Severity,
} from "../generated/prisma/client.js";

type Tx = Prisma.TransactionClient;
type Evidence = {
  type: AlertType;
  message: string;
  severity: Severity;
  observedAt: Date;
  threshold?: string;
  actual?: string;
  executionId?: string;
};
type Source = { id: string; name: string; location: { name: string } };
const key = (deviceId: string, type: AlertType, suffix = "") =>
  deviceId + ":" + type + suffix;
const connectivity: AlertType[] = ["NETWORK", "DISCONNECTED", "MALFUNCTION"];

async function source(tx: Tx, id: string) {
  // Serialize evidence and user actions for a device, without blocking FK checks.
  await tx.$queryRaw`SELECT id FROM "Device" WHERE id=${id}::uuid FOR NO KEY UPDATE`;
  return tx.device.findUnique({
    where: { id },
    include: { configuration: true, state: true, location: true },
  });
}

async function raise(tx: Tx, d: Source, e: Evidence, suffix = "") {
  const trackingKey = key(d.id, e.type, suffix);
  const existing = await tx.alert.findUnique({
    where: { trackingKey },
    select: { id: true },
  });
  if (existing) return;
  await tx.alert.create({
    data: {
      ...e,
      trackingKey,
      deviceId: d.id,
      deviceName: d.name,
      locationName: d.location.name,
      message: e.message.slice(0, 500),
      actual: e.actual?.slice(0, 128),
      threshold: e.threshold?.slice(0, 128),
    },
  });
}

// A manual closure can keep the tracking key until normal evidence re-arms the condition.
async function clear(
  tx: Tx,
  deviceId: string,
  types: AlertType[],
  reason: string,
  suffix = "",
) {
  const where = {
    deviceId,
    trackingKey: { in: types.map((t) => key(deviceId, t, suffix)) },
  };
  if (!(await tx.alert.findFirst({ where, select: { id: true } }))) return 0;
  const result = await tx.alert.updateMany({
    where: { ...where, resolvedAt: null },
    data: {
      resolvedAt: new Date(),
      resolutionReason: reason,
      trackingKey: null,
    },
  });
  const released = await tx.alert.updateMany({
    where,
    data: { trackingKey: null },
  });
  return result.count + released.count;
}

export async function clearDevice(tx: Tx, deviceId: string, reason: string) {
  await tx.command.updateMany({
    where: { deviceId, alertChecked: false, action: "SET_STATE" },
    data: { alertChecked: true },
  });
  await tx.alert.updateMany({
    where: { deviceId, resolvedAt: null, trackingKey: { not: null } },
    data: {
      resolvedAt: new Date(),
      resolutionReason: reason,
      trackingKey: null,
    },
  });
  await tx.alert.updateMany({
    where: { deviceId, trackingKey: { not: null } },
    data: { trackingKey: null },
  });
}

// Simulation limits are physical bounds. Alert limits sit inside those bounds.
const limits: Record<string, [number, "<" | ">", string]> = {
  temperature: [35, ">", "°C"],
  humidity: [80, ">", "%"],
  light: [10, "<", "lx"],
  distance: [20, "<", "cm"],
};

export async function measurement(
  tx: Tx,
  deviceId: string,
  generation: number,
  at: Date,
  value: number | string,
  condition?: string,
) {
  const d = await source(tx, deviceId);
  const c = d?.configuration;
  if (
    !d?.ownerId ||
    d.deletedAt ||
    !c?.enabled ||
    c.generation !== generation ||
    !d.type
  )
    return;
  const s = settings.parse(c.simulation);
  const ttl = Math.min(30000, Math.max(10000, c.intervalSeconds * 2000 + 5000));
  if (
    s.lab?.paused ||
    (!s.lab?.external &&
      (s.mode === "Device Failure" ||
        s.disconnected ||
        s.lossPercent === 100)) ||
    !fresh(at.toISOString(), ttl) ||
    (s.lab && at < new Date(s.lab.resetAt))
  )
    return;
  if (d.type === "rfid" && typeof value === "string") {
    const last = await tx.deviceEvent.findFirst({
      where: { deviceId, kind: "rfid" },
      orderBy: { observedAt: "desc" },
    });
    if (last?.observedAt.getTime() !== at.getTime()) return;
    // The enabled RFID inequality condition supplies the allowed tag list.
    const rules = await tx.automationRule.findMany({
      where: {
        authorId: d.ownerId,
        enabled: true,
        archivedAt: null,
        definition: { not: Prisma.DbNull },
      },
      select: { definition: true },
      orderBy: { createdAt: "asc" },
    });
    const lists = rules.flatMap(
      (r) =>
        ruleInput
          .safeParse(r.definition)
          .data?.conditions.filter(
            (x) =>
              x.deviceId === deviceId &&
              x.operator === "!=" &&
              typeof x.value === "string",
          )
          .map((x) => String(x.value).split(",")) ?? [],
    );
    if (!lists.length && s.lab?.key === "home") lists.push(["RESIDENT-01"]);
    if (lists.length && !lists.some((tags) => tags.includes(value)))
      await raise(tx, d, {
        type: "RFID",
        severity: "CRITICAL",
        message: "Scanned card is outside the authorized tag list.",
        actual: value,
        threshold: "Authorized tag required",
        observedAt: at,
      });
    return;
  }
  if (typeof value !== "number" || !(d.type in limits || d.type === "water"))
    return;
  const last = await tx.sensorReading.findFirst({
    where: { sensor: { deviceId, metric: d.type }, messageId: { not: null } },
    orderBy: { observedAt: "desc" },
  });
  if (last?.observedAt.getTime() !== at.getTime()) return;
  if (d.type === "water") {
    const external = !!s.lab?.external;
    const low = external ? condition === "LOW" : value < 20,
      high = external ? condition === "FULL" : value >= 95;
    if (!low)
      await clear(
        tx,
        deviceId,
        ["WATER_LOW"],
        "Water recovered above the low range.",
      );
    if (!high)
      await clear(
        tx,
        deviceId,
        ["WATER_OVERFLOW"],
        "Water fell below the high range.",
      );
    if (external && !high)
      await clear(tx, deviceId, ["THRESHOLD"], "Tank below full level.");
    if (low || high)
      await raise(tx, d, {
        type: low ? "WATER_LOW" : external ? "THRESHOLD" : "WATER_OVERFLOW",
        severity: low ? "WARNING" : external ? "INFO" : "CRITICAL",
        actual: value + "%",
        threshold: external
          ? low
            ? "< 30%"
            : ">= 90%"
          : low
            ? "< 20%"
            : "≥ 95%",
        observedAt: at,
        message: external
          ? low
            ? "Tinkercad low water"
            : "Tinkercad tank full"
          : low
            ? "Low water level (<20%)"
            : "Overflow risk (≥95%)",
      });
    return;
  }
  const [limit, op, unit] = limits[d.type];
  if (op === ">" ? value > limit : value < limit) {
    const threshold = op + " " + limit + " " + unit;
    await raise(tx, d, {
      type: "THRESHOLD",
      severity: "WARNING",
      observedAt: at,
      message: d.name + " crossed its alert threshold (" + threshold + ").",
      actual: value + " " + unit,
      threshold,
    });
  } else
    await clear(
      tx,
      deviceId,
      ["THRESHOLD"],
      "Reading returned to the normal range.",
    );
}

export async function deviceHealth(db: PrismaClient, deviceId: string) {
  return db.$transaction(async (tx) => {
    const d = await source(tx, deviceId);
    if (
      !d?.ownerId ||
      d.deletedAt ||
      !d.configuration?.enabled ||
      !d.state?.lastSeenAt
    )
      return;
    const s = settings.parse(d.configuration.simulation);
    const checkpoint = report.safeParse(d.state.attributes).data;
    if (
      s.lab?.paused ||
      checkpoint?.room !== d.locationId ||
      checkpoint.generation !== d.configuration.generation
    )
      return;
    const at = d.state.lastSeenAt;
    const expired = Date.now() - at.getTime() >= offlineMs;
    if (!expired && checkpoint.mode === "Device Failure") {
      await raise(tx, d, {
        type: "MALFUNCTION",
        severity: "CRITICAL",
        observedAt: at,
        actual: "Device Failure",
        message:
          d.kind === "SENSOR"
            ? "Sensor reported a malfunction."
            : "Actuator reported a malfunction.",
      });
    } else if (!expired && d.state.connectivity === "ONLINE") {
      const cleared = await clear(
        tx,
        deviceId,
        connectivity,
        "Healthy heartbeat received.",
      );
      if (cleared)
        await tx.alert.create({
          data: {
            deviceId,
            deviceName: d.name,
            locationName: d.location.name,
            type: "RECOVERED",
            severity: "INFO",
            actual: "Online",
            message: "Device recovered and is reporting normally.",
            observedAt: at,
            createdAt: new Date(),
            resolvedAt: new Date(),
            resolutionReason: "Recovery confirmed by heartbeat.",
          },
        });
    } else {
      const network =
        s.disconnected || s.mode === "Network Failure" || s.lossPercent === 100;
      await raise(tx, d, {
        type: network ? "NETWORK" : "DISCONNECTED",
        severity: network ? "CRITICAL" : "WARNING",
        actual: expired ? "Heartbeat timeout" : "Offline",
        threshold: expired ? offlineMs / 1000 + " s" : undefined,
        observedAt: expired ? new Date(at.getTime() + offlineMs) : at,
        message: network
          ? "Network failure interrupted device communication."
          : "Device stopped reporting.",
      });
    }
  });
}

// Consume persisted outcomes once, including command timeouts and failures finalized after a restart.
export async function collectOutcomes(db: PrismaClient) {
  const now = new Date();
  const commands = await db.command.findMany({
    where: {
      alertChecked: false,
      action: "SET_STATE",
      OR: [{ acknowledgement: { isNot: null } }, { expiresAt: { lte: now } }],
    },
    select: { id: true, deviceId: true },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    take: 50,
  });
  for (const item of commands)
    await db.$transaction(async (tx) => {
      const d = await source(tx, item.deviceId);
      await tx.$queryRaw`SELECT id FROM "Command" WHERE id=${item.id}::uuid FOR UPDATE`;
      const c = await tx.command.findUnique({
        where: { id: item.id },
        include: { acknowledgement: true },
      });
      if (!c || c.alertChecked) return;
      await tx.command.update({
        where: { id: c.id },
        data: { alertChecked: true },
      });
      if (!d?.ownerId || d.deletedAt || !d.configuration?.enabled) return;
      const lab = settings.parse(d.configuration.simulation).lab;
      if (lab?.paused || (lab && c.createdAt < new Date(lab.resetAt))) return;
      const ack = c.acknowledgement;
      if (ack?.outcome === "SUCCESS") {
        await clear(tx, d.id, ["COMMAND"], "A later command succeeded.");
      } else {
        const state = (c.parameters as { state?: string }).state;
        await raise(tx, d, {
          type: "COMMAND",
          severity: "WARNING",
          actual: ack?.detail ?? "No acknowledgement",
          threshold: state,
          observedAt: ack?.receivedAt ?? c.expiresAt ?? now,
          message: ack
            ? "Actuator rejected a command."
            : "Actuator command timed out.",
          executionId: c.executionId ?? undefined,
        });
      }
    });
  const executions = await db.ruleExecution.findMany({
    where: { alertChecked: false, outcome: { not: null } },
    include: { rule: { include: { sensor: true } } },
    orderBy: [{ executedAt: "asc" }, { id: "asc" }],
    take: 50,
  });
  for (const e of executions)
    await db.$transaction(async (tx) => {
      const evidence = e.evidence as {
        definition?: unknown;
        observed?: ({ value: string | number } | null)[];
      } | null;
      const input = ruleInput.safeParse(evidence?.definition).data;
      const first = input?.conditions[0];
      const d = await source(tx, first?.deviceId ?? e.rule.sensor.deviceId);
      const claim = await tx.ruleExecution.updateMany({
        where: { id: e.id, alertChecked: false },
        data: { alertChecked: true },
      });
      if (
        !claim.count ||
        !d ||
        d.deletedAt ||
        d.ownerId !== e.rule.authorId ||
        !d.configuration?.enabled
      )
        return;
      const lab = settings.parse(d.configuration.simulation).lab;
      if (lab?.paused || (lab && e.executedAt < new Date(lab.resetAt))) return;
      const suffix = ":" + e.ruleId;
      if (e.outcome === "SUCCESS")
        await clear(
          tx,
          d.id,
          ["AUTOMATION"],
          "A later rule execution succeeded.",
          suffix,
        );
      else
        await raise(
          tx,
          d,
          {
            type: "AUTOMATION",
            severity: "WARNING",
            executionId: e.id,
            observedAt: e.executedAt,
            actual:
              evidence?.observed?.[0]?.value?.toString() ??
              e.observedValue?.toString(),
            threshold: first
              ? first.operator + " " + first.value
              : e.rule.threshold?.toString(),
            message:
              (input?.name ?? e.rule.name) +
              " · " +
              (e.detail ?? "Automation failed."),
          },
          suffix,
        );
    });
}
