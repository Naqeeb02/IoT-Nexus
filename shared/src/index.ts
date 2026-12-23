import { z } from "zod";
export * from "./devices.js";
export * from "./mqtt.js";
export * from "./monitor.js";
export * from "./rules.js";
export * from "./lab.js";
export * from "./tank.js";
export * from "./alerts.js";
export const topics = {
  request: "nexus/v1/health/request",
  response: "nexus/v1/health/response",
} as const;
export const requestSchema = z.strictObject({ id: z.uuid() });
export const responseSchema = requestSchema.extend({
  service: z.literal("simulator"),
});
export type HealthRequest = z.infer<typeof requestSchema>;
export type HealthResponse = z.infer<typeof responseSchema>;
export const healthSchema = z.strictObject({
  database: z.boolean(),
  mqtt: z.boolean(),
  simulator: z.boolean(),
});
export type Health = z.infer<typeof healthSchema>;
export function decode<T>(schema: z.ZodType<T>, payload: string) {
  try {
    return schema.safeParse(JSON.parse(payload)).data;
  } catch {
    return undefined;
  }
}
