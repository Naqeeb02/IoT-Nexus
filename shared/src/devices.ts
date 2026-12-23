import { z } from "zod";

type Spec = {
  label: string;
  unit: string;
  limits?: [number, number];
  states?: string[];
};
export const catalog: Record<string, Spec> = {
  temperature: { label: "Temperature", unit: "°C", limits: [-273.15, 10000] },
  humidity: { label: "Humidity", unit: "%", limits: [0, 100] },
  motion: { label: "Motion", unit: "boolean" },
  light: { label: "Light intensity", unit: "lx", limits: [0, 1000000] },
  distance: { label: "Ultrasonic distance", unit: "cm", limits: [0, 100000] },
  water: { label: "Water level", unit: "%", limits: [0, 100] },
  rfid: { label: "RFID reader", unit: "UID" },
  fan: { label: "Smart fan", unit: "", states: ["OFF", "ON"] },
  lamp: { label: "Smart light", unit: "", states: ["OFF", "ON"] },
  lock: { label: "Smart door lock", unit: "", states: ["LOCKED", "UNLOCKED"] },
  pump: { label: "Water pump", unit: "", states: ["OFF", "ON"] },
  buzzer: { label: "Alarm buzzer", unit: "", states: ["OFF", "ON"] },
};
const label = z
  .string()
  .trim()
  .min(1)
  .max(100)
  .regex(/^[^\p{Cc}]+$/u);
const bound = z
  .number()
  .refine((n) => Number(n.toFixed(6)) === n, "Use at most six decimal places.");
export const deviceInput = z
  .strictObject({
    key: z
      .string()
      .trim()
      .regex(
        /^[a-z0-9][a-z0-9_-]{0,63}$/,
        "Use 1–64 lowercase letters, digits, hyphens or underscores, starting with a letter or digit.",
      ),
    name: label,
    location: label,
    groupName: label.max(80).nullable(),
    type: z.enum(Object.keys(catalog)),
    intervalSeconds: z.int().min(1).max(86400),
    enabled: z.boolean(),
    minimum: bound.nullable(),
    maximum: bound.nullable(),
    desired: z.string().nullable(),
  })
  .superRefine(({ type, minimum, maximum, desired }, ctx) => {
    const { limits, states } = catalog[type];
    if (
      limits
        ? minimum === null ||
          maximum === null ||
          minimum >= maximum ||
          minimum < limits[0] ||
          maximum > limits[1]
        : minimum !== null || maximum !== null
    )
      ctx.addIssue({
        code: "custom",
        path: ["minimum"],
        message: limits
          ? "Enter an increasing range within " + limits.join(" to ") + "."
          : "This type has no numeric range.",
      });
    if (states ? !desired || !states.includes(desired) : desired !== null)
      ctx.addIssue({
        code: "custom",
        path: ["desired"],
        message: "Invalid desired state.",
      });
  });
export type DeviceInput = z.infer<typeof deviceInput>;
