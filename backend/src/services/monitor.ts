import { z } from "zod";
import {
  chartLimit,
  offlineMs,
  report,
  type LiveDevice,
  type Snapshot,
} from "@nexus/shared";
import { Prisma, type PrismaClient } from "../generated/prisma/client.js";
import type { Principal } from "./auth.js";
import { ApiError } from "../errors.js";

const scope = (user: Principal) => ({
  deletedAt: null,
  ...(user.role === "ADMIN" ? {} : { ownerId: user.id }),
});
const ranges = {
  "15m": 900,
  "1h": 3600,
  "24h": 86400,
  "7d": 604800,
  "30d": 2592000,
};
const filter = z.strictObject({
  range: z.enum(["15m", "1h", "24h", "7d", "30d"]).default("1h"),
  end: z.iso.datetime().optional(),
});

export function monitoring(db: PrismaClient) {
  return {
    async history(user: Principal, id: string, input: unknown) {
      const { range, end } = filter.parse(input);
      const sensor = await db.sensor.findFirst({
        where: { deviceId: z.uuid().parse(id), device: scope(user) },
      });
      if (!sensor)
        throw new ApiError(404, "SENSOR_NOT_FOUND", "Sensor not found.");
      const until = end ? new Date(end) : new Date();
      const since = new Date(until.getTime() - ranges[range] * 1000);
      const rows = await db.sensorReading.findMany({
        where: {
          sensorId: sensor.id,
          messageId: { not: null },
          observedAt: { gte: since, lte: until },
        },
        orderBy: { observedAt: "desc" },
        take: chartLimit + 1,
      });
      return {
        unit: sensor.unit,
        truncated: rows.length > chartLimit,
        points: rows
          .slice(0, chartLimit)
          .reverse()
          .map((r) => ({
            at: r.observedAt.toISOString(),
            value: r.value.toNumber(),
          })),
      };
    },
    async snapshot(user: Principal): Promise<Snapshot> {
      const where = scope(user);
      const [inventory, events, acks] = await Promise.all([
        db.device.findMany({
          where,
          orderBy: [{ name: "asc" }, { id: "asc" }],
          select: {
            id: true,
            name: true,
            key: true,
            type: true,
            kind: true,
            location: { select: { name: true, id: true } },
            configuration: {
              select: {
                intervalSeconds: true,
                desired: true,
                simulation: true,
                enabled: true,
                generation: true,
              },
            },
            state: true,
          },
        }),
        db.deviceEvent.findMany({
          where: { device: where },
          include: { device: { select: { name: true } } },
          orderBy: { observedAt: "desc" },
          take: 12,
        }),
        db.acknowledgement.findMany({
          where: { messageId: { not: null }, command: { device: where } },
          include: {
            command: {
              select: {
                deviceId: true,
                action: true,
                device: { select: { name: true } },
              },
            },
          },
          orderBy: { receivedAt: "desc" },
          take: 12,
        }),
      ]);
      // Use the per-sensor time index to fetch a single latest MQTT observation for each channel.
      const latest = await db.$queryRaw<
        {
          deviceId: string;
          unit: string;
          value: number | null;
          tag: string | null;
          at: Date | null;
        }[]
      >(Prisma.sql`
 SELECT s."deviceId",s.unit,
 CASE WHEN s.metric='motion' AND e.value IS NOT NULL THEN e.value::float8 ELSE r.value::float8 END AS value,
 CASE WHEN s.metric='rfid' THEN e.value END AS tag,COALESCE(e."observedAt",r."observedAt") AS at
 FROM "Device" d JOIN "Sensor" s ON d.id=s."deviceId"
 LEFT JOIN LATERAL (SELECT value,"observedAt" FROM "SensorReading"
 WHERE "sensorId"=s.id AND "messageId" IS NOT NULL ORDER BY "observedAt" DESC LIMIT 1) r ON true
 LEFT JOIN LATERAL (SELECT value,"observedAt" FROM "DeviceEvent"
 WHERE "deviceId"=d.id AND kind=s.metric ORDER BY "observedAt" DESC LIMIT 1) e
 ON s.metric IN ('motion','rfid') AND (r."observedAt" IS NULL OR e."observedAt">r."observedAt")
 WHERE d."deletedAt" IS NULL ${user.role === "ADMIN" ? Prisma.empty : Prisma.sql`AND d."ownerId"=${user.id}::uuid`}`);
      const readings = new Map(latest.map((r) => [r.deviceId, r]));
      const devices = inventory.map(
        ({ configuration: c, state, ...d }): LiveDevice => {
          const lab = (
            c?.simulation as { lab?: { resetAt: string; paused: boolean } }
          )?.lab;
          const reading = readings.get(d.id);
          const r =
            lab && reading?.at && reading.at < new Date(lab.resetAt)
              ? undefined
              : reading;
          const lastSeen = state?.lastSeenAt?.toISOString() ?? null;
          const checkpoint = report.safeParse(state?.attributes).data;
          const current =
            checkpoint?.generation === c?.generation &&
            checkpoint?.room === d.location.id;
          const actual = current ? checkpoint : undefined;
          const actuator = d.kind === "ACTUATOR";
          const status = lab?.paused
            ? "Paused"
            : !lastSeen
              ? "Unconnected"
              : !c?.enabled ||
                  !current ||
                  Date.now() - Date.parse(lastSeen) >= offlineMs
                ? "Offline"
                : actual?.mode === "Device Failure"
                  ? "Malfunctioning"
                  : state?.connectivity === "ONLINE"
                    ? "Online"
                    : "Offline";
          return {
            ...d,
            status,
            lastSeen,
            interval: c?.intervalSeconds ?? null,
            desired: c?.desired ?? null,
            unit: reading?.unit ?? "",
            value: actuator
              ? (actual?.value ?? null)
              : actual?.tank?.condition === "ERROR"
                ? null
                : (r?.tag ?? r?.value ?? null),
            at: actuator
              ? actual
                ? lastSeen
                : null
              : actual?.tank?.condition === "ERROR"
                ? null
                : (r?.at?.toISOString() ?? null),
          };
        },
      );
      const activity = [
        ...events.map((e) => ({
          deviceId: e.deviceId,
          name: e.device.name,
          at: e.observedAt.toISOString(),
          text:
            e.kind === "motion"
              ? e.value === "1"
                ? "Motion detected"
                : "Motion cleared"
              : "RFID · " + e.value,
        })),
        ...acks.map((a) => ({
          deviceId: a.command.deviceId,
          name: a.command.device.name,
          at: a.receivedAt.toISOString(),
          text: [a.command.action, a.outcome, a.detail]
            .filter(Boolean)
            .join(" · "),
        })),
        ...devices.flatMap((d) =>
          d.kind === "SENSOR" && d.type !== "rfid" && d.at
            ? [
                {
                  deviceId: d.id,
                  name: d.name,
                  at: d.at,
                  text: "Reading · " + d.value + " " + d.unit,
                },
              ]
            : [],
        ),
      ]
        .sort((a, b) => b.at.localeCompare(a.at))
        .slice(0, 12);
      return { devices, activity };
    },
  };
}
