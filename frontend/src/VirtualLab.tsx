import { useEffect, useState } from "react";
import { Link } from "react-router";
import {
  GraduationCap,
  House,
  Waves,
  SlidersHorizontal,
  Play,
  Pause,
  RotateCcw,
  Terminal,
  Workflow,
  TriangleAlert,
  Radio,
  CheckCircle2,
} from "lucide-react";
import {
  catalog,
  labs,
  labRanges,
  tankDistance,
  type LabKey,
  type LabDevice,
} from "@nexus/shared";
import { api, message, RequestError } from "./api";
import { useLab } from "./monitor";
import { Heading, Pending, Failure } from "./ui";
import { LabScene } from "./LabScene";
import { IndividualLab } from "./SimulationLab";

type Connection = {
  available: boolean;
  paired: boolean;
  controllable: boolean;
};
function TankSlider({ level, disabled }: { level: number; disabled: boolean }) {
  const [draft, setDraft] = useState<number>();
  const [dragging, setDragging] = useState(false);
  const [sending, setSending] = useState(false);
  const [note, setNote] = useState("");
  useEffect(() => {
    if (draft === undefined || dragging || disabled) return;
    const timer = setTimeout(async () => {
      setSending(true);
      try {
        const result = await api<{ distance: number }>("lab/water/target", {
          level: draft,
        });
        setNote(
          `Arduino confirmed ${result.distance} cm for ${draft}% target.`,
        );
      } catch (error) {
        setNote(message(error));
      } finally {
        setSending(false);
        setDraft(undefined);
      }
    }, 400);
    return () => clearTimeout(timer);
  }, [draft, dragging, disabled]);
  const value = draft ?? Math.round(level);
  return (
    <div className="grid gap-1 basis-full text-sm">
      <label htmlFor="external-level" className="font-semibold">
        Tinkercad water target · {value}% · {tankDistance(value)} cm
      </label>
      <input
        id="external-level"
        aria-label="Tinkercad water target"
        className="w-full accent-teal-600"
        type="range"
        min={0}
        max={100}
        step={1}
        value={value}
        disabled={disabled || sending}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          setDragging(true);
        }}
        onLostPointerCapture={() => setDragging(false)}
        onPointerCancel={() => setDraft(undefined)}
        onChange={(e) => {
          setDraft(e.target.valueAsNumber);
          setNote("");
        }}
      />
      <span role="status">
        {sending
          ? "Waiting for the Arduino reading…"
          : note ||
            "Move the slider to drag the circuit target. The tank shows measured values."}
      </span>
    </div>
  );
}

const tabs = [
  ["classroom", "Smart Classroom", GraduationCap],
  ["home", "Smart Home", House],
  ["water", "Smart Water Management", Waves],
  ["individual", "Individual devices", SlidersHorizontal],
] as const;
export function VirtualLab() {
  const [tab, setTab] = useState<LabKey | "individual">("classroom");
  return (
    <>
      <Heading
        title="Simulation lab"
        description="Explore connected rooms, control devices and trace MQTT messages."
      />
      <nav
        aria-label="Simulation scenarios"
        className="grid grid-cols-2 lg:flex gap-2"
      >
        {tabs.map(([id, title, Icon]) => (
          <button
            key={id}
            aria-pressed={tab === id}
            className={"btn px-3! " + (tab === id ? "primary" : "secondary")}
            onClick={() => setTab(id)}
          >
            <Icon />
            {title}
          </button>
        ))}
      </nav>
      {tab === "individual" ? (
        <IndividualLab />
      ) : (
        <Scenario key={tab} lab={tab} />
      )}
    </>
  );
}
const descriptions = {
  classroom:
    "Warm the room above 35 °C to start cooling, or trigger motion to switch on the lights.",
  home: "Scan a resident card to unlock the door. An unknown card triggers the alarm.",
  water:
    "Below 20% the pump starts. Above 90% it stops. Overflow warnings begin at 95%.",
};
function display(d: LabDevice) {
  if (d.value === null) return "—";
  if (d.type === "motion") return d.value ? "Motion" : "Clear";
  if (d.type === "rfid") return String(d.value);
  if (typeof d.value === "number")
    return Number(d.value.toFixed(2)) + " " + catalog[d.type].unit;
  return d.confirmed ? d.value : "Unconfirmed";
}
type Send = (body: object, state?: string) => Promise<void>;
function Scenario({ lab }: { lab: LabKey }) {
  const { data, status, error, retry } = useLab(lab);
  const [selected, select] = useState<string>(labs[lab].types[0]);
  const [busy, setBusy] = useState(false),
    [notice, setNotice] = useState(""),
    [reset, confirm] = useState(false);
  const [code, setCode] = useState("");
  const [connection, setConnection] = useState<Connection>();
  useEffect(() => {
    if (lab !== "water") return;
    const controller = new AbortController();
    const { signal } = controller;
    let pending = false;
    async function update() {
      if (pending) return;
      pending = true;
      try {
        const v = await api<Connection>(
          "lab/water/connection",
          undefined,
          "GET",
          signal,
        );
        if (!signal.aborted)
          setConnection((old) =>
            old?.available === v.available &&
            old.paired === v.paired &&
            old.controllable === v.controllable
              ? old
              : v,
          );
      } catch {
        if (!signal.aborted) setConnection(undefined);
      } finally {
        pending = false;
      }
    }
    void update();
    const t = setInterval(update, 2500);
    return () => {
      controller.abort();
      clearInterval(t);
    };
  }, [lab]);
  const active = data?.devices.find((d) => d.type === selected);
  const paused = data?.phase === "Paused",
    ready = data?.phase === "Ready";
  const send: Send = async (body, state) => {
    setBusy(true);
    setNotice("");
    try {
      const reply = await api<{ id?: string; code?: string } | undefined>(
        state ? "devices/" + active!.id + "/commands" : "lab/" + lab,
        state ? { state } : body,
      );
      setCode(reply?.code ?? "");
      if (reply?.code) {
        setNotice("Enter the pairing code in the Tinkercad extension.");
        return;
      }
      if (reply?.id && active) {
        setNotice("Waiting for acknowledgement…");
        for (let i = 0; i < 32; i++) {
          await new Promise((resolve) => setTimeout(resolve, 500));
          const { acknowledgement: a } = await api<{
            acknowledgement: null | { outcome: string; detail: string };
          }>("devices/" + active.id + "/commands/" + reply.id);
          if (a) {
            setNotice(a.outcome + " · " + a.detail);
            return;
          }
        }
        setNotice("No acknowledgement received. Execution unconfirmed.");
      } else {
        confirm(false);
        setNotice("Settings saved. Device values follow MQTT reports.");
      }
    } catch (e) {
      if (e instanceof RequestError && e.status === 401)
        window.dispatchEvent(new Event("nexus-expired"));
      else setNotice(message(e));
    } finally {
      setBusy(false);
    }
  };
  if (error) return <Failure text={error} retry={retry} />;
  if (!data) return <Pending />;
  const locked = busy || status !== "Live";
  const ext = !!data.external,
    water = data.devices.find((d) => d.type === "water"),
    age = water?.at ? Date.now() - Date.parse(water.at) : Infinity;
  const link = !connection?.available
    ? "Bridge unavailable"
    : !connection.paired
      ? "Not configured"
      : !water?.at
        ? "Waiting for Tinkercad"
        : status !== "Live" || age >= 10000
          ? "Disconnected"
          : age > 4000
            ? "Stale"
            : data.tank?.condition === "ERROR"
              ? "Sensor error"
              : "Connected";
  const current = link === "Connected" || link === "Sensor error";
  return (
    <>
      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1.8fr)_minmax(310px,1fr)] gap-5 items-start">
        <section className="panel overflow-hidden">
          <div className="p-4 flex items-center justify-between flex-wrap gap-3">
            <div>
              <div className="flex items-center gap-2 text-xs font-medium muted">
                <Radio
                  size={15}
                  className={
                    status === "Live" ? "text-positive" : "text-negative"
                  }
                />
                {status} · <span data-testid="phase">{data.phase}</span>
              </div>
              <h2 className="text-lg font-semibold mt-1">{labs[lab].title}</h2>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                disabled={locked || ext}
                className="btn primary"
                onClick={() =>
                  send({
                    action: ready ? "start" : paused ? "resume" : "pause",
                  })
                }
              >
                {ready || paused ? <Play /> : <Pause />}
                {ready ? "Start simulation" : paused ? "Resume" : "Pause"}
              </button>
              {!ready && !ext && (
                <button
                  disabled={locked}
                  className="btn secondary"
                  onClick={() => confirm(true)}
                >
                  <RotateCcw />
                  Reset
                </button>
              )}
            </div>
          </div>
          {reset && (
            <div className="border-t border-line p-4 grid gap-3">
              <p>
                Restore this scenario’s devices and restart it? History and
                saved rule definitions will be kept.
              </p>
              <div className="flex gap-2">
                <button
                  className="btn primary"
                  disabled={locked}
                  onClick={() => send({ action: "reset" })}
                >
                  Confirm reset
                </button>
                <button
                  className="btn secondary"
                  onClick={() => confirm(false)}
                >
                  Cancel
                </button>
              </div>
            </div>
          )}
          {lab === "water" && !ready && (
            <div className="border-t border-line p-4 grid gap-2 text-sm">
              <strong>Data source</strong>
              <div className="flex gap-2 flex-wrap">
                <button
                  className="btn secondary"
                  disabled={locked || paused || !ext}
                  aria-pressed={!ext}
                  onClick={() => send({ action: "source", external: false })}
                >
                  Internal Simulator
                </button>
                <button
                  className="btn secondary"
                  disabled={locked || paused || !connection?.available}
                  aria-pressed={ext}
                  onClick={() => send({ action: "source", external: true })}
                >
                  {ext ? "Pair again" : "Tinkercad"}
                </button>
              </div>
              {!connection?.available && !ext && (
                <span className="muted">Bridge unavailable</span>
              )}
              {ext && (
                <>
                  <strong>{busy ? "Connecting" : link}</strong>
                  {code && !current && (
                    <label>
                      Pairing code (private)
                      <input
                        className="w-full"
                        readOnly
                        value={code}
                        onFocus={(e) => e.target.select()}
                      />
                    </label>
                  )}
                  <span>
                    Arduino Uno · Last received{" "}
                    {water?.at ? new Date(water.at).toLocaleString() : "—"}
                  </span>
                  {current && data.tank && (
                    <div>
                      Distance {data.tank.distance ?? "—"} cm · Pump{" "}
                      {data.tank.pump} · {data.tank.condition}
                      <div className="flex gap-3">
                        {["LOW", "MEDIUM", "FULL"].map((v, i) => (
                          <span
                            key={v}
                            className={
                              data.tank?.condition === v
                                ? "font-bold"
                                : "opacity-50"
                            }
                          >
                            {data.tank?.condition === v
                              ? ["🔴", "🟡", "🟢"][i]
                              : "○"}{" "}
                            {v}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                  {link === "Connected" &&
                    (connection?.controllable && data.tank?.level != null ? (
                      <TankSlider
                        level={data.tank.level}
                        disabled={locked || paused}
                      />
                    ) : (
                      <span className="basis-full">
                        Select the ultrasonic sensor in Tinkercad and keep its
                        round target visible. Requires extension 1.1.0 or newer.
                      </span>
                    ))}
                </>
              )}
            </div>
          )}
          <LabScene
            lab={lab}
            devices={
              ext && !current
                ? data.devices.map((d) => ({
                    ...d,
                    value: null,
                    confirmed: false,
                  }))
                : data.devices
            }
            paused={paused || status !== "Live"}
            select={select}
          />
          <div className="p-4 grid gap-3">
            {paused && (
              <p className="font-medium text-accent">
                Paused · Device simulation is frozen. Heartbeats remain enabled.
              </p>
            )}
            {data.alerts.map((a) => (
              <p
                key={a}
                role="alert"
                className="text-negative font-semibold flex gap-2"
              >
                <TriangleAlert />
                {a}
              </p>
            ))}
            <p className="muted text-sm">
              {ext
                ? "Arduino controls the pump below 30% and stops it at 90%. Local pump automation is suspended."
                : descriptions[lab]}
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {labs[lab].types.map((type) => {
                const d = data.devices.find((x) => x.type === type);
                return (
                  <button
                    key={type}
                    data-testid={"device-" + type}
                    onClick={() => select(type)}
                    aria-pressed={selected === type}
                    className={
                      "text-left rounded-xl border p-3 min-w-0 " +
                      (type === selected
                        ? "border-accent bg-accent/5"
                        : "border-line hover:border-accent")
                    }
                  >
                    <span className="block text-xs muted">
                      {catalog[type].label}
                    </span>
                    <strong className="block my-1 tabular-nums wrap-anywhere">
                      {d && (!ext || current) ? display(d) : "—"}
                    </strong>
                    <span
                      className={
                        "text-xs " +
                        (d?.status === "Online"
                          ? "text-positive"
                          : d && d.status !== "Paused"
                            ? "text-negative"
                            : "muted")
                      }
                    >
                      {ext && !current ? link : (d?.status ?? "Awaiting start")}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </section>
        <aside className="grid grid-cols-1 gap-4">
          <section className="panel p-5 grid gap-4 grid-cols-1">
            <h2 className="font-semibold flex gap-2 items-center">
              <SlidersHorizontal size={18} className="text-accent" />
              Device controls
            </h2>
            <h3 className="text-lg font-medium">{catalog[selected].label}</h3>
            {!active ? (
              <p className="muted text-sm">
                Start this scenario to provision its devices and rules.
              </p>
            ) : ext ? (
              <p className="muted">
                Use the water target above or move it in Tinkercad. Arduino
                controls the pump.
              </p>
            ) : (
              <Controls
                key={active.id + active.mode}
                d={active}
                send={send}
                locked={locked || paused || ext}
              />
            )}
            {notice && (
              <p className="text-sm" role="status">
                {notice}
              </p>
            )}
          </section>
          <section className="panel p-5 grid gap-3">
            <div className="flex justify-between gap-2 flex-wrap">
              <h2 className="font-semibold flex items-center gap-2">
                <Workflow size={18} className="text-accent" />
                Automation
              </h2>
              <Link to="/automation" className="link text-sm">
                Manage rules
              </Link>
            </div>
            {!data.rules.length && (
              <p className="muted text-sm">
                {ready
                  ? "Starter rules appear when you start."
                  : "No rules for this scenario."}
              </p>
            )}
            {data.rules.map((r) => (
              <div key={r.id} className="text-sm border-t border-line pt-3">
                <p>{r.name.replace(labs[lab].title + " · ", "")}</p>
                <p
                  className={
                    "mt-1 flex gap-2 items-center text-xs " +
                    (r.active ? "text-positive" : "muted")
                  }
                >
                  <CheckCircle2 size={14} />
                  {!r.enabled
                    ? "Disabled"
                    : paused
                      ? "Paused"
                      : r.active
                        ? "Matched"
                        : "Enabled"}
                  {r.last && " · " + r.last}
                </p>
              </div>
            ))}
          </section>
        </aside>
      </div>
      <Console data={data.events} devices={data.devices} />
    </>
  );
}
function Controls({
  d,
  send,
  locked,
}: {
  d: LabDevice;
  send: Send;
  locked: boolean;
}) {
  const [value, setValue] = useState<number>();
  const [tag, setTag] = useState("RESIDENT-01");
  const range = labRanges[d.type],
    states = catalog[d.type].states;
  const manual = (v: number) =>
    send({ action: "mode", deviceId: d.id, mode: "Manual", value: v });
  const mode = (mode: string) => send({ action: "mode", deviceId: d.id, mode });
  const online = d.status === "Online";
  const slider =
    value ?? (typeof d.value === "number" ? Math.round(d.value) : range?.[0]);
  return (
    <fieldset disabled={locked} className="grid grid-cols-1 gap-4 text-sm">
      <div className="flex items-center gap-2 flex-wrap">
        <b className="text-2xl tabular-nums wrap-anywhere">{display(d)}</b>
        <span className="muted">
          {d.status} · {d.mode}
        </span>
      </div>
      {d.at && (
        <p className="muted text-xs">
          Last report · {new Date(d.at).toLocaleTimeString()}
        </p>
      )}
      {range && (
        <div className="grid gap-3">
          <label>
            Manual value · {slider} {catalog[d.type].unit}
            <input
              type="range"
              min={range[0]}
              max={range[1]}
              value={slider}
              className="w-full accent-blue-600"
              onChange={(e) => setValue(e.target.valueAsNumber)}
            />
          </label>
          <button
            className="btn primary"
            disabled={value === undefined && d.value === null}
            onClick={() => manual(slider)}
          >
            Apply manual value
          </button>
        </div>
      )}
      {d.type === "motion" && (
        <div className="flex gap-2 flex-wrap">
          <button className="btn primary" onClick={() => manual(1)}>
            Detect motion
          </button>
          <button className="btn secondary" onClick={() => manual(0)}>
            Clear motion
          </button>
        </div>
      )}
      {d.type === "rfid" && (
        <>
          <div className="rounded-xl p-4 bg-gradient-to-br from-blue-700 to-teal-700 text-white grid gap-4">
            <Radio />
            <span className="text-xs tracking-widest">NEXUS ACCESS</span>
            <b className="wrap-anywhere">{tag || "Enter a card ID"}</b>
          </div>
          <div className="flex flex-wrap gap-2">
            {["RESIDENT-01", "VISITOR-02"].map((id) => (
              <button
                className="btn secondary"
                key={id}
                onClick={() => setTag(id)}
              >
                {id.split("-")[0]}
              </button>
            ))}
          </div>
          <label>
            RFID card ID
            <input
              className="w-full"
              value={tag}
              maxLength={64}
              onChange={(e) => setTag(e.target.value)}
            />
          </label>
          <button
            className="btn primary"
            disabled={!online || !/^[-\w]{1,64}$/.test(tag)}
            onClick={() => send({ action: "scan", tag })}
          >
            Scan card
          </button>
          <button className="btn secondary" onClick={() => mode("Manual")}>
            Manual scans only
          </button>
        </>
      )}
      {states && (
        <div className="grid grid-cols-2 gap-2">
          {states.map((state) => (
            <button
              key={state}
              className={
                "btn " +
                (d.confirmed && d.value === state ? "primary" : "secondary")
              }
              disabled={!online}
              onClick={() => send({}, state)}
            >
              {state}
            </button>
          ))}
        </div>
      )}
      {d.command && (
        <p data-testid="ack" className="text-xs muted">
          Last command · {d.command}
        </p>
      )}
      <button
        className="btn secondary"
        onClick={() => {
          setValue(undefined);
          void mode("Automatic");
        }}
      >
        Automatic mode
      </button>
      <div className="border-t border-line pt-3 grid gap-2">
        <p className="muted text-xs">
          Fault injection · Automatic mode restores connectivity
        </p>
        <div className="flex gap-2 flex-wrap">
          {["Device Failure", "Network Failure"].map((m) => (
            <button
              key={m}
              className="btn secondary text-negative!"
              onClick={() => mode(m)}
            >
              {m}
            </button>
          ))}
        </div>
      </div>
    </fieldset>
  );
}
function Console({
  data,
  devices,
}: {
  data: import("@nexus/shared").LabEvent[];
  devices: LabDevice[];
}) {
  const [filter, setFilter] = useState("");
  const rows = data.filter(
    (e) =>
      e.topic.endsWith(filter) ||
      (filter === "telemetry" && e.topic.endsWith("/tank/sample")),
  );
  return (
    <section className="panel overflow-hidden">
      <header className="flex gap-3 items-center justify-between flex-wrap px-5 py-3">
        <h2 className="font-semibold flex gap-2 items-center">
          <Terminal size={19} />
          MQTT event console
        </h2>
        <select
          aria-label="MQTT channel"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        >
          <option value="">All channels</option>
          {["telemetry", "status", "command", "ack"].map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
      </header>
      <div
        className="bg-[#0a192d] text-slate-200 p-4 font-mono text-xs max-h-60 overflow-auto"
        tabIndex={0}
        data-testid="console"
      >
        {!rows.length && <p>Waiting for MQTT messages…</p>}
        {rows.map((e) => (
          <details key={e.id} className="py-1">
            <summary className="cursor-pointer">
              <time className="text-slate-400">
                {new Date(e.at).toLocaleTimeString()}
              </time>{" "}
              <span className="text-teal-300">{e.topic.split("/").pop()}</span>{" "}
              ·{" "}
              {e.topic.endsWith("/tank/sample")
                ? "water"
                : devices.find((d) => e.topic.includes(d.id))?.type}{" "}
              · {e.message}
            </summary>
            <p className="text-slate-400 wrap-anywhere">
              {e.topic} · {e.id}
            </p>
          </details>
        ))}
      </div>
    </section>
  );
}
