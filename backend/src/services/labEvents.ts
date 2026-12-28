import type { LabEvent } from "@nexus/shared";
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
