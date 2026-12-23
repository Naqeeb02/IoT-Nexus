import { useState, type ReactNode } from "react";
import {
  ResponsiveContainer,
  LineChart,
  Line,
  BarChart,
  Bar,
  PieChart,
  Pie,
  CartesianGrid,
  Legend,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { catalog } from "@nexus/shared";
import { useData } from "./api";
import { Heading, Pending, Failure } from "./ui";
import { Pager } from "./Operations";

type Row = Record<string, string | number | null>;
type Item = {
  id: string;
  name: string;
  key: string;
  location: string;
  locationId: string;
  scenario: string;
  type: string;
  kind: string;
};
type Summary = {
  devices: Row[];
  stats: Row[];
  trend: Row[];
  executions: Row[];
  bucket: number;
  kpis: Record<string, number | null>;
};
const colors = [
  "#347cf5",
  "#0db39e",
  "#ed9250",
  "#9674eb",
  "#d65077",
  "#8394ad",
  "#32a5ce",
];
const reports = {
  summary: "Analytics summary",
  readings: "Sensor reading history",
  inventory: "Device inventory and status",
  uptime: "Uptime and downtime",
  alerts: "Incident history",
  automation: "Automation history",
};
const tooltip = (
  <Tooltip
    contentStyle={{
      background: "var(--surface)",
      borderRadius: 10,
      color: "var(--ink)",
    }}
  />
);
const fmt = (v: Row[string]) =>
  typeof v === "number"
    ? v.toLocaleString(undefined, { maximumFractionDigits: 6 })
    : (v ?? "N/A");
const range = (hours = 24, end = Date.now()) => ({
  start: new Date(end - hours * 3600000).toISOString(),
  end: new Date(end).toISOString(),
});
function Table({ rows }: { rows: Row[] }) {
  if (!rows.length) return <p className="muted">No matching records.</p>;
  const keys = [...new Set(rows.flatMap((row) => Object.keys(row)))];
  return (
    <div className="overflow-auto max-h-96">
      <table className="w-full whitespace-nowrap text-left text-sm">
        <thead className="sticky top-0 bg-surface">
          <tr>
            {keys.map((k) => (
              <th className="p-3" key={k}>
                {k}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className="border-t border-line">
              {keys.map((k) => (
                <td className="p-3" key={k}>
                  {fmt(r[k])}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
function Panel({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="panel min-w-0 p-5 grid gap-4 content-start grid-cols-1 [&_.recharts-responsive-container]:overflow-clip">
      <h2 className="font-semibold">{title}</h2>
      {children}
    </section>
  );
}
function Share({
  title,
  keys,
  k,
}: {
  title: string;
  keys: string[];
  k: Summary["kpis"];
}) {
  const rows = keys
    .map((name, i) => ({ name, value: k[name], fill: colors[i] }))
    .filter((r) => r.value);
  return (
    <Panel title={title}>
      {rows.length ? (
        <ResponsiveContainer width="100%" height={275}>
          <PieChart>
            <Pie
              data={rows}
              dataKey="value"
              innerRadius="48%"
              outerRadius="76%"
            />
            {tooltip}
            <Legend />
          </PieChart>
        </ResponsiveContainer>
      ) : (
        <p>No matching records.</p>
      )}
    </Panel>
  );
}
function Results({
  s,
  zone,
  start,
  end,
}: {
  s: Summary;
  zone?: string;
  start: string;
  end: string;
}) {
  const [selected, choose] = useState("");
  const labels = [
    ...new Set(
      s.stats
        .filter((r) => r.average != null)
        .map((r) => r.type + " · " + r.unit),
    ),
  ];
  const metric = labels.includes(selected) ? selected : labels[0];
  const sensors = s.stats.filter((r) => r.type + " · " + r.unit === metric);
  const date = new Intl.DateTimeFormat(undefined, {
    timeZone: zone,
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    timeZoneName: "short",
  });
  const buckets: Row[] = Array.from(
    {
      length: Math.ceil(
        (Date.parse(end) - Date.parse(start)) / (s.bucket * 1000),
      ),
    },
    (_, i) => ({
      at: date.format(Date.parse(start) + i * s.bucket * 1000),
      messages: 0,
      success: 0,
      failure: 0,
    }),
  );
  const index = (row: Row) =>
    buckets[
      Math.floor(
        (Date.parse(String(row.at)) - Date.parse(start)) / (s.bucket * 1000),
      )
    ];
  for (const r of s.trend) {
    const b = index(r);
    if (!b) continue;
    b.messages = Number(b.messages) + Number(r.count);
    if (r.average != null) b[String(r.id)] = r.average;
  }
  for (const r of s.executions) {
    const b = index(r);
    if (b) {
      b.success = r.success;
      b.failure = r.failure;
    }
  }
  const grid = <CartesianGrid strokeDasharray="3 4" opacity={0.25} />;
  const axis = <XAxis dataKey="at" tick={{ fontSize: 10 }} minTickGap={36} />;
  const k = s.kpis;
  return (
    <>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {Object.entries({
          Registered: k.devices,
          Online: k.Online,
          Offline: k.Offline,
          Malfunctioning: k.Malfunctioning,
          Readings: k.numericAndBooleanReadings,
          Events: k.events,
          Observations: k.readings,
          Active: k.Active,
          Acknowledged: k.Acknowledged,
          Resolved: k.Resolved,
          Successful: k.success,
          Failed: k.failure,
          Pending: k.pending,
          Skipped: k.skipped,
          "Success (%)": k.successPct,
        }).map(([name, value]) => (
          <article key={name} className="panel p-4">
            <p className="text-sm muted">{name}</p>
            <strong className="block text-2xl mt-2 tabular-nums">
              {fmt(value)}
            </strong>
          </article>
        ))}
      </div>
      {!s.devices.length ? (
        <p className="panel p-5">No registered devices match this selection.</p>
      ) : (
        <>
          <Panel title="Historical sensor comparison">
            {metric ? (
              <>
                <select
                  aria-label="Compatible sensor series"
                  value={metric}
                  onChange={(e) => choose(e.target.value)}
                >
                  {labels.map((label) => (
                    <option key={label}>{label}</option>
                  ))}
                </select>
                <ResponsiveContainer width="100%" height={315}>
                  <LineChart data={buckets}>
                    {grid}
                    {axis}
                    <YAxis width={55} />
                    {tooltip}
                    <Legend />
                    {sensors.map((r, i) => (
                      <Line
                        key={String(r.id)}
                        dataKey={String(r.id)}
                        name={r.name + " (" + r.unit + ")"}
                        stroke={colors[i % colors.length]}
                        strokeWidth={2}
                        dot={{ r: 2 }}
                        connectNulls={false}
                      />
                    ))}
                  </LineChart>
                </ResponsiveContainer>
              </>
            ) : (
              <p>No numeric readings in this range.</p>
            )}
            <p className="muted text-sm">
              Mean per {s.bucket} seconds. Gaps indicate missing readings. Times
              in {date.resolvedOptions().timeZone}.
            </p>
          </Panel>
          <div className="grid gap-5 xl:grid-cols-2">
            <Share
              title="Status at period end"
              k={k}
              keys={[
                "Online",
                "Offline",
                "Malfunctioning",
                "Stopped",
                "Paused",
                "Unconnected",
                "Unknown",
              ]}
            />
            <Share
              title="Incident severity"
              k={k}
              keys={["INFO", "WARNING", "CRITICAL"]}
            />
            <Panel title="Device activity · observations and acknowledgements">
              {s.trend.length ? (
                <ResponsiveContainer width="100%" height={265}>
                  <BarChart data={buckets}>
                    {grid}
                    {axis}
                    <YAxis allowDecimals={false} />
                    {tooltip}
                    <Legend />
                    <Bar dataKey="messages" fill={colors[0]} />
                  </BarChart>
                </ResponsiveContainer>
              ) : (
                <p>No recorded activity.</p>
              )}
            </Panel>
            <Panel title="Completed automation executions">
              {s.executions.length ? (
                <ResponsiveContainer width="100%" height={265}>
                  <BarChart data={buckets}>
                    {grid}
                    {axis}
                    <YAxis allowDecimals={false} />
                    {tooltip}
                    <Legend />
                    <Bar dataKey="success" fill={colors[1]} />
                    <Bar dataKey="failure" fill={colors[4]} />
                  </BarChart>
                </ResponsiveContainer>
              ) : (
                <p>No executions.</p>
              )}
            </Panel>
          </div>
          <Panel title="Device uptime">
            {s.devices.some((d) => d.uptimePct != null) ? (
              <ResponsiveContainer width="100%" height={270}>
                <BarChart data={s.devices}>
                  {grid}
                  <XAxis dataKey="key" />
                  <YAxis domain={[0, 100]} unit="%" />
                  {tooltip}
                  <Legend />
                  <Bar
                    dataKey="uptimePct"
                    name="Uptime"
                    unit="%"
                    fill={colors[1]}
                  />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <p>No monitored intervals.</p>
            )}
            <p className="muted text-sm">
              Durations in seconds. Downtime includes malfunctions. Paused,
              stopped and unknown time is excluded.{" "}
              {s.devices.some((d) => Number(d.unknownSec) > 0) &&
                "Coverage is incomplete. Earlier history or heartbeat evidence is missing."}
            </p>
            <Table rows={s.devices} />
          </Panel>
          <Panel title="Sensor statistics">
            <p className="text-sm muted">
              Current is the latest observation in range. Event counts show
              distinct RFID tags or motion detections. Tables use UTC. Sensors
              without observations have no statistics.
            </p>
            <Table rows={s.stats} />
          </Panel>
        </>
      )}
    </>
  );
}
function Preview({ query }: { query: string }) {
  const [page, set] = useState(1);
  const { data, error, retry } = useData<{ rows: Row[]; more: boolean }>(
    "analytics/preview?" + query + "&page=" + page,
  );
  return error ? (
    <Failure text={error} retry={retry} />
  ) : !data ? (
    <Pending />
  ) : (
    <>
      <Table rows={data.rows} />
      <Pager page={page} more={data.more} set={set} />
    </>
  );
}
function Exports({ query }: { query: string }) {
  const [report, pick] = useState("summary"),
    [notice, tell] = useState(""),
    [busy, wait] = useState(false),
    [show, preview] = useState(false);
  const selection = query + "&report=" + report;
  async function download(format: string) {
    wait(true);
    tell("Preparing " + format.toUpperCase() + "…");
    try {
      const response = await fetch(
        "/api/v1/analytics/" + format + "?" + selection,
        { signal: AbortSignal.timeout(180000) },
      );
      if (!response.ok)
        throw Error(
          (await response.json()).error?.message ?? "Export unavailable.",
        );
      const url = URL.createObjectURL(await response.blob());
      const a = document.createElement("a");
      a.href = url;
      a.download = "nexus-" + report + "." + format;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
      tell("Download requested for " + a.download);
    } catch (e) {
      tell(e instanceof Error ? e.message : "Download failed.");
    } finally {
      wait(false);
    }
  }
  return (
    <Panel title="Reports">
      <div className="flex flex-wrap gap-3">
        <select
          className="w-full sm:max-w-xs"
          aria-label="Report type"
          value={report}
          disabled={busy}
          onChange={(e) => {
            pick(e.target.value);
            tell("");
          }}
        >
          {Object.entries(reports).map(([v, name]) => (
            <option key={v} value={v}>
              {name}
            </option>
          ))}
        </select>
        <button className="btn secondary" onClick={() => preview(!show)}>
          {show ? "Hide preview" : "Preview"}
        </button>
        {["csv", "pdf"].map((format) => (
          <button
            className="btn primary"
            disabled={busy}
            key={format}
            onClick={() => download(format)}
          >
            Download {format.toUpperCase()}
          </button>
        ))}
      </div>
      <p className="muted text-sm">
        PDF includes overview and up to 25 selected detail rows. CSV includes
        the full selection. Each request reads a new database snapshot.
      </p>
      <p role="status">{notice}</p>
      {show && <Preview key={selection} query={selection} />}
    </Panel>
  );
}
export default function Analytics() {
  const options = useData<Item[]>("analytics/options"),
    prefs = useData<{ timeZone?: string }>("preferences");
  const [applied, apply] = useState<Record<string, string>>(() => range()),
    [preset, select] = useState("24"),
    [problem, warn] = useState("");
  const query = new URLSearchParams(applied).toString();
  const { data, error, retry } = useData<Summary>(
    "analytics/dashboard?" + query,
  );
  const items = options.data ?? [];
  const fields: Record<string, Map<string, string>> = {
    device: new Map(items.map((d) => [d.id, d.name + " · " + d.key])),
    type: new Map(
      items
        .filter((d) => d.type)
        .map((d) => [d.type, catalog[d.type]?.label ?? d.type]),
    ),
    location: new Map(items.map((d) => [d.locationId, d.location])),
    sensor: new Map(
      items
        .filter((d) => d.kind === "SENSOR" && d.type)
        .map((d) => [d.type, catalog[d.type]?.label ?? d.type]),
    ),
    severity: new Map([
      ["INFO", "Information"],
      ["WARNING", "Warning"],
      ["CRITICAL", "Critical"],
    ]),
    scenario: new Map(items.map((d) => [d.scenario, d.scenario])),
  };
  return (
    <>
      <Heading
        title="Analytics & reports"
        description="My registered devices · persisted MQTT observations, incidents and executions"
      />
      {options.error && <Failure text={options.error} retry={options.retry} />}
      <form
        className="panel p-5 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4"
        onSubmit={(e) => {
          e.preventDefault();
          const values = new FormData(e.currentTarget);
          const from = Date.parse(String(values.get("from"))),
            to = Date.parse(String(values.get("to")));
          if (preset === "custom" && (!(from < to) || to > Date.now()))
            return warn("Choose a valid range ending no later than now.");
          const next: Record<string, string> =
            preset === "custom"
              ? {
                  start: new Date(from).toISOString(),
                  end: new Date(to).toISOString(),
                }
              : range(Number(preset));
          for (const key of Object.keys(fields))
            if (values.get(key)) next[key] = String(values.get(key));
          warn("");
          apply(next);
        }}
        onReset={() => {
          select("24");
          warn("");
          apply(range());
        }}
      >
        {Object.entries(fields).map(([key, list]) => (
          <label key={key} className="capitalize text-sm min-w-0">
            {key === "type"
              ? "Device type"
              : key === "sensor"
                ? "Sensor type"
                : key}
            <select
              className="w-full block mt-1.5"
              name={key}
              disabled={!options.data}
            >
              <option value="">All</option>
              {[...list].map(([v, n]) => (
                <option key={v} value={v}>
                  {n}
                </option>
              ))}
            </select>
          </label>
        ))}
        <label className="text-sm">
          Reporting period
          <select
            className="w-full block mt-1.5"
            value={preset}
            onChange={(e) => select(e.target.value)}
          >
            {Object.entries({
              "1": "Last hour",
              "24": "Last 24 hours",
              "168": "Last 7 days",
              "720": "Last 30 days",
              custom: "Custom",
            }).map(([v, n]) => (
              <option key={v} value={v}>
                {n}
              </option>
            ))}
          </select>
        </label>
        {preset === "custom" &&
          ["from", "to"].map((k) => (
            <label key={k}>
              {k} · computer local time
              <input required name={k} type="datetime-local" />
            </label>
          ))}
        <div className="flex flex-wrap gap-2 items-end">
          <button className="btn primary">Apply</button>
          <button className="btn secondary" type="reset">
            Reset
          </button>
        </div>
        {problem && <p role="alert">{problem}</p>}
      </form>
      <p className="muted text-sm">
        Applied UTC window [{applied.start}, {applied.end}) ·{" "}
        {Object.entries(applied)
          .slice(2)
          .map(([k, v]) => k + " = " + (fields[k]?.get(v) ?? v))
          .join(" · ")}{" "}
        Severity filters incidents only. Lifecycle outcomes use the latest
        stored state. Location and scenario use current assignments.
      </p>
      {error ? (
        <Failure text={error} retry={retry} />
      ) : !data ? (
        <Pending />
      ) : (
        <>
          <Exports key={query} query={query} />
          <Results
            s={data}
            start={applied.start}
            end={applied.end}
            zone={prefs.data?.timeZone}
          />
        </>
      )}
    </>
  );
}
