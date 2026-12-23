import { useEffect, useState } from "react";
import {
  LineChart,
  Line,
  ResponsiveContainer,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from "recharts";
import {
  catalog,
  chartLimit,
  type Point,
  type LiveDevice,
} from "@nexus/shared";
import { Link } from "react-router";
import { api, message, RequestError } from "./api";
import { stale } from "./monitor";

const time = (at: string) => new Date(at).toLocaleString();
export function Feed({ status }: { status: string }) {
  return (
    <span
      role="status"
      className={
        "inline-flex items-center gap-2 text-sm font-medium " +
        (status === "Live" ? "text-positive" : "text-negative")
      }
    >
      <span className="size-2 rounded-full bg-current" />
      {status}
      {status !== "Live" ? " · last known data" : ""}
    </span>
  );
}
export function Value({ d, now }: { d: LiveDevice; now: number }) {
  return (
    <div className="text-sm text-right wrap-anywhere min-w-0">
      <strong className="tabular-nums">
        {d.value === null
          ? d.type === "rfid"
            ? "No scan"
            : "No data"
          : String(d.value) + " " + d.unit}
      </strong>
      {stale(d, now) && <span className="text-negative ml-2">Stale</span>}
      {d.at && (
        <time className="block text-xs muted" dateTime={d.at}>
          {time(d.at)}
        </time>
      )}
    </div>
  );
}
export function Status({ d }: { d: LiveDevice }) {
  return (
    <span
      className={
        "inline-flex items-center gap-1.5 text-xs font-semibold " +
        (d.status === "Online"
          ? "text-positive"
          : d.status === "Malfunctioning"
            ? "text-negative"
            : "muted")
      }
    >
      <span className="size-2 rounded-full bg-current" />
      {d.status}
    </span>
  );
}
export function DeviceRows({
  devices,
  now,
}: {
  devices: LiveDevice[];
  now: number;
}) {
  return (
    <section className="panel">
      <header className="px-5 py-4 flex justify-between items-center border-b border-line">
        <h2 className="font-semibold">Live devices</h2>
        <Link className="link" to="/devices">
          Manage
        </Link>
      </header>
      <div className="max-h-96 overflow-auto divide-y divide-line">
        {!devices.length && (
          <p className="muted p-5">No devices assigned yet.</p>
        )}
        {devices.map((d) => (
          <Link
            key={d.id}
            to={"/devices/" + d.id}
            className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 hover:bg-accent/5"
          >
            <div className="min-w-0 wrap-anywhere">
              <h3 className="font-medium text-sm">{d.name}</h3>
              <Status d={d} />{" "}
              <span className="muted text-xs">
                {d.location.name} · {d.type ? catalog[d.type]?.label : d.kind}
              </span>
            </div>
            <Value d={d} now={now} />
          </Link>
        ))}
      </div>
    </section>
  );
}

type History = { unit: string; points: Point[]; truncated: boolean };
const windows = {
  "15m": "15 minutes",
  "1h": "1 hour",
  "24h": "24 hours",
  "7d": "7 days",
  "30d": "30 days",
};
const seconds = {
  "15m": 900,
  "1h": 3600,
  "24h": 86400,
  "7d": 604800,
  "30d": 2592000,
};
type WindowKey = keyof typeof windows;
export function Trend({
  devices,
  title,
  epoch,
  now,
}: {
  devices: LiveDevice[];
  title: string;
  epoch: number;
  now: number;
}) {
  const [selected, select] = useState("");
  const [range, setRange] = useState<WindowKey>("1h");
  const [end, setEnd] = useState("");
  const [history, setHistory] = useState<History>();
  const [error, setError] = useState("");
  const [attempt, retry] = useState(0);
  const d = devices.find((d) => d.id === selected) ?? devices[0];
  const id = d?.id,
    at = d?.at,
    value = d?.value;
  useEffect(() => {
    setHistory(undefined);
    setError("");
    if (!id) return;
    let active = true;
    const query = new URLSearchParams({ range });
    if (end) {
      const date = new Date(end);
      if (!Number.isFinite(date.getTime()) || date.getFullYear() > 9999) {
        setError("Choose a valid end date.");
        return;
      }
      query.set("end", date.toISOString());
    }
    const controller = new AbortController();
    api<History>(
      "devices/" + id + "/history?" + query,
      undefined,
      "GET",
      controller.signal,
    )
      .then((result) => {
        if (active) setHistory(result);
      })
      .catch((err) => {
        if (!active) return;
        if (err instanceof RequestError && err.status === 401)
          window.dispatchEvent(new Event("nexus-expired"));
        else setError(message(err));
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [id, range, end, epoch, attempt]);
  const ready = !!history;
  useEffect(() => {
    if (!ready || end || !at || typeof value !== "number") return;
    setHistory((old) => {
      if (!old || old.points.some((p) => p.at === at)) return old;
      const points = [...old.points, { at, value }].sort((a, b) =>
        a.at.localeCompare(b.at),
      );
      return {
        ...old,
        truncated: old.truncated || points.length > chartLimit,
        points: points.slice(-chartLimit),
      };
    });
  }, [at, value, ready, end]);
  const cutoff = (end ? Date.parse(end) : now) - seconds[range] * 1000;
  const points =
    history?.points
      .filter((p) => Date.parse(p.at) >= cutoff)
      .map((p) => ({ ...p, x: Date.parse(p.at) })) ?? [];
  const color = d?.type === "humidity" ? "var(--positive)" : "var(--accent)";
  return (
    <section
      className="panel p-5 grid grid-cols-1 gap-4 content-start"
      aria-label={title + " history"}
    >
      <header className="flex justify-between flex-wrap items-center gap-2">
        <h2 className="font-semibold">{title}</h2>
        {d && <Value d={d} now={now} />}
      </header>
      {!d ? (
        <p className="muted text-sm py-10 text-center">
          No {title.toLowerCase()} sensor assigned.
        </p>
      ) : (
        <>
          <div className="flex flex-wrap gap-2">
            <select
              className="flex-1 min-w-0 w-full max-w-full"
              aria-label={title + " sensor"}
              value={d.id}
              onChange={(e) => select(e.target.value)}
            >
              {devices.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name} · {x.key}
                </option>
              ))}
            </select>
            <select
              className="w-auto!"
              aria-label={title + " time range"}
              value={range}
              onChange={(e) => setRange(e.target.value as WindowKey)}
            >
              {Object.entries(windows).map(([v, label]) => (
                <option key={v} value={v}>
                  {label}
                </option>
              ))}
            </select>
          </div>
          <div className="flex flex-wrap gap-2 items-center text-xs muted">
            <label className="flex items-center flex-wrap gap-2">
              End time
              <input
                type="datetime-local"
                className="min-w-0 w-full max-w-full"
                value={end}
                onChange={(e) => setEnd(e.target.value)}
              />
            </label>
            {end ? (
              <button className="link" onClick={() => setEnd("")}>
                Return to live
              </button>
            ) : (
              <span>Now</span>
            )}
          </div>
          {error ? (
            <p role="alert">
              {error}{" "}
              <button className="link" onClick={() => retry((n) => n + 1)}>
                Retry
              </button>
            </p>
          ) : !history ? (
            <p className="muted">Loading history…</p>
          ) : !points.length ? (
            <p className="muted py-10 text-center text-sm">
              No readings in this period.
            </p>
          ) : (
            <>
              <div className="h-48 min-w-0" data-points={points.length}>
                <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                  <LineChart
                    data={points}
                    margin={{ top: 10, right: 18, bottom: 2, left: 0 }}
                  >
                    <CartesianGrid
                      vertical={false}
                      stroke="var(--line)"
                      strokeDasharray="4 4"
                    />
                    <XAxis
                      type="number"
                      dataKey="x"
                      domain={["dataMin", "dataMax"]}
                      tickFormatter={(x) =>
                        points[points.length - 1].x - points[0].x > 86400000
                          ? new Date(x).toLocaleDateString()
                          : new Date(x).toLocaleTimeString()
                      }
                      minTickGap={30}
                      fontSize={11}
                      stroke="var(--muted)"
                    />
                    <YAxis
                      domain={["auto", "auto"]}
                      width={55}
                      fontSize={11}
                      stroke="var(--muted)"
                      tickFormatter={(v) => Number(v.toFixed(3)).toString()}
                    />
                    <Tooltip
                      labelFormatter={(x) =>
                        new Date(Number(x)).toLocaleString()
                      }
                      contentStyle={{
                        background: "var(--surface)",
                        borderColor: "var(--line)",
                        borderRadius: 10,
                      }}
                    />
                    <Line
                      dataKey="value"
                      name={title}
                      unit={" " + history.unit}
                      stroke={color}
                      strokeWidth={2.5}
                      isAnimationActive={false}
                      dot={points.length < 15}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
              <p className="muted text-xs">
                {history.truncated ? "Latest " : ""}
                {points.length} readings · {history.unit} · {time(points[0].at)}{" "}
                – {time(points[points.length - 1].at)}
              </p>
            </>
          )}
        </>
      )}
    </section>
  );
}
