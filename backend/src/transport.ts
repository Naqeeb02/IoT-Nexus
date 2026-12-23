import { tankReceiver } from "./services/tank.js";
import { tankTopics } from "@nexus/shared";
import mqtt from "mqtt";
import {
  acknowledgement,
  decode,
  envelope,
  fresh,
  heartbeat,
  mqttOptions,
  offlineMs,
  parseTopic,
  stamp,
  syncTopics,
  telemetry,
  topic,
  topics,
  command,
  catalog,
  deviceEvent,
  settings,
  report,
  control,
} from "@nexus/shared";
import { Prisma, type PrismaClient } from "./generated/prisma/client.js";
import { log } from "./logger.js";
import { ApiError } from "./errors.js";
import type { Principal } from "./services/auth.js";
import { automation } from "./services/automation.js";
import { record, waterLevel } from "./services/labEvents.js";
import {
  measurement,
  deviceHealth,
  collectOutcomes,
  clearDevice,
} from "./services/incidents.js";

const authorized = {
  deletedAt: null,
  ownerId: { not: null },
  type: { not: null },
  configuration: { enabled: true },
} as const;
export function startTransport(
  db: PrismaClient,
  url: string,
  password?: string,
  changed?: (owner?: string | null) => void,
) {
  const client = mqtt.connect(url, mqttOptions("api", password));
  // A running development watcher may still have the pre-migration client.
  const tank = tankReceiver(db, client, changed);
  const incidents = "trackingKey" in Prisma.AlertScalarFieldEnum;
  const seen = new Map<string, number>();
  function failed(err: unknown) {
    if (
      err instanceof Prisma.PrismaClientKnownRequestError &&
      err.code === "P2002"
    )
      return;
    log("error", "mqtt.processing", {
      type: err instanceof Error ? err.name : "unknown",
    });
  }
  client.on("error", failed);
  client.on("connect", () => {
    client.subscribe(
      [
        tankTopics.health,
        tankTopics.sample,
        topics.response,
        syncTopics.request,
        "nexus/+/+/telemetry",
        "nexus/+/+/status",
        "nexus/+/+/ack",
      ],
      { qos: 1 },
      (err) => {
        if (err) failed(err);
      },
    );
  });
  async function sync(requestId: string) {
    const devices = await db.device.findMany({
      where: authorized,
      include: { configuration: true, sensors: true, state: true },
    });
    const payload = {
      ...stamp(),
      requestId,
      devices: devices
        .filter(
          (d) => !settings.parse(d.configuration!.simulation).lab?.external,
        )
        .map((d) => ({
          userId: d.ownerId,
          room: d.locationId,
          generation: d.configuration!.generation,
          settings: settings.parse(d.configuration!.simulation),
          previous: report.safeParse(d.state?.attributes).data ?? null,
          deviceId: d.id,
          type: d.type,
          intervalSeconds: d.configuration!.intervalSeconds,
          desired: d.configuration!.desired,
          channels: d.sensors.map((s) => ({
            metric: s.metric,
            unit: s.unit,
            minimum: s.minimum?.toNumber() ?? null,
            maximum: s.maximum?.toNumber() ?? null,
          })),
        })),
    };
    if (client.connected)
      await client.publishAsync(syncTopics.snapshot, JSON.stringify(payload), {
        qos: 1,
      });
  }
  async function receive(path: string, body: string) {
    if (path === tankTopics.sample || path === tankTopics.health)
      return tank.receive(path, body);
    if (path === syncTopics.request) {
      const req = decode(envelope, body);
      if (req && fresh(req.timestamp)) await sync(req.id);
      return;
    }
    const target = parseTopic(path);
    if (!target) return;
    const { userId, deviceId, channel } = target;
    const schema = {
      status: heartbeat,
      telemetry: telemetry.or(deviceEvent),
      ack: acknowledgement,
      command,
    }[channel];
    const packet = schema.safeParse(JSON.parse(body)).data;
    if (
      !packet ||
      !fresh(packet.timestamp, channel === "status" ? offlineMs : 30000) ||
      seen.has(packet.id)
    )
      return;
    const device = await db.device.findFirst({
      where: { ...authorized, id: deviceId, ownerId: userId },
      include: { sensors: true, configuration: true },
    });
    if (!device) return;
    const config = settings.parse(device.configuration?.simulation);
    const lab = config.lab;
    if (lab?.external) return;
    if (
      channel === "telemetry" &&
      (lab?.paused ||
        !("generation" in packet) ||
        packet.generation !== device.configuration?.generation)
    )
      return;
    if (seen.has(packet.id)) return;
    seen.set(packet.id, Date.now());
    const time = new Date(packet.timestamp);
    if ("online" in packet) {
      if (
        !packet.report ||
        packet.report.generation !== device.configuration?.generation ||
        packet.report.room !== device.locationId ||
        packet.report.scenario !== config.scenario ||
        packet.report.seed !== config.seed ||
        packet.report.mode !== config.mode ||
        (packet.online && packet.report.mode === "Device Failure")
      )
        return;
      const attributes = packet.report;
      const states = catalog[device.type!]?.states;
      if (states && !states.includes(String(attributes.value))) return;
      if (!states) {
        const channel = device.sensors.find((s) => s.metric === device.type);
        const value = attributes.value;
        if (!channel) return;
        if (device.type === "rfid") {
          if (
            value !== null &&
            (typeof value !== "string" || !/^[A-Za-z0-9_-]{1,64}$/.test(value))
          )
            return;
        } else if (
          typeof value !== "number" ||
          channel.minimum?.gt(value) ||
          channel.maximum?.lt(value) ||
          (device.type === "motion" && ![0, 1].includes(value))
        )
          return;
      }
      const connectivity = packet.online ? "ONLINE" : "OFFLINE";
      const saveStatus = async (tx: Prisma.TransactionClient) => {
        if (lab) {
          await tx.$queryRaw`SELECT id FROM "Device" WHERE id=${deviceId}::uuid FOR NO KEY UPDATE`;
          if (
            !(await tx.deviceConfiguration.findFirst({
              where: { deviceId, generation: device.configuration!.generation },
            }))
          )
            return false;
        }
        await tx.deviceState.upsert({
          where: { deviceId },
          update: {},
          create: { deviceId, connectivity, lastSeenAt: time, attributes },
        });
        await tx.deviceState.updateMany({
          where: {
            deviceId,
            OR: [{ lastSeenAt: null }, { lastSeenAt: { lt: time } }],
          },
          data: { connectivity, lastSeenAt: time, attributes },
        });
        return true;
      };
      if (!(lab ? await db.$transaction(saveStatus) : await saveStatus(db)))
        return;
      if (incidents && !lab?.paused) await deviceHealth(db, deviceId);
      if (lab)
        record(
          path,
          packet.id,
          packet.timestamp,
          lab.paused ? "Paused" : connectivity + " · " + packet.report?.mode,
        );
    } else if ("event" in packet) {
      if (
        packet.event !== device.type ||
        !device.sensors.some((s) => s.metric === packet.event) ||
        (packet.event === "motion" && !["0", "1"].includes(packet.value))
      )
        return;
      const inserted = await db.$transaction(async (tx) => {
        const result = await tx.deviceEvent.createMany({
          data: [
            {
              messageId: packet.id,
              deviceId,
              kind: packet.event,
              value: packet.value,
              observedAt: time,
            },
          ],
          skipDuplicates: true,
        });
        if (incidents && result.count && packet.event === "rfid")
          await measurement(
            tx,
            deviceId,
            device.configuration!.generation,
            time,
            packet.value,
          );
        return result;
      });
      if (inserted.count) {
        if (lab)
          record(
            path,
            packet.id,
            packet.timestamp,
            packet.event + " · " + packet.value,
          );
        void engine.wake();
      }
    } else if ("metric" in packet) {
      const sensor = device.sensors.find(
        (s) => s.metric === packet.metric && s.unit === packet.unit,
      );
      const spec = catalog[packet.metric];
      if (
        packet.metric !== device.type ||
        !spec ||
        spec.states ||
        packet.metric === "rfid" ||
        (packet.metric === "motion" && ![0, 1].includes(packet.value))
      )
        return;
      if (
        spec.limits &&
        (packet.value < spec.limits[0] || packet.value > spec.limits[1])
      )
        return;
      if (
        !sensor ||
        sensor.minimum?.gt(packet.value) ||
        sensor.maximum?.lt(packet.value)
      )
        return;
      const inserted = await db.$transaction(async (tx) => {
        if (lab) {
          await tx.$queryRaw`SELECT id FROM "Device" WHERE id=${deviceId}::uuid FOR NO KEY UPDATE`;
          if (
            !(await tx.deviceConfiguration.findFirst({
              where: { deviceId, generation: device.configuration!.generation },
            }))
          )
            return { count: 0 };
        }
        const result = await tx.sensorReading.createMany({
          data: [
            {
              messageId: packet.id,
              sensorId: sensor.id,
              value: packet.value,
              observedAt: time,
            },
          ],
          skipDuplicates: true,
        });
        if (incidents && result.count && packet.metric !== "motion")
          await measurement(
            tx,
            deviceId,
            device.configuration!.generation,
            time,
            packet.value,
          );
        return result;
      });
      if (inserted.count) {
        if (lab)
          record(
            path,
            packet.id,
            packet.timestamp,
            packet.metric + " · " + packet.value + " " + packet.unit,
          );
        if (!incidents && lab?.key === "water" && device.type === "water")
          await waterLevel(db, deviceId, packet.value, time);
        void engine.wake();
      }
    } else if ("commandId" in packet) {
      const issued = await db.command.findFirst({
        where: {
          id: packet.commandId,
          deviceId,
          action: { in: ["PING", "SET_STATE", "SCAN"] },
          sentAt: { not: null },
          expiresAt: { gt: new Date() },
        },
      });
      if (issued && time >= issued.createdAt) {
        const params = issued.parameters as { state?: string; tag?: string };
        const expected =
          issued.action === "PING"
            ? "PONG"
            : issued.action === "SCAN"
              ? params.tag
              : params.state;
        if (
          packet.outcome === "SUCCESS" &&
          (!expected || packet.detail !== expected)
        )
          return;
        const ack = await db.$transaction(async (tx) => {
          await tx.$queryRaw`SELECT id FROM "Command" WHERE id=${issued.id}::uuid FOR UPDATE`;
          if (!issued.expiresAt || issued.expiresAt <= new Date())
            return { count: 0 };
          return tx.acknowledgement.createMany({
            data: [
              {
                messageId: packet.id,
                commandId: issued.id,
                outcome: packet.outcome,
                detail: packet.detail,
              },
            ],
            skipDuplicates: true,
          });
        });
        if (lab && ack.count)
          record(
            path,
            packet.id,
            packet.timestamp,
            packet.outcome + " · " + (packet.detail ?? issued.action),
          );
      }
    }
    changed?.(userId);
  }
  client.on("message", (path, data, packet) => {
    if (!packet.retain && path !== topics.response && data.length <= 8192)
      void receive(path, data.toString()).catch(failed);
  });
  let collecting = false;
  let ticks = 0;
  let observing = false;
  const timer = setInterval(() => {
    // Renew offline observation only while the monitor is running. Split long gaps.
    if (
      ++ticks % 5 === 0 &&
      !observing &&
      "active" in Prisma.UserScalarFieldEnum
    ) {
      observing = true;
      void db.$queryRaw`SELECT nexus_observe(p."deviceId")
       FROM "DevicePeriod" p JOIN "DeviceState" s ON s."deviceId"=p."deviceId"
       WHERE p."endedAt" IS NULL AND s.connectivity='OFFLINE'
       AND (p.status='Offline' OR (p.status='Malfunctioning'
         AND s."lastSeenAt" <= now()-interval '10 seconds'))
       ORDER BY p."deviceId"`
        .catch(failed)
        .finally(() => {
          observing = false;
        });
    }
    if (incidents && !collecting) {
      collecting = true;
      void collectOutcomes(db)
        .catch(failed)
        .finally(() => {
          collecting = false;
        });
    }
    for (const [id, at] of seen) if (Date.now() - at > 35000) seen.delete(id);
    void db.deviceState
      .updateManyAndReturn({
        select: { deviceId: true, device: { select: { ownerId: true } } },
        where: {
          connectivity: "ONLINE",
          OR: [
            { lastSeenAt: { lt: new Date(Date.now() - offlineMs) } },
            { lastSeenAt: null },
            { device: { configuration: { enabled: false } } },
            { device: { deletedAt: { not: null } } },
          ],
        },
        data: { connectivity: "OFFLINE" },
      })
      .then(async (rows) => {
        for (const owner of new Set(rows.map((r) => r.device.ownerId)))
          changed?.(owner);
        if (incidents)
          for (const row of rows) await deviceHealth(db, row.deviceId);
      })
      .catch(failed);
  }, 1000);
  async function owned(id: string, user: Pick<Principal, "id" | "role">) {
    const device = await db.device.findFirst({
      where: {
        id,
        deletedAt: null,
        ...(user.role === "ADMIN" ? {} : { ownerId: user.id }),
      },
      include: { configuration: true, state: true },
    });
    if (!device)
      throw new ApiError(404, "DEVICE_NOT_FOUND", "Device not found.");
    return device;
  }
  const transport = {
    tank,
    client,
    changed,
    stop() {
      clearInterval(timer);
      void engine.stop();
      client.end(true);
    },
    async configure(deviceId: string, user: Principal, body: unknown) {
      const input = control.parse(body);
      const d = await owned(deviceId, user);
      if (!d.type || !d.configuration || !d.ownerId)
        throw new ApiError(
          409,
          "UNCONFIGURED",
          "An owned virtual device is required.",
        );
      const config = input.action === "configure" ? input.settings : undefined;
      if (config?.lab || settings.parse(d.configuration.simulation).lab)
        throw new ApiError(
          409,
          "LAB_DEVICE",
          "Use the scenario controls for lab devices.",
        );
      if (config?.mode === "Manual" && !catalog[d.type].states) {
        const sensor = await db.sensor.findFirstOrThrow({
          where: { deviceId, metric: d.type },
        });
        const v = config.manual;
        const limits = catalog[d.type].limits ?? [0, 1];
        if (
          d.type === "rfid"
            ? typeof v !== "string"
            : typeof v !== "number" ||
              v < (sensor.minimum?.toNumber() ?? limits[0]) ||
              v > (sensor.maximum?.toNumber() ?? limits[1]) ||
              (d.type === "motion" && v !== 0 && v !== 1)
        )
          throw new ApiError(
            400,
            "INVALID_OVERRIDE",
            "Provide a valid manual value inside the device range.",
          );
      }
      const change = config
        ? { simulation: config }
        : { enabled: input.action !== "stop", generation: { increment: 1 } };
      const saved = await db.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT set_config('nexus.actor',${user.id},true)`;
        await tx.$queryRaw`SELECT set_config('nexus.lifecycle',${input.action},true)`;
        await tx.$queryRaw`SELECT id FROM "Device" WHERE id=${deviceId}::uuid FOR NO KEY UPDATE`;
        if (incidents && input.action === "stop")
          await clearDevice(tx, deviceId, "Simulation stopped.");
        return tx.deviceConfiguration.update({
          where: { deviceId, device: { ownerId: d.ownerId, deletedAt: null } },
          data: change,
        });
      });
      changed?.(d.ownerId);
      return saved;
    },
    async ping(
      deviceId: string,
      user: Pick<Principal, "id" | "role">,
      state?: string,
      executionId?: string,
      tag?: string,
    ) {
      const d = await owned(deviceId, user);
      const lab = settings.parse(d.configuration?.simulation ?? {}).lab;
      if (lab?.external || lab?.paused || (tag && d.type !== "rfid"))
        throw new ApiError(409, "UNAVAILABLE", "Device unavailable or paused.");
      if (
        state !== undefined &&
        (!d.type || !catalog[d.type].states?.includes(state))
      )
        throw new ApiError(
          400,
          "INVALID_STATE",
          "Choose a valid actuator state.",
        );
      if (
        !client.connected ||
        !d.ownerId ||
        !d.configuration?.enabled ||
        report.safeParse(d.state?.attributes).data?.generation !==
          d.configuration.generation ||
        d.state?.connectivity !== "ONLINE" ||
        !d.state.lastSeenAt ||
        !fresh(d.state.lastSeenAt.toISOString(), offlineMs)
      )
        throw new ApiError(
          409,
          "NOT_CONNECTED",
          "An enabled, connected device is required.",
        );
      const sentAt = new Date();
      const expiresAt = new Date(sentAt.getTime() + 15000);
      const row = await db.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT set_config('nexus.actor',${user.id},true)`;
        await tx.$queryRaw`SELECT id FROM "Device" WHERE id=${deviceId}::uuid FOR NO KEY UPDATE`;
        const current = await tx.deviceConfiguration.findFirst({
          where: {
            deviceId,
            enabled: true,
            device: { ownerId: d.ownerId, deletedAt: null },
          },
        });
        if (
          !current ||
          current.generation !== d.configuration!.generation ||
          settings.parse(current.simulation).lab?.paused
        )
          throw new ApiError(
            409,
            "DEVICE_CHANGED",
            "Device changed or paused. Refresh and try again.",
          );
        if (state)
          await tx.deviceConfiguration.update({
            where: { deviceId },
            data: { desired: state },
          });
        return tx.command.create({
          data: {
            deviceId,
            issuedById: executionId ? null : user.id,
            executionId,
            action: tag ? "SCAN" : state ? "SET_STATE" : "PING",
            parameters: tag ? { tag } : state ? { state } : {},
            createdAt: sentAt,
            sentAt,
            expiresAt,
          },
        });
      });
      changed?.(d.ownerId);
      const message = command.parse({
        generation: d.configuration.generation,
        tag,
        state,
        id: row.id,
        action: row.action,
        timestamp: sentAt.toISOString(),
        expiresAt: expiresAt.toISOString(),
      });
      await client.publishAsync(
        topic({ deviceId, userId: d.ownerId }, "command"),
        JSON.stringify(message),
        { qos: 1 },
      );
      if (lab)
        record(
          topic({ deviceId, userId: d.ownerId }, "command"),
          message.id,
          message.timestamp,
          message.action + " · " + (state ?? tag ?? ""),
        );
      return row;
    },
    async result(deviceId: string, id: string, user: Principal) {
      await owned(deviceId, user);
      const row = await db.command.findFirst({
        where: { deviceId, id },
        include: { acknowledgement: true },
      });
      if (!row)
        throw new ApiError(404, "COMMAND_NOT_FOUND", "Command not found.");
      return row;
    },
  };
  const engine = automation(db, (deviceId, ownerId, state, id) =>
    transport.ping(deviceId, { id: ownerId, role: "USER" }, state, id),
  );
  return transport;
}
