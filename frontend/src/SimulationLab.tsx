import { useState } from "react";
import { catalog, modes, settings, type Settings } from "@nexus/shared";
import {
  api,
  message,
  useData,
  type Details,
  type Device,
  RequestError,
} from "./api";
import { Heading, Pending, Failure } from "./ui";

export function IndividualLab() {
  const { data, error, retry } = useData<Device[]>("devices");
  const [selected, select] = useState("");
  const devices = data?.filter((d) => d.type && !d.scenarios?.length);
  const id = selected || devices?.[0]?.id;
  return (
    <>
      <Heading
        title="Individual devices"
        description="Control virtual devices and inspect their last MQTT report."
      >
        <button
          className="btn secondary"
          onClick={() => {
            select("");
            retry();
          }}
        >
          Reload inventory
        </button>
      </Heading>
      {error ? (
        <Failure text={error} retry={retry} />
      ) : !devices ? (
        <Pending />
      ) : !id ? (
        <p className="panel p-6">
          Create a virtual device in Device management to get started.
        </p>
      ) : (
        <>
          <label className="grid gap-2 panel p-5">
            Virtual device
            <select value={id} onChange={(e) => select(e.target.value)}>
              {devices.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name} · {d.location.name} · {d.key}
                </option>
              ))}
            </select>
          </label>
          <Controls key={id} path={"devices/" + id} />
        </>
      )}
    </>
  );
}
function Controls({ path }: { path: string }) {
  const { data: d, error, retry } = useData<Details>(path);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [draft, setDraft] = useState<Settings>();
  if (error) return <Failure text={error} retry={retry} />;
  if (!d) return <Pending />;
  if (!d.configuration || !d.type) return <p>Configuration unavailable.</p>;
  const spec = catalog[d.type];
  const c = d.configuration;
  const s = draft ?? settings.parse(c.simulation);
  const change = (patch: Partial<Settings>) => setDraft({ ...s, ...patch });
  async function run(action: string, state?: string) {
    setBusy(true);
    setNotice("");
    try {
      if (state) {
        const command = await api<{ id: string }>(path + "/commands", {
          state,
        });
        setNotice("Waiting for device acknowledgement…");
        for (let i = 0; i < 32; i++) {
          await new Promise((resolve) => setTimeout(resolve, 500));
          const { acknowledgement: a } = await api<{
            acknowledgement: null | { outcome: string; detail: string };
          }>(path + "/commands/" + command.id);
          if (a) {
            setNotice(a.outcome + " · " + a.detail);
            return;
          }
        }
        setNotice("No acknowledgement received. Execution is unconfirmed.");
      } else {
        await api(
          path + "/simulation",
          action === "configure" ? { action, settings: s } : { action },
        );
        if (action === "configure") setDraft(undefined);
        setNotice(
          "Saved. Refresh after the next heartbeat to check the device.",
        );
      }
    } catch (err) {
      if (err instanceof RequestError && err.status === 401)
        window.dispatchEvent(new Event("nexus-expired"));
      else setNotice(message(err));
    } finally {
      setBusy(false);
      retry();
    }
  }
  const value = d.state?.attributes?.value;
  return (
    <div className="grid gap-5 lg:grid-cols-2 items-start">
      <section className="panel p-6 grid gap-4">
        <h2 className="font-semibold">
          {spec.label} · {c.enabled ? "Enabled" : "Stopped"}
        </h2>
        <div>
          <p className="muted text-sm">Last reported value</p>
          <p className="text-2xl font-semibold break-all">
            {value == null ? "No value yet" : String(value) + " " + spec.unit}
          </p>
          <p className="muted text-sm">
            {d.state?.connectivity ?? "Unconnected"} ·{" "}
            {d.state?.lastSeenAt
              ? new Date(d.state.lastSeenAt).toLocaleString()
              : "No heartbeat"}{" "}
            · Interval {c.intervalSeconds}s
          </p>
        </div>
        <fieldset disabled={busy} className="flex flex-wrap gap-2">
          {["start", "stop", "restart"].map((action) => (
            <button
              className="btn secondary capitalize"
              key={action}
              onClick={() => run(action)}
            >
              {action}
            </button>
          ))}
          <button className="btn secondary" onClick={retry}>
            Refresh
          </button>
        </fieldset>
        {spec.states && (
          <fieldset
            disabled={busy || !c.enabled || d.state?.connectivity !== "ONLINE"}
            className="flex flex-wrap gap-2"
          >
            <legend className="mb-2">Send command · Desired {c.desired}</legend>
            {spec.states.map((state) => (
              <button
                className="btn primary"
                key={state}
                onClick={() => run("command", state)}
              >
                {state}
              </button>
            ))}
          </fieldset>
        )}
        <p role="status" className="text-sm">
          {notice}
        </p>
      </section>
      <form
        className="panel p-6"
        onSubmit={(e) => {
          e.preventDefault();
          void run("configure");
        }}
      >
        <fieldset disabled={busy} className="grid gap-4">
          <legend className="font-semibold mb-4">Simulation settings</legend>
          <label>
            Scenario
            <input
              required
              maxLength={60}
              value={s.scenario}
              onChange={(e) => change({ scenario: e.target.value })}
            />
          </label>
          <p className="muted text-sm">
            Devices interact only within the same account, location and
            scenario.
          </p>
          <label>
            Mode
            <select
              value={s.mode}
              onChange={(e) =>
                change({
                  mode: e.target.value as Settings["mode"],
                  manual: null,
                })
              }
            >
              {modes.map((m) => (
                <option key={m}>{m}</option>
              ))}
            </select>
          </label>
          {s.mode === "Manual" && !spec.states && (
            <label>
              Override ({d.type === "motion" ? "0 or 1" : spec.unit})
              <input
                required
                type={d.type === "rfid" ? "text" : "number"}
                step="any"
                defaultValue={s.manual ?? ""}
                onChange={(e) =>
                  change({
                    manual:
                      d.type === "rfid"
                        ? e.target.value
                        : e.target.valueAsNumber,
                  })
                }
              />
            </label>
          )}
          <label>
            Random seed (optional)
            <input
              type="number"
              min="0"
              max="2147483647"
              value={s.seed ?? ""}
              onChange={(e) =>
                change({
                  seed: e.target.value === "" ? null : e.target.valueAsNumber,
                })
              }
            />
          </label>
          {s.mode === "Network Failure" && (
            <p className="muted text-sm">
              Zero latency and zero loss together simulate a full outage in this
              mode.
            </p>
          )}
          {(["latencyMs", "lossPercent"] as const).map((k) => (
            <label key={k}>
              {k === "latencyMs" ? "Latency (ms)" : "Packet loss (%)"}
              <input
                type="number"
                required
                min="0"
                max={k === "latencyMs" ? 5000 : 100}
                value={s[k]}
                onChange={(e) => change({ [k]: e.target.valueAsNumber })}
              />
            </label>
          ))}
          <label className="flex gap-2 items-center">
            <input
              type="checkbox"
              checked={s.disconnected}
              onChange={(e) => change({ disconnected: e.target.checked })}
            />
            Disconnect device
          </label>
          <button className="btn primary">Apply settings</button>
        </fieldset>
      </form>
    </div>
  );
}
