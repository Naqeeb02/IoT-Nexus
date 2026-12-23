import { useState } from "react";
import {
  catalog,
  operators,
  type Condition,
  type RuleInput,
} from "@nexus/shared";
import type { Device } from "./api";
export const examples = [
  ["Temperature > 35 °C · Fan on", "temperature", ">", 35, "fan", "ON", 0],
  ["Temperature < 30 °C · Fan off", "temperature", "<", 30, "fan", "OFF", 0],
  ["Motion detected · Light on", "motion", "==", 1, "lamp", "ON", 0],
  [
    "No motion for 5 minutes · Light off",
    "motion",
    "==",
    0,
    "lamp",
    "OFF",
    300,
  ],
  ["Water below 20% · Pump on", "water", "<", 20, "pump", "ON", 0],
  ["Water above 90% · Pump off", "water", ">", 90, "pump", "OFF", 0],
  ["Unauthorized RFID · Alarm on", "rfid", "!=", "", "buzzer", "ON", 0],
] as const;
const blank = (): Condition => ({
  deviceId: "",
  operator: ">",
  value: 0,
  hold: 0,
  hysteresis: 0,
});
const action = () => ({ deviceId: "", state: "ON" });
function initial(template: number): RuleInput {
  const ex = examples[template];
  return {
    name: ex?.[0] ?? "",
    enabled: false,
    logic: "AND",
    window: null,
    cooldown: 30,
    conditions: [
      ex ? { ...blank(), operator: ex[2], value: ex[3], hold: ex[6] } : blank(),
    ],
    actions: [ex ? { ...action(), state: ex[5] } : action()],
  };
}
function Choices({ devices }: { devices: Device[] }) {
  return (
    <>
      <option value="">Choose a device</option>
      {devices.map((d) => (
        <option key={d.id} value={d.id}>
          {d.name} · {catalog[d.type!].label} · {d.location.name} ({d.key})
        </option>
      ))}
    </>
  );
}
export function RuleBuilder({
  devices,
  template,
  start,
  save,
  cancel,
  busy,
}: {
  devices: Device[];
  template: number;
  start?: RuleInput;
  save: (r: RuleInput) => void;
  cancel: () => void;
  busy: boolean;
}) {
  const [r, set] = useState(() => start ?? initial(template));
  const ex = examples[template];
  const patch = (change: Partial<RuleInput>) => set({ ...r, ...change });
  const condition = (i: number, v: Partial<Condition>) =>
    patch({
      conditions: r.conditions.map((c, j) => (i === j ? { ...c, ...v } : c)),
    });
  const updateAction = (i: number, v: Partial<RuleInput["actions"][number]>) =>
    patch({ actions: r.actions.map((a, j) => (i === j ? { ...a, ...v } : a)) });
  const type = (id: string) => devices.find((d) => d.id === id)?.type;
  const field = "grid gap-1 text-sm min-w-0";
  return (
    <form
      className="panel p-5 grid grid-cols-1 gap-5 [&_select]:w-full [&_label]:font-medium [&_input]:mt-0"
      onSubmit={(e) => {
        e.preventDefault();
        save(r);
      }}
    >
      <h2 className="font-semibold text-lg">
        {start ? "Edit rule" : "New rule"}
      </h2>
      <div className="grid sm:grid-cols-2 gap-4">
        <label className={field}>
          Rule name
          <input
            maxLength={100}
            required
            value={r.name}
            onChange={(e) => patch({ name: e.target.value })}
          />
        </label>
        <label className={field}>
          Status
          <select
            value={r.enabled ? "enabled" : "disabled"}
            onChange={(e) => patch({ enabled: e.target.value === "enabled" })}
          >
            <option value="disabled">Disabled</option>
            <option value="enabled">Enabled</option>
          </select>
        </label>
      </div>
      <div className="flex items-center gap-4 flex-wrap">
        <h3 className="font-semibold">When</h3>
        <label>
          Match{" "}
          <select
            className="w-auto!"
            value={r.logic}
            onChange={(e) =>
              patch({ logic: e.target.value as RuleInput["logic"] })
            }
          >
            <option value="AND">All conditions (AND)</option>
            <option value="OR">Any condition (OR)</option>
          </select>
        </label>
      </div>
      {r.conditions.map((c, i) => {
        const model = type(c.deviceId) ?? (i === 0 ? ex?.[1] : undefined);
        const tag = model === "rfid";
        const equality = ["==", "!="].includes(c.operator);
        return (
          <fieldset
            className="rounded-xl border border-line p-4 grid gap-3 sm:grid-cols-2 min-w-0"
            key={i}
          >
            <legend className="px-2 text-sm font-semibold text-accent">
              Condition {i + 1}
            </legend>
            <label className={field}>
              Sensor {model && "· " + catalog[model].label}
              <select
                required
                value={c.deviceId}
                onChange={(e) => {
                  const id = e.target.value,
                    m = type(id);
                  condition(
                    i,
                    m === model
                      ? { deviceId: id }
                      : {
                          ...blank(),
                          deviceId: id,
                          operator:
                            m === "rfid" ? "!=" : m === "motion" ? "==" : ">",
                          value: m === "rfid" ? "" : 0,
                        },
                  );
                }}
              >
                <Choices devices={devices.filter((d) => d.kind === "SENSOR")} />
              </select>
            </label>
            <label className={field}>
              Comparison
              <select
                value={c.operator}
                onChange={(e) =>
                  condition(i, {
                    operator: e.target.value as Condition["operator"],
                    hysteresis: 0,
                  })
                }
              >
                {operators
                  .filter((op) => !tag || ["==", "!="].includes(op))
                  .map((op) => (
                    <option value={op} key={op}>
                      {tag ? (op === "==" ? "In list" : "Outside list") : op}
                    </option>
                  ))}
              </select>
            </label>
            <label className={field}>
              {tag
                ? "Tag IDs (comma-separated)"
                : model === "motion"
                  ? "Motion (0 or 1)"
                  : "Threshold " + (model ? catalog[model].unit : "")}
              <input
                required
                type={tag ? "text" : "number"}
                step="any"
                value={Number.isNaN(c.value) ? "" : c.value}
                onChange={(e) =>
                  condition(i, {
                    value: tag ? e.target.value : e.target.valueAsNumber,
                  })
                }
              />
            </label>
            {!tag && (
              <label className={field}>
                Hold for (seconds)
                <input
                  required
                  type="number"
                  min={0}
                  max={86400}
                  value={Number.isNaN(c.hold) ? "" : c.hold}
                  onChange={(e) =>
                    condition(i, { hold: e.target.valueAsNumber })
                  }
                />
              </label>
            )}
            {!tag && !equality && model !== "motion" && (
              <label className={field}>
                Hysteresis (reset margin)
                <input
                  type="number"
                  required
                  min={0}
                  step="any"
                  value={Number.isNaN(c.hysteresis) ? "" : c.hysteresis}
                  onChange={(e) =>
                    condition(i, { hysteresis: e.target.valueAsNumber })
                  }
                />
              </label>
            )}
            {r.conditions.length > 1 && (
              <button
                className="btn secondary"
                type="button"
                onClick={() =>
                  patch({ conditions: r.conditions.filter((_, j) => j !== i) })
                }
              >
                Remove condition
              </button>
            )}
          </fieldset>
        );
      })}
      <button
        type="button"
        className="btn secondary justify-self-start"
        disabled={r.conditions.length >= 8}
        onClick={() => patch({ conditions: [...r.conditions, blank()] })}
      >
        Add condition
      </button>
      <h3 className="font-semibold">Then</h3>
      {r.actions.map((a, i) => {
        const model = type(a.deviceId) ?? (i === 0 ? ex?.[4] : undefined);
        return (
          <div className="grid sm:grid-cols-2 gap-3" key={i}>
            <label className={field}>
              Actuator {i + 1} {model && "· " + catalog[model].label}
              <select
                required
                value={a.deviceId}
                onChange={(e) => {
                  const id = e.target.value,
                    m = type(id);
                  updateAction(i, {
                    deviceId: id,
                    state:
                      m === model ? a.state : m ? catalog[m].states![0] : "ON",
                  });
                }}
              >
                <Choices
                  devices={devices.filter((d) => d.kind === "ACTUATOR")}
                />
              </select>
            </label>
            <label className={field}>
              Set state
              <select
                value={a.state}
                onChange={(e) => updateAction(i, { state: e.target.value })}
              >
                {(model ? catalog[model].states : ["OFF", "ON"])?.map((v) => (
                  <option key={v}>{v}</option>
                ))}
              </select>
            </label>
            {r.actions.length > 1 && (
              <button
                className="btn secondary"
                type="button"
                onClick={() =>
                  patch({ actions: r.actions.filter((_, j) => j !== i) })
                }
              >
                Remove action
              </button>
            )}
          </div>
        );
      })}
      <button
        className="btn secondary justify-self-start"
        type="button"
        disabled={r.actions.length >= 8}
        onClick={() => patch({ actions: [...r.actions, action()] })}
      >
        Add action
      </button>
      <h3 className="font-semibold">Timing</h3>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className={field}>
          Cooldown (seconds)
          <input
            type="number"
            min={0}
            max={86400}
            required
            value={Number.isNaN(r.cooldown) ? "" : r.cooldown}
            onChange={(e) => patch({ cooldown: e.target.valueAsNumber })}
          />
        </label>
        <label className={field}>
          Schedule
          <select
            value={r.window ? "daily" : "always"}
            onChange={(e) =>
              patch({
                window:
                  e.target.value === "always"
                    ? null
                    : { from: "08:00", to: "18:00" },
              })
            }
          >
            <option value="always">All day</option>
            <option value="daily">Daily window · server time</option>
          </select>
        </label>
        {r.window &&
          (["from", "to"] as const).map((k) => (
            <label className={field} key={k}>
              {k === "from" ? "Start" : "End"}
              <input
                type="time"
                required
                value={r.window![k]}
                onChange={(e) =>
                  patch({ window: { ...r.window!, [k]: e.target.value } })
                }
              />
            </label>
          ))}
      </div>
      <p className="muted text-sm">
        Enabled rules can send MQTT commands as soon as fresh readings match. A
        rule must reset before firing again.
      </p>
      <div className="flex gap-3 flex-wrap">
        <button disabled={busy} className="btn primary">
          Save rule
        </button>
        <button
          type="button"
          className="btn secondary"
          onClick={cancel}
          disabled={busy}
        >
          Cancel
        </button>
      </div>
    </form>
  );
}
