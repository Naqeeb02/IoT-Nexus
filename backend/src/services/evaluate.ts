import type { Condition, RuleInput } from "@nexus/shared";
export type Sample = { value: number | string; at: number; ttl: number };
export type Memory = {
  since?: (number | null)[];
  latched?: boolean;
  checked?: number;
};
export function matches(c: Condition, v: number | string, active: boolean) {
  const op = c.operator;
  if (typeof v === "string" && typeof c.value === "string") {
    const member = c.value.split(",").includes(v);
    return op === "==" ? member : op === "!=" && !member;
  }
  if (typeof v !== "number" || typeof c.value !== "number") return false;
  const h = active ? c.hysteresis : 0;
  const t = c.value;
  switch (op) {
    case ">":
      return v > t - h;
    case ">=":
      return v >= t - h;
    case "<":
      return v < t + h;
    case "<=":
      return v <= t + h;
    case "==":
      return v === t;
    case "!=":
      return v !== t;
  }
}
export function evaluate(
  input: RuleInput,
  memory: Memory,
  samples: Map<string, Sample>,
  now: Date,
  lastRun: Date | null,
) {
  const time = now.getTime();
  const clock =
    String(now.getHours()).padStart(2, "0") +
    ":" +
    String(now.getMinutes()).padStart(2, "0");
  const w = input.window;
  const inWindow =
    !w ||
    (w.from < w.to
      ? clock >= w.from && clock < w.to
      : clock >= w.from || clock < w.to);
  const since = input.conditions.map((c, i) => {
    const sample = samples.get(c.deviceId);
    if (!sample || time - sample.at > sample.ttl || sample.at > time + 2000)
      return null;
    const previous =
      memory.checked !== undefined && time - memory.checked <= sample.ttl
        ? memory.since?.[i]
        : null;
    if (!matches(c, sample.value, previous != null)) return null;
    return previous ?? time;
  });
  const ready = since.map(
    (s, i) => s !== null && time - s >= input.conditions[i].hold * 1000,
  );
  const active =
    inWindow &&
    (input.logic === "AND" ? ready.every(Boolean) : ready.some(Boolean));
  const fire =
    active &&
    !memory.latched &&
    (!lastRun || time - lastRun.getTime() >= 1000 * input.cooldown);
  return {
    active,
    fire,
    memory: {
      since,
      latched: active && !!(memory.latched || fire),
      checked: time,
    },
  };
}
export function conflicts(actions: RuleInput["actions"]) {
  const states = new Map<string, string>(),
    blocked = new Set<string>();
  for (const a of actions) {
    if (states.has(a.deviceId) && states.get(a.deviceId) !== a.state)
      blocked.add(a.deviceId);
    states.set(a.deviceId, a.state);
  }
  return blocked;
}
