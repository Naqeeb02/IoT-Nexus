import { z } from "zod";
export const operators = [">", "<", ">=", "<=", "==", "!="] as const;
const clock = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const seconds = z.int().min(0).max(86400);
export const ruleInput = z
  .strictObject({
    name: z.string().trim().min(1).max(100),
    enabled: z.boolean(),
    logic: z.enum(["AND", "OR"]),
    cooldown: seconds,
    window: z
      .strictObject({ from: clock, to: clock })
      .refine((w) => w.from !== w.to, "Choose different start and end times.")
      .nullable(),
    conditions: z
      .array(
        z.strictObject({
          deviceId: z.uuid(),
          operator: z.enum(operators),
          value: z.union([
            z.number().min(-1e9).max(1e9),
            z
              .string()
              .trim()
              .regex(
                /^[A-Za-z0-9_-]{1,64}(,[A-Za-z0-9_-]{1,64}){0,31}$/,
                "Enter comma-separated tag IDs without spaces.",
              ),
          ]),
          hold: seconds,
          hysteresis: z.number().min(0).max(1e9),
        }),
      )
      .min(1)
      .max(8),
    actions: z
      .array(
        z.strictObject({
          deviceId: z.uuid(),
          state: z.string().min(1).max(16),
        }),
      )
      .min(1)
      .max(8),
  })
  .refine(
    (r) => new Set(r.actions.map((a) => a.deviceId)).size === r.actions.length,
    "Use each actuator only once per rule.",
  );
export type RuleInput = z.infer<typeof ruleInput>;
export type Condition = RuleInput["conditions"][number];
