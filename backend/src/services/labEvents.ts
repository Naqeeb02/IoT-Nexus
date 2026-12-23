import { settings, type LabEvent } from "@nexus/shared";
import type { PrismaClient } from "../generated/prisma/client.js";
const recent: (LabEvent & { scope?: string })[] = [];
export function record(
  topic: string,
  id: string,
  at: string,
  message: string,
  scope?: string,
) {
  recent.unshift({ topic, id, at, message, scope });
  if (recent.length > 1000) recent.pop();
}
export function events(owner: string, ids: Set<string>, since: string) {
  return recent
    .filter((e) => {
      const [, user, id] = (e.scope ?? e.topic).split("/");
      return user === owner && ids.has(id) && e.at >= since;
    })
    .slice(0, 60);
}
const low = "Lab · Low water level (<20%)",
  high = "Lab · Overflow risk (≥95%)";
export const waterAlerts = {
  message: {
    in: [
      "Tinkercad low water",
      "Tinkercad tank full",
      low,
      high,
      "Low water level (<20%)",
      "Overflow risk (≥95%)",
    ],
  },
  resolvedAt: null,
};
export async function waterLevel(
  db: PrismaClient,
  deviceId: string,
  value: number,
  at: Date,
) {
  const message = value < 20 ? low : value >= 95 ? high : null;
  await db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Device" WHERE id=${deviceId}::uuid FOR UPDATE`;
    const config = await tx.deviceConfiguration.findUnique({
      where: { deviceId },
    });
    const lab = settings.parse(config?.simulation ?? {}).lab;
    if (!lab || lab.paused || at < new Date(lab.resetAt)) return;
    const latest = await tx.sensorReading.findFirst({
      where: { sensor: { deviceId } },
      orderBy: { observedAt: "desc" },
    });
    if (latest?.observedAt.getTime() !== at.getTime()) return;
    const where = { deviceId, ...waterAlerts };
    const current = await tx.alert.findFirst({ where });
    if (current?.message === message) return;
    if (current)
      await tx.alert.updateMany({ where, data: { resolvedAt: new Date() } });
    if (message)
      await tx.alert.create({
        data: {
          deviceId,
          message,
          severity: message === low ? "WARNING" : "CRITICAL",
        },
      });
  });
}
