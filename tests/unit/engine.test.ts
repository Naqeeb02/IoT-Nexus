import { it, expect } from "vitest";

it("preserves sample cadence through timer jitter and skips missed slots", () => {
  const sensor = new Runtime(device("temperature", { intervalSeconds: 1 }), 0);
  const step = (now: number) => sensor.step(now, new Set());
  expect(step(1050)).toHaveLength(1);
  expect(step(2001)).toHaveLength(1);
  expect(step(7490)).toHaveLength(1);
  expect(step(7500)).toHaveLength(0);
  expect(step(8000)).toHaveLength(1);
});

it("drains an elevated water level gradually when the pump is off", () => {
  const water = new Runtime(device("water"), 0);
  water.state.value = 96;
  water.step(1000, new Set());
  expect(Number(water.state.value)).toBeLessThan(96);
  expect(Number(water.state.value)).toBeGreaterThan(90);
});

it("freezes paused lab clocks and rejects actuator changes", () => {
  for (const type of ["fan", "temperature"]) {
    const runtime = new Runtime(
      device(type, {
        settings: settings.parse({
          lab: {
            key: "classroom",
            paused: true,
            resetAt: new Date(0).toISOString(),
          },
        }),
      }),
      0,
    );
    const before = structuredClone(runtime.state);
    expect(runtime.step(60000, new Set())).toEqual([]);
    expect(runtime.execute("ON")).toBe(false);
    expect(runtime.state).toEqual(before);
  }
});

it("restores seeded physics and delivery streams from a checkpoint", () => {
  const d = device("temperature", {
    settings: settings.parse({ seed: 91, lossPercent: 37, latencyMs: 450 }),
  });
  const a = new Runtime(d, 0);
  for (let i = 1; i <= 10; i++) {
    a.step(i * 1000, new Set());
    a.delay();
  }
  const b = new Runtime({ ...d, previous: a.state }, 10000);
  const delays = new Set<number | null>();
  for (let i = 11; i <= 70; i++) {
    expect(b.step(i * 1000, new Set())).toEqual(a.step(i * 1000, new Set()));
    const latency = a.delay();
    delays.add(latency);
    expect(b.delay()).toBe(latency);
  }
  expect(delays).toEqual(new Set([null, 450]));
});
import { Engine, Runtime } from "../../simulator/src/engine.js";
import { catalog, settings, type VirtualDevice } from "@nexus/shared";
function device(
  type: string,
  overrides: Partial<VirtualDevice> = {},
): VirtualDevice {
  const spec = catalog[type];
  return {
    type,
    room: "lab",
    deviceId: type,
    userId: "A",
    settings: settings.parse({ seed: 123 }),
    generation: 0,
    previous: null,
    desired: null,
    intervalSeconds: 2,
    channels: spec.states
      ? []
      : [
          {
            metric: type,
            unit: spec.unit,
            minimum: spec.limits?.[0] ?? null,
            maximum: spec.limits?.[1] ?? null,
          },
        ],
    ...overrides,
  };
}
it.each(Object.keys(catalog))("bounded and repeatable %s", (type) => {
  const d = device(type);
  const a = new Runtime(d, 0),
    b = new Runtime(d, 0);
  const spec = catalog[type];
  if (spec.states) {
    for (const value of spec.states) {
      expect(a.execute(value)).toBe(true);
      expect(a.state.value).toBe(value);
    }
    expect(a.execute("bad")).toBe(false);
    return;
  }
  for (let t = 1; t <= 120; t++) {
    expect(a.step(t * 1000, new Set())).toEqual(b.step(t * 1000, new Set()));
    if (spec.limits) {
      expect(Number(a.state.value)).toBeGreaterThanOrEqual(spec.limits[0]);
      expect(Number(a.state.value)).toBeLessThanOrEqual(spec.limits[1]);
    }
  }
});
it.each([
  ["fan", "temperature", -1],
  ["lamp", "light", 1],
  ["pump", "water", 1],
] as const)(
  "%s only affects its own owner, room and scenario",
  (actuator, sensor, sign) => {
    const engine = new Engine();
    const remote = [
      device(sensor, { deviceId: "other", room: "other" }),
      device(sensor, { deviceId: "user", userId: "B" }),
      device(sensor, {
        deviceId: "scenario",
        settings: settings.parse({ seed: 123, scenario: "Elsewhere" }),
      }),
    ];
    engine.sync([device(sensor), device(actuator), ...remote], 0);
    engine.devices.get(actuator)!.execute("ON");
    for (let i = 1; i <= 20; i++) engine.step(i * 1000, () => {});
    const value = (id: string) => Number(engine.devices.get(id)!.state.value);
    expect((value(sensor) - value("other")) * sign).toBeGreaterThan(0);
    expect(value("user")).toBe(value("other"));
    expect(value("scenario")).toBe(value("other"));
  },
);
it("preserves separate schedules and restarts only the selected device", () => {
  const e = new Engine(),
    a = device("light"),
    b = device("water", { intervalSeconds: 3 });
  e.sync([a, b], 0);
  const emitted: string[] = [];
  const run = (t: number) => e.step(t, (d) => emitted.push(d.d.type));
  run(1000);
  e.sync([a, b], 1100);
  run(2000);
  expect(emitted).toEqual(["light"]);
  e.sync([{ ...a, generation: 1 }, b], 2500);
  run(3000);
  expect(emitted).toEqual(["light", "water"]);
  e.sync([b], 3500);
  run(5000);
  run(6000);
  expect(emitted).toEqual(["light", "water", "water"]);
});
it("clamps narrow ranges and recovers from failure and network impairment", () => {
  const d = device("temperature", {
    channels: [
      { metric: "temperature", unit: "°C", minimum: 22, maximum: 22.2 },
    ],
  });
  const r = new Runtime(d, 0);
  for (let i = 0; i < 30; i++) r.step(i * 1000, new Set(["fan"]));
  expect(r.state.value).toBe(22);
  const mode = (values: object) =>
    r.update({ ...d, settings: settings.parse(values) }, 30000);
  mode({ mode: "Emergency" });
  for (let i = 31; i < 40; i++) r.step(i * 1000, new Set());
  expect(r.state.value).toBe(22.2);
  mode({ mode: "Device Failure" });
  expect(r.step(41000, new Set())).toEqual([]);
  mode({ mode: "Network Failure" });
  expect(r.delay()).toBeNull();
  mode({ lossPercent: 100 });
  expect(r.delay()).toBeNull();
  mode({ latencyMs: 300 });
  expect(r.delay()).toBe(300);
  mode({ mode: "Normal" });
  expect(r.delay()).toBe(0);
  expect(r.step(42000, new Set())).toHaveLength(1);
});
it("publishes motion transitions once and scans RFID at its interval", () => {
  const manual = (type: string, manual: string | number) =>
    new Runtime(
      device(type, { settings: settings.parse({ mode: "Manual", manual }) }),
      0,
    );
  const motion = manual("motion", 1);
  expect(motion.step(1000, new Set())).toEqual([{ kind: "event", value: "1" }]);
  expect(motion.step(2000, new Set())).toEqual([{ kind: "sample", value: 1 }]);
  expect(manual("rfid", "TAG-7").step(2000, new Set())).toEqual([
    { kind: "event", value: "TAG-7" },
  ]);
});
