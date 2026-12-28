import { z } from "zod";
import { envelope } from "./mqtt.js";

export const tankTopics = {
  grant: "nexus/v1/tank/grant",
  target: "nexus/v1/tank/target",
  sample: "nexus/v1/tank/sample",
  health: "nexus/v1/tank/health",
};
export const grant = z.strictObject({
  session: z.uuid(),
  digest: z.string().regex(/^[a-f0-9]{64}$/),
  expires: z.int(),
});
export const sample = envelope.extend({
  session: z.uuid(),
  line: z.string().max(150),
  controllable: z.boolean().optional(),
  moved: z.uuid().optional(),
});
export const tankLevel = z.int().min(0).max(100);
export const tankDistance = (level: number) => (1000 - 9 * level) / 10;
export const tankTarget = envelope.extend({
  session: z.uuid(),
  sampleId: z.uuid(),
  level: tankLevel,
});
export function parseTank(line: string) {
  const error =
    /^Error\. Distance \(cm\): (unavailable|\d{1,4}\.\d) \| Level: unavailable \| Condition: ERROR \| Pump: OFF$/.exec(
      line,
    );
  if (error)
    return {
      distance: error[1] === "unavailable" ? null : Number(error[1]),
      condition: "ERROR",
      pump: "OFF",
      level: null,
    } as const;
  const m =
    /^Distance: (\d{1,3}\.\d) cm \| Level: (\d{1,3}\.\d)% \| Condition: (LOW|MEDIUM|FULL) \| Pump: (ON|OFF)$/.exec(
      line,
    );
  if (!m) return;
  const distance = Number(m[1]),
    level = Number(m[2]),
    condition = m[3],
    pump = m[4];
  // The sketch rounds distance and percent independently after applying hysteresis.
  const expected = Math.max(0, Math.min(100, ((100 - distance) * 100) / 90));
  if (
    distance < 2 ||
    distance > 400 ||
    level > 100 ||
    Math.abs(expected - level) > 0.11 ||
    (condition === "LOW" && (level > 30 || pump !== "ON")) ||
    (condition === "FULL" && (level < 90 || pump !== "OFF")) ||
    (condition === "MEDIUM" && (level < 30 || level > 90))
  )
    return;
  return { distance, level, condition, pump };
}
