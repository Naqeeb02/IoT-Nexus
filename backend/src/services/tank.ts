import { randomBytes, createHash } from "node:crypto";
import type { MqttClient } from "mqtt";
import {
  decode,
  envelope,
  fresh,
  parseTank,
  report,
  sample,
  settings,
  tankTopics,
  topic,
} from "@nexus/shared";
import type { PrismaClient } from "../generated/prisma/client.js";
import { measurement, deviceHealth } from "./incidents.js";
import { record } from "./labEvents.js";
import { ApiError } from "../errors.js";

export function tankReceiver(
  db: PrismaClient,
  client: MqttClient,
  changed?: (owner: string) => void,
) {
  let health = 0;
  const grants = new Map<
    string,
    { owner: string; digest: string; expires: number }
  >();
  const available = () => client.connected && Date.now() - health < 7000;
  async function publish(
    session: string,
    g: { digest: string; expires: number },
  ) {
    await client.publishAsync(
      tankTopics.grant,
      JSON.stringify({ session, digest: g.digest, expires: g.expires }),
      { qos: 1 },
    );
  }
  async function pair(session: string, owner: string) {
    if (!available())
      throw new ApiError(
        503,
        "BRIDGE_OFFLINE",
        "Start the Tinkercad bridge first.",
      );
    const code = randomBytes(24).toString("hex");
    for (const [id, old] of grants)
      if (old.owner === owner || old.expires <= Date.now()) grants.delete(id);
    const g = {
      owner,
      digest: createHash("sha256").update(code).digest("hex"),
      expires: Date.now() + 8 * 3600000,
    };
    await publish(session, g);
    grants.set(session, g);
    return code;
  }
  async function receive(path: string, body: string) {
    if (path === tankTopics.health) {
      const beat = decode(envelope, body);
      if (!beat || !fresh(beat.timestamp, 5000)) return;
      const reconnect = !available();
      health = Date.now();
      for (const [id, g] of grants) {
        if (g.expires < Date.now()) grants.delete(id);
        else if (reconnect || Math.floor(health / 2000) % 5 === 0)
          await publish(id, g);
      }
      return;
    }
    const packet = decode(sample, body);
    if (!packet || !fresh(packet.timestamp, 5000)) return;
    const g = grants.get(packet.session),
      reading = parseTank(packet.line);
    if (!g || g.expires < Date.now() || !reading) return;
    const at = new Date(packet.timestamp),
      owner = g.owner;
    const result = await db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "User" WHERE id=${owner}::uuid FOR UPDATE`;
      const members = await tx.scenarioDevice.findMany({
        where: {
          scenario: { name: "lab:" + owner + ":water" },
          device: { ownerId: owner, deletedAt: null },
        },
        orderBy: { deviceId: "asc" },
      });
      if (members.length !== 2) return;
      for (const m of members)
        await tx.$queryRaw`SELECT id FROM "Device" WHERE id=${m.deviceId}::uuid FOR NO KEY UPDATE`;
      const devices = await tx.device.findMany({
        where: {
          id: { in: members.map((m) => m.deviceId) },
          ownerId: owner,
          deletedAt: null,
          configuration: { enabled: true },
        },
        include: { configuration: true, sensors: true, state: true },
      });
      const water = devices.find((d) => d.type === "water"),
        pump = devices.find((d) => d.type === "pump");
      const sensor = water?.sensors.find(
        (s) => s.metric === "water" && s.unit === "%",
      );
      if (
        !water ||
        !pump ||
        !sensor ||
        !(await tx.user.findFirst({ where: { id: owner, active: true } }))
      )
        return;
      for (const d of devices) {
        const lab = settings.parse(d.configuration!.simulation).lab;
        if (
          lab?.external !== packet.session ||
          lab.paused ||
          lab.key !== "water" ||
          at < new Date(lab.resetAt) ||
          (d.state?.lastSeenAt && d.state.lastSeenAt >= at)
        )
          return;
      }
      if (reading.level !== null) {
        const inserted = await tx.sensorReading.createMany({
          data: [
            {
              source: "Tinkercad",
              distanceCm: reading.distance!,
              pumpOn: reading.pump === "ON",
              observedAt: at,
              messageId: packet.id,
              sensorId: sensor.id,
              value: reading.level,
            },
          ],
          skipDuplicates: true,
        });
        if (!inserted.count) return;
      }
      for (const d of devices) {
        const c = d.configuration!,
          s = settings.parse(c.simulation);
        const failed = d.id === water.id && reading.level === null;
        const attributes = report.parse({
          room: d.locationId,
          scenario: s.scenario,
          generation: c.generation,
          seed: s.seed,
          networkRandom: 0,
          random: 0,
          tick: 0,
          mode: failed ? "Device Failure" : "Automatic",
          value: d.id === water.id ? reading.level : reading.pump,
          tank: reading,
        });
        const state = {
          lastSeenAt: at,
          connectivity: failed ? ("OFFLINE" as const) : ("ONLINE" as const),
          attributes,
        };
        await tx.deviceState.upsert({
          where: { deviceId: d.id },
          create: { deviceId: d.id, ...state },
          update: state,
        });
      }
      if (reading.level !== null)
        await measurement(
          tx,
          water.id,
          water.configuration!.generation,
          at,
          reading.level,
          reading.condition,
        );
      if (report.safeParse(pump.state?.attributes).data?.value !== reading.pump)
        await tx.activityLog.create({
          data: {
            actorId: owner,
            deviceId: pump.id,
            action: "tinkercad.pump",
            metadata: { state: reading.pump },
          },
        });
      return [water.id, pump.id];
    });
    if (!result) return;
    record(
      tankTopics.sample,
      packet.id,
      packet.timestamp,
      "Tinkercad · " + packet.line,
      topic({ userId: owner, deviceId: result[0] }, "telemetry"),
    );
    for (const id of result) await deviceHealth(db, id);
    changed?.(owner);
  }
  return {
    pair,
    receive,
    available,
    paired: (id: string) => (grants.get(id)?.expires ?? 0) > Date.now(),
    revoke: (id: string) => grants.delete(id),
  };
}
