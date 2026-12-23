import { z } from "zod";
import { catalog } from "./devices.js";
export const syncTopics = {
  request: "nexus/v1/config/request",
  snapshot: "nexus/v1/config/snapshot",
};
const channels = z.enum(["telemetry", "status", "command", "ack"]);
const identity = { userId: z.uuid(), deviceId: z.uuid() };
export const address = z.strictObject({ ...identity, channel: channels });
export function topic(
  device: { userId: string; deviceId: string },
  channel: z.infer<typeof channels>,
) {
  return ["nexus", device.userId, device.deviceId, channel].join("/");
}
export function parseTopic(value: string) {
  const [root, userId, deviceId, channel, ...extra] = value.split("/");
  if (root === "nexus" && !extra.length)
    return address.safeParse({ userId, deviceId, channel }).data;
}
export const envelope = z.strictObject({
  id: z.uuid(),
  timestamp: z.iso.datetime(),
});
export function stamp() {
  return { id: crypto.randomUUID(), timestamp: new Date().toISOString() };
}
export function fresh(timestamp: string, maxAge = 30000) {
  const age = Date.now() - Date.parse(timestamp);
  return age >= -2000 && age < maxAge;
}
export const modes = [
  "Automatic",
  "Manual",
  "Normal",
  "Emergency",
  "Device Failure",
  "Network Failure",
] as const;
export const settings = z.strictObject({
  lab: z
    .strictObject({
      key: z.enum(["classroom", "home", "water"]),
      paused: z.boolean(),
      external: z.uuid().optional(),
      resetAt: z.iso.datetime(),
    })
    .optional(),
  mode: z.enum(modes).default("Automatic"),
  scenario: z.string().trim().min(1).max(60).default("Default"),
  manual: z
    .union([
      z
        .number()
        .min(-1e9)
        .max(1e9)
        .refine((n) => Number(n.toFixed(6)) === n),
      z.string().regex(/^[A-Za-z0-9_-]{1,64}$/),
    ])
    .nullable()
    .default(null),
  latencyMs: z.int().min(0).max(5000).default(0),
  lossPercent: z.int().min(0).max(100).default(0),
  disconnected: z.boolean().default(false),
  seed: z.int().min(0).max(2147483647).nullable().default(null),
});
export type Settings = z.infer<typeof settings>;
export const control = z.discriminatedUnion("action", [
  z.strictObject({ action: z.enum(["start", "stop", "restart"]) }),
  z.strictObject({ action: z.literal("configure"), settings }),
]);
export const report = z.strictObject({
  tank: z
    .strictObject({
      level: z.number().nullable(),
      distance: z.number().nullable(),
      condition: z.string(),
      pump: z.string(),
    })
    .optional(),
  seed: z.int().nullable().default(null),
  generation: z.int(),
  mode: z.enum(modes),
  value: z.union([z.number(), z.string().max(64)]).nullable(),
  tick: z.int().nonnegative(),
  random: z.int().nonnegative(),
  networkRandom: z.int().nonnegative(),
  scenario: z.string().max(60),
  room: z.uuid(),
});
export type Report = z.infer<typeof report>;
export const heartbeat = envelope.extend({
  online: z.boolean(),
  report: report.optional(),
});
export const deviceEvent = envelope.extend({
  generation: z.int().optional(),
  event: z.enum(["motion", "rfid"]),
  value: z.string().regex(/^[A-Za-z0-9_-]{1,64}$/),
});
export const telemetry = envelope.extend({
  generation: z.int().optional(),
  metric: z.string().min(1).max(64),
  value: z
    .number()
    .min(-1e9)
    .max(1e9)
    .refine((v) => Number(v.toFixed(6)) === v),
  unit: z.string().min(1).max(24),
});
export const command = envelope
  .extend({
    action: z.enum(["PING", "SET_STATE", "SCAN"]),
    generation: z.int().optional(),
    tag: z
      .string()
      .regex(/^[A-Za-z0-9_-]{1,64}$/)
      .optional(),
    state: z.string().min(1).max(16).optional(),
    expiresAt: z.iso.datetime(),
  })
  .refine((m) => {
    const ttl = Date.parse(m.expiresAt) - Date.parse(m.timestamp);
    return (
      ttl > 0 &&
      ttl <= 30000 &&
      (m.action === "SCAN") === (m.tag !== undefined) &&
      (m.action === "SET_STATE") === (m.state !== undefined)
    );
  }, "Invalid command payload or lifetime");
export const acknowledgement = envelope.extend({
  commandId: z.uuid(),
  outcome: z.enum(["SUCCESS", "FAILURE"]),
  detail: z.string().max(100).optional(),
});
const config = z.strictObject({
  ...identity,
  room: z.uuid(),
  generation: z.int(),
  settings,
  previous: report.nullable(),
  type: z.enum(Object.keys(catalog)),
  intervalSeconds: z.int().min(1).max(86400),
  desired: z.string().nullable(),
  channels: z.array(
    z.strictObject({
      metric: z.string(),
      unit: z.string(),
      minimum: z.number().nullable(),
      maximum: z.number().nullable(),
    }),
  ),
});
export type VirtualDevice = z.infer<typeof config>;
export const snapshot = envelope.extend({
  requestId: z.uuid(),
  devices: z.array(config),
});
export const heartbeatMs = 3000;
export const offlineMs = 10000;
export function mqttOptions(username: "api" | "simulator", password?: string) {
  if (!password)
    throw Error("Run npm run mqtt:setup before starting MQTT clients.");
  return {
    username,
    password,
    clientId: "nexus-" + username + "-" + crypto.randomUUID(),
    reconnectPeriod: 1000,
    resubscribe: false,
    queueQoSZero: false,
    clean: true,
    keepalive: 10,
  };
}
