import { catalog, type VirtualDevice, type Report } from "@nexus/shared";

type Output =
  { kind: "sample"; value: number } | { kind: "event"; value: string };
type Environment = Set<string>;
function room(d: VirtualDevice) {
  return JSON.stringify([d.userId, d.room, d.settings.scenario]);
}
const clamp = (x: number, min: number, max: number) =>
  Math.max(min, Math.min(max, x));
const baseline: Record<string, number> = {
  temperature: 23,
  humidity: 48,
  light: 125,
  distance: 160,
  water: 45,
  motion: 0,
};
const danger: Record<string, number> = {
  temperature: 65,
  humidity: 90,
  light: 10,
  distance: 10,
  water: 95,
};
const rate: Record<string, number> = {
  temperature: 0.12,
  humidity: 0.35,
  light: 25,
  distance: 5,
  water: 0.6,
};
export class Runtime {
  state: Report;
  next: number;
  version = 0;
  constructor(
    public d: VirtualDevice,
    now: number,
  ) {
    const { previous: p, settings: s, type } = d;
    const seed = s.seed ?? crypto.getRandomValues(new Uint32Array(1))[0];
    this.state =
      p && p.room === d.room && p.scenario === s.scenario && p.seed === s.seed
        ? { ...p, generation: d.generation, mode: s.mode }
        : {
            generation: d.generation,
            seed: s.seed,
            mode: s.mode,
            scenario: s.scenario,
            room: d.room,
            tick: 0,
            random: seed,
            networkRandom: seed,
            value:
              catalog[type].states?.[0] ??
              (type === "rfid" ? null : this.bound(baseline[type])),
          };
    this.next = now + d.intervalSeconds * 1000;
    this.limit();
  }
  private bound(value: number) {
    const channel = this.d.channels[0];
    const limits = catalog[this.d.type].limits ?? [0, 1];
    return clamp(
      value,
      channel?.minimum ?? limits[0],
      channel?.maximum ?? limits[1],
    );
  }
  private limit() {
    if (this.state.mode === "Emergency" && catalog[this.d.type].states)
      this.state.value = this.emergencyState();
    if (typeof this.state.value === "number")
      this.state.value = this.bound(this.state.value);
  }
  private emergencyState() {
    return this.d.type === "lock"
      ? "UNLOCKED"
      : this.d.type === "pump"
        ? "OFF"
        : "ON";
  }
  update(d: VirtualDevice, now: number) {
    if (d.intervalSeconds !== this.d.intervalSeconds)
      this.next = now + d.intervalSeconds * 1000;
    if (JSON.stringify(d.settings) !== JSON.stringify(this.d.settings))
      this.version++;
    this.d = d;
    this.state.mode = d.settings.mode;
    this.limit();
  }
  private random(field: "random" | "networkRandom" = "random") {
    const n = (Math.imul(this.state[field], 1664525) + 1013904223) >>> 0;
    this.state[field] = n;
    return n / 4294967296;
  }
  get failed() {
    return this.state.mode === "Device Failure";
  }
  delay() {
    const s = this.d.settings;
    if (
      s.disconnected ||
      (s.mode === "Network Failure" && !s.latencyMs && !s.lossPercent) ||
      this.random("networkRandom") < s.lossPercent / 100
    )
      return null;
    return s.latencyMs;
  }
  execute(value: string) {
    if (
      this.d.settings.lab?.paused ||
      this.failed ||
      !catalog[this.d.type].states?.includes(value) ||
      (this.state.mode === "Emergency" && value !== this.emergencyState())
    )
      return false;
    this.state.value = value;
    return this.state.value === value;
  }
  step(now: number, active: Environment): Output[] {
    if (this.failed || suspended(this.d)) return [];
    const { type, settings: s, intervalSeconds } = this.d;
    const state = this.state;
    state.tick++;
    const due = now >= this.next;
    if (due) {
      // Anchor to the configured cadence. Skip missed intervals after a
      // stall without generating a burst of backdated observations.
      const period = intervalSeconds * 1000;
      this.next += (1 + Math.floor((now - this.next) / period)) * period;
    }
    const emergency = s.mode === "Emergency";
    const manual = s.mode === "Manual";
    if (catalog[type].states) return [];
    if (type === "rfid") {
      if (s.lab && manual) return [];
      if (!due) return [];
      if (!manual && this.random() > (emergency ? 0.8 : 0.25)) return [];
      const tag = manual
        ? String(s.manual)
        : "TAG-" + (1000 + Math.floor(this.random() * 8));
      state.value = tag;
      return [{ kind: "event", value: tag }];
    }
    const before = Number(state.value);
    const out: Output[] = [];
    if (type === "motion") {
      const current = manual
        ? Number(s.manual)
        : this.random() < (emergency ? 0.35 : before ? 0.15 : 0.04)
          ? 1 - before
          : before;
      state.value = current;
      if (current !== before)
        out.push({ kind: "event", value: String(current) });
    } else if (manual) state.value = this.bound(Number(s.manual));
    else {
      // Bounded relaxation toward an environmental target, with small correlated drift.
      const cycle = s.mode === "Automatic" ? Math.sin(state.tick / 180) : 0;
      let target = emergency
        ? danger[type]
        : baseline[type] + cycle * rate[type] * 12;
      let speed = rate[type];
      const cooling = type === "temperature" && active.has("fan");
      const filling = type === "water" && active.has("pump");
      const lighting = type === "light" && active.has("lamp");
      if (cooling) target = Math.min(before, 18);
      if (lighting) target = Math.max(before, 650);
      if (filling) target = 100;
      if (type === "distance" && active.has("motion")) target = 35;
      if (emergency) speed *= 2;
      const drift = speed * (this.random() - 0.5) * 0.12;
      const delta = clamp(
        (target - before) * 0.08 + (cooling || filling || lighting ? 0 : drift),
        -speed,
        speed,
      );
      state.value = this.bound(Number((before + delta).toFixed(6)));
    }
    if (due) out.push({ kind: "sample", value: state.value as number });
    return out;
  }
}

export class Engine {
  devices = new Map<string, Runtime>();
  sync(list: VirtualDevice[], now: number) {
    const ids = new Set(list.map((d) => d.deviceId));
    for (const id of this.devices.keys())
      if (!ids.has(id)) this.devices.delete(id);
    for (const d of list) {
      const old = this.devices.get(d.deviceId);
      if (
        !old ||
        old.d.generation !== d.generation ||
        room(old.d) !== room(d) ||
        old.d.settings.seed !== d.settings.seed
      ) {
        this.devices.set(
          d.deviceId,
          new Runtime(
            old
              ? {
                  ...d,
                  previous:
                    room(old.d) === room(d) &&
                    old.d.settings.seed === d.settings.seed
                      ? old.state
                      : null,
                }
              : d,
            now,
          ),
        );
      } else old.update(d, now);
    }
  }
  step(now: number, emit: (device: Runtime, output: Output) => void) {
    const rooms = new Map<string, Environment>();
    for (const device of this.devices.values()) {
      const key = room(device.d);
      if (!rooms.has(key)) rooms.set(key, new Set());
      if (
        !device.failed &&
        !suspended(device.d) &&
        (device.state.value === "ON" || device.state.value === 1)
      )
        rooms.get(key)!.add(device.d.type);
    }
    for (const device of this.devices.values()) {
      for (const item of device.step(now, rooms.get(room(device.d))!))
        emit(device, item);
    }
  }
}
function suspended(d: VirtualDevice) {
  return d.settings.lab?.paused === true;
}
