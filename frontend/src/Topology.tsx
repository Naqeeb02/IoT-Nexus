import { useRef, useState } from "react";
import { Link } from "react-router";
import { useMonitor } from "./monitor";
import { useHealth } from "./Operations";
import { Heading, Pending, Failure } from "./ui";

type Node = {
  id: string;
  title: string;
  info: string;
  status: string;
  x: number;
  y: number;
  recent: boolean;
};
const origin = { x: 0, y: 0, z: 1 };
export default function Topology() {
  const { data, status, now, error, retry } = useMonitor(),
    health = useHealth();
  const [view, move] = useState(origin),
    [selected, select] = useState("gateway");
  const drag = useRef<{ x: number; y: number } | null>(null);
  if (error && !data) return <Failure text={error} retry={retry} />;
  if (!data) return <Pending />;
  const recent = (at: string | null) =>
    !!at &&
    status === "Live" &&
    now >= Date.parse(at) &&
    now - Date.parse(at) < 3200;
  const available = (key: string) =>
    health?.[key] == null ? "Unknown" : health[key] ? "Online" : "Offline";
  const devices: Node[] = data.devices.map((d, i) => ({
    id: d.id,
    title: d.name,
    status: d.status,
    x: 24,
    y: 30 + i * 86,
    info: [
      "Virtual " + d.kind.toLowerCase(),
      d.type,
      d.location.name,
      d.key,
      "Last contact " +
        (d.lastSeen ? new Date(d.lastSeen).toLocaleString() : "unknown"),
      "Last reported " + (d.value ?? "N/A") + " " + d.unit,
    ].join(" · "),
    recent:
      recent(d.lastSeen) ||
      recent(d.at) ||
      data.activity.some((e) => e.deviceId === d.id && recent(e.at)),
  }));
  const flow = devices.some((d) => d.recent);
  const services: Node[] = [
    {
      id: "gateway",
      title: "Logical gateway",
      info: "Logical grouping of virtual devices in the simulator. Status reflects the simulator service.",
      status: available("simulator"),
      x: 254,
      y: 163,
      recent: flow,
    },
    {
      id: "mqtt",
      title: "Mosquitto",
      info: "Local broker · API client connection",
      status: available("mqtt"),
      x: 480,
      y: 163,
      recent: flow,
    },
    {
      id: "api",
      title: "Backend",
      info: "Express · MQTT ingestion and Socket.IO",
      status: available("api"),
      x: 706,
      y: 163,
      recent: flow,
    },
    {
      id: "db",
      title: "PostgreSQL",
      info: "Local database · API readiness probe",
      status: available("database"),
      x: 706,
      y: 38,
      recent: flow,
    },
    {
      id: "web",
      title: "Dashboard",
      info: "Authenticated Socket.IO monitoring feed",
      status,
      x: 706,
      y: 305,
      recent: flow,
    },
  ];
  const nodes = [...services, ...devices],
    detail = nodes.find((n) => n.id === selected) ?? services[0];
  function zoom(delta: number) {
    move((v) => ({ ...v, z: Math.min(2, Math.max(0.35, v.z + delta)) }));
  }
  function focus(n: Node) {
    select(n.id);
    move((v) => ({ ...v, x: 20 - n.x * v.z, y: 100 - n.y * v.z }));
  }
  const edges = [
    ...devices.map((d) => [d, services[0]]),
    [services[0], services[1]],
    [services[1], services[2]],
    [services[2], services[3]],
    [services[2], services[4]],
  ];
  return (
    <>
      <Heading
        title="Network topology"
        description={
          "Logical connections · " +
          status +
          (status !== "Live" ? " · last known device states" : "")
        }
      />
      <section className="panel p-4 grid gap-4 grid-cols-1">
        <div className="flex flex-wrap gap-2">
          <button
            className="btn secondary"
            onClick={() => zoom(-0.15)}
            aria-label="Zoom out"
          >
            −
          </button>
          <button
            className="btn secondary"
            onClick={() => zoom(0.15)}
            aria-label="Zoom in"
          >
            +
          </button>
          <button
            className="btn secondary"
            onClick={() => {
              move(origin);
              select("gateway");
            }}
          >
            Reset view
          </button>
          <select
            className="max-w-full"
            aria-label="Locate node"
            value={detail.id}
            onChange={(e) => focus(nodes.find((n) => n.id === e.target.value)!)}
          >
            {nodes.map((n) => (
              <option key={n.id} value={n.id}>
                {n.title} · {n.status}
              </option>
            ))}
          </select>
        </div>
        <p className="muted text-sm">
          Drag or use arrow keys to pan. Teal paths indicate recent reports or
          acknowledgements on the logical route. Health refreshes every 10
          seconds.
        </p>
        <div
          tabIndex={0}
          role="group"
          aria-label="Network map"
          className="relative overflow-hidden rounded-xl border border-line h-[430px] touch-none cursor-grab"
          onKeyDown={(e) => {
            const delta: Record<string, number[]> = {
              ArrowLeft: [50, 0],
              ArrowRight: [-50, 0],
              ArrowUp: [0, 50],
              ArrowDown: [0, -50],
            };
            const d = delta[e.key];
            if (d) {
              e.preventDefault();
              move((v) => ({ ...v, x: v.x + d[0], y: v.y + d[1] }));
            }
          }}
          onPointerDown={(e) => {
            if ((e.target as Element).closest("button")) return;
            drag.current = { x: e.clientX - view.x, y: e.clientY - view.y };
            e.currentTarget.setPointerCapture(e.pointerId);
          }}
          onPointerMove={(e) => {
            if (drag.current)
              move({
                ...view,
                x: e.clientX - drag.current.x,
                y: e.clientY - drag.current.y,
              });
          }}
          onLostPointerCapture={() => {
            drag.current = null;
          }}
        >
          <div
            className="absolute origin-top-left"
            style={{
              transform:
                "translate(" +
                view.x +
                "px," +
                view.y +
                "px) scale(" +
                view.z +
                ")",
            }}
          >
            <svg
              width="900"
              height={Math.max(420, devices.length * 86 + 80)}
              aria-hidden
            >
              {edges.map(([a, b]) => (
                <line
                  key={a.id + b.id}
                  x1={a.x + 86}
                  y1={a.y + 32}
                  x2={b.x + 86}
                  y2={b.y + 32}
                  stroke={a.recent ? "#0db39e" : "#8799ab"}
                  strokeWidth={a.recent ? 4 : 1.5}
                  strokeDasharray={a.recent ? "7 4" : undefined}
                  className={a.recent ? "motion-safe:animate-pulse" : ""}
                />
              ))}
            </svg>
            {nodes.map((n) => (
              <button
                key={n.id}
                aria-pressed={detail.id === n.id}
                onClick={() => select(n.id)}
                style={{ left: n.x, top: n.y }}
                className={
                  "panel absolute w-[172px] h-16 px-3 text-sm text-left " +
                  (detail.id === n.id ? "ring-2 ring-blue-500" : "")
                }
              >
                <strong className="block truncate">{n.title}</strong>
                <span
                  className={
                    ["Online", "Live"].includes(n.status)
                      ? "text-positive"
                      : ["Offline", "Malfunctioning"].includes(n.status)
                        ? "text-negative"
                        : "muted"
                  }
                >
                  {n.status}
                </span>
              </button>
            ))}
          </div>
        </div>
        {!devices.length && <p>No devices registered.</p>}
        <div aria-live="polite">
          <h2 className="font-semibold">
            {detail.title} · {detail.status}
          </h2>
          <p className="muted text-sm">{detail.info}</p>
          {devices.some((n) => n.id === detail.id) && (
            <Link className="link" to={"/devices/" + detail.id}>
              Inspect device
            </Link>
          )}
        </div>
      </section>
      <section className="panel p-5 grid gap-2">
        <h2 className="font-semibold">Recent message activity</h2>
        {!data.activity.length && <p>No messages recorded.</p>}
        {data.activity.map((a, i) => (
          <button
            key={i}
            className="text-left text-sm border-t border-line pt-2"
            onClick={() =>
              focus(devices.find((d) => d.id === a.deviceId) ?? services[0])
            }
          >
            {new Date(a.at).toLocaleString()} · {a.name} · {a.text}
          </button>
        ))}
      </section>
    </>
  );
}
