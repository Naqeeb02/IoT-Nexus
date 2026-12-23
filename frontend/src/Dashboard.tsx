import { PieChart, Pie } from "recharts";
import { Link } from "react-router";
import { Cpu, Radio, WifiOff, TriangleAlert, RefreshCw } from "lucide-react";
import { kinds } from "./DeviceList";
import { useMonitor } from "./monitor";
import { Feed, DeviceRows, Trend } from "./Monitoring";
import type { LiveDevice } from "@nexus/shared";
import { Heading, Pending, Failure, Empty } from "./ui";

function Distribution({ devices }: { devices: LiveDevice[] }) {
  const series = Object.entries(kinds).map(([kind, name], i) => ({
    name,
    value: devices.filter((d) => d.kind === kind).length,
    fill: ["#347cfa", "#14b8a6", "#9674eb"][i],
  }));
  return (
    <section className="panel p-5">
      <h2 className="font-semibold">Devices by type</h2>
      {devices.length ? (
        <div className="flex items-center justify-evenly flex-wrap py-4 gap-4">
          <div className="relative" aria-hidden="true">
            <PieChart width={166} height={166}>
              <Pie
                data={series.filter((x) => x.value)}
                dataKey="value"
                innerRadius={62}
                outerRadius={79}
                stroke="none"
                isAnimationActive={false}
              />
            </PieChart>
            <div className="absolute inset-0 flex flex-col justify-center text-center">
              <strong className="text-3xl">{devices.length}</strong>
              <span className="text-xs muted">Total</span>
            </div>
          </div>
          <ul className="grid gap-4 min-w-34">
            {series.map((s) => (
              <li key={s.name} className="flex gap-2 items-center text-sm">
                <span
                  className="size-2.5 rounded-full"
                  style={{ background: s.fill }}
                />
                {s.name}
                <b className="ml-auto">{s.value}</b>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <Empty icon={Cpu} title="No devices">
          Device types will appear here once assigned.
        </Empty>
      )}
    </section>
  );
}
export default function Dashboard({ alerts }: { alerts: React.ReactNode }) {
  const { data: feed, error, retry, status, now, epoch } = useMonitor();
  const data = feed?.devices;
  const stats = data && [
    { label: "Total devices", value: data.length, icon: Cpu },
    {
      label: "Online devices",
      value: data.filter((d) => d.status === "Online").length,
      icon: Radio,
    },
    {
      label: "Offline devices",
      value: data.filter((d) => d.status === "Offline").length,
      icon: WifiOff,
    },
    {
      label: "Malfunctioning",
      value: data.filter((d) => d.status === "Malfunctioning").length,
      icon: TriangleAlert,
    },
  ];
  return (
    <>
      <Heading
        title="Dashboard"
        description="Overview of the devices you can access."
      >
        <div className="flex gap-3 items-center flex-wrap">
          <Feed status={status} />
          <button
            onClick={retry}
            disabled={!data && !error}
            className="btn primary"
          >
            <RefreshCw />
            Refresh
          </button>
        </div>
      </Heading>
      {alerts}
      {error && <Failure text={error} retry={retry} />}
      {!data ? (
        !error && <Pending text="Loading devices…" />
      ) : (
        <>
          <section
            aria-label="Device statistics"
            className="grid grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-5"
          >
            {stats?.map(({ label, value, icon: Icon }, i) => (
              <article
                key={label}
                className="panel p-4 sm:p-5 flex items-start justify-between gap-1"
              >
                <div>
                  <h2 className="muted font-medium text-sm wrap-anywhere">
                    {label}
                  </h2>
                  <p className="font-bold text-3xl mt-2 tracking-tight">
                    {value}
                  </p>
                </div>
                <span
                  className={
                    "tile hidden! sm:inline-flex! " +
                    (i % 2 ? "!bg-teal-500/10 !text-positive" : "")
                  }
                >
                  <Icon size={21} />
                </span>
              </article>
            ))}
          </section>
          {data.some((d) => d.status === "Unconnected") && (
            <p className="text-sm muted">
              {data.filter((d) => d.status === "Unconnected").length} awaiting
              first contact
            </p>
          )}
          {data.some((d) => d.status === "Paused") && (
            <p className="muted text-sm">
              {data.filter((d) => d.status === "Paused").length} paused in
              Simulation Lab
            </p>
          )}
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
            <Trend
              title="Temperature"
              devices={data.filter((d) => d.type === "temperature")}
              epoch={epoch}
              now={now}
            />
            <Trend
              title="Humidity"
              devices={data.filter((d) => d.type === "humidity")}
              epoch={epoch}
              now={now}
            />
            <DeviceRows devices={data} now={now} />
            <section className="panel">
              <h2 className="font-semibold border-b border-line px-5 py-4">
                Recent activity
              </h2>
              <div className="max-h-96 overflow-auto divide-y divide-line">
                {!feed?.activity.length && (
                  <p className="muted p-5">
                    No readings, scans or acknowledgements yet.
                  </p>
                )}
                {feed?.activity.map((a, i) => (
                  <Link
                    key={i}
                    to={"/devices/" + a.deviceId}
                    className="block px-5 py-3 hover:bg-accent/5 text-sm wrap-anywhere"
                  >
                    <span className="font-medium">{a.name}</span>
                    <p>{a.text}</p>
                    <time dateTime={a.at} className="muted text-xs">
                      {new Date(a.at).toLocaleString()}
                    </time>
                  </Link>
                ))}
              </div>
            </section>
            <Distribution devices={data} />
          </div>
        </>
      )}
    </>
  );
}
