import { useMonitor } from "./monitor";
import { Feed, Trend, Value, Status } from "./Monitoring";
import { useState } from "react";
import { catalog } from "@nexus/shared";
import { DeviceEditor } from "./DeviceEditor";
import { Link, useParams } from "react-router";
import { ArrowLeft, Cpu, Search, RefreshCw, Radio } from "lucide-react";
import { useData, type Device, type Details } from "./api";
import { Heading, Empty, Failure, Pending } from "./ui";

import { DeviceList, kinds } from "./DeviceList";
export function Devices() {
  const { data, error, retry } = useData<Device[]>("devices");
  const [search, setSearch] = useState("");
  const [kind, setKind] = useState("");
  const [type, setType] = useState("");
  const [group, setGroup] = useState("");
  const [sort, setSort] = useState("name");
  const result = data
    ?.filter(
      (d) =>
        (!kind || d.kind === kind) &&
        (!type || d.type === type) &&
        (!group || d.groupName === group) &&
        [
          d.name,
          d.key,
          d.location.name,
          d.groupName ?? "",
          catalog[d.type ?? ""]?.label ?? "",
        ].some((value) =>
          value.toLowerCase().includes(search.trim().toLowerCase()),
        ),
    )
    .sort((a, b) =>
      sort === "recent"
        ? b.createdAt.localeCompare(a.createdAt)
        : sort === "location"
          ? a.location.name.localeCompare(b.location.name)
          : sort === "key"
            ? a.key.localeCompare(b.key)
            : a.name.localeCompare(b.name) * (sort === "desc" ? -1 : 1),
    );
  return (
    <>
      <Heading
        title="Device management"
        description="Browse devices and inspect their current configuration."
      >
        <div className="flex flex-wrap gap-2">
          <DeviceEditor />
          <button className="btn secondary" onClick={retry}>
            <RefreshCw />
            Refresh
          </button>
        </div>
      </Heading>
      <div className="panel">
        <div className="p-5 flex flex-wrap gap-3 border-b border-line">
          <label className="relative grow min-w-0">
            <Search size={17} className="absolute top-3.5 left-3 muted" />
            <input
              type="search"
              aria-label="Search devices"
              placeholder="Search name, key or location"
              className="w-full pl-10"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </label>
          <select
            aria-label="Device type"
            value={kind}
            onChange={(e) => setKind(e.target.value)}
          >
            <option value="">All categories</option>
            {Object.entries(kinds).map(([key, value]) => (
              <option key={key} value={key}>
                {value}
              </option>
            ))}
          </select>
          <select
            aria-label="Model filter"
            value={type}
            onChange={(e) => setType(e.target.value)}
          >
            <option value="">All models</option>
            {Object.entries(catalog).map(([key, s]) => (
              <option value={key} key={key}>
                {s.label}
              </option>
            ))}
          </select>
          <select
            className="max-w-full"
            aria-label="Group filter"
            value={group}
            onChange={(e) => setGroup(e.target.value)}
          >
            <option value="">All groups</option>
            {Array.from(new Set(data?.map((d) => d.groupName))).map(
              (g) => g && <option key={g}>{g}</option>,
            )}
          </select>
          <select
            aria-label="Sort devices"
            value={sort}
            onChange={(e) => setSort(e.target.value)}
          >
            <option value="name">Name A–Z</option>
            <option value="desc">Name Z–A</option>
            <option value="recent">Newest first</option>
            <option value="location">Location</option>
            <option value="key">Device key</option>
          </select>
        </div>
        {error ? (
          <Failure text={error} retry={retry} />
        ) : !result ? (
          <Pending />
        ) : result.length ? (
          <>
            <DeviceList devices={result} />
            <p className="text-xs muted p-5 border-t border-line" role="status">
              Showing {result.length} of {data?.length} devices
            </p>
          </>
        ) : (
          <Empty
            icon={Cpu}
            title={
              data?.length ? "No matching devices" : "No devices assigned yet."
            }
          >
            {data?.length
              ? "Try another name, location or type."
              : "Your devices will appear here once assigned."}
          </Empty>
        )}
      </div>
    </>
  );
}

export function DeviceDetails() {
  const monitor = useMonitor();
  const { id } = useParams();
  const live = monitor.data?.devices.find((device) => device.id === id);
  const {
    data: d,
    error,
    retry,
  } = useData<Details>("devices/" + encodeURIComponent(id ?? ""));
  return (
    <>
      <Link className="link inline-flex gap-2 items-center w-fit" to="/devices">
        <ArrowLeft size={16} />
        All devices
      </Link>
      {error ? (
        <Failure text={error} retry={retry} />
      ) : !d ? (
        <Pending />
      ) : (
        <>
          <Heading title={d.name} description={d.key}>
            <div className="flex flex-wrap gap-2">
              {(d.configuration?.simulation as { lab?: unknown })?.lab ? (
                <Link className="btn secondary" to="/simulation">
                  Simulation lab
                </Link>
              ) : (
                <>
                  {d.type && <DeviceEditor device={d} reload={retry} />}
                  <DeviceEditor device={d} remove />
                </>
              )}
              <button className="btn secondary" onClick={retry}>
                <RefreshCw />
                Refresh
              </button>
            </div>
          </Heading>
          <section className="panel p-5 flex items-center flex-wrap gap-4 justify-between">
            <Feed status={monitor.status} />
            {monitor.error ? (
              <Failure text={monitor.error} retry={monitor.retry} />
            ) : live ? (
              <>
                <Status d={live} />
                <Value d={live} now={monitor.now} />
              </>
            ) : monitor.data ? (
              <span>Device unavailable</span>
            ) : (
              <Pending />
            )}
          </section>
          {live?.kind === "SENSOR" && live.type && live.type !== "rfid" && (
            <Trend
              devices={[live]}
              title={catalog[live.type].label}
              now={monitor.now}
              epoch={monitor.epoch}
            />
          )}
          <div className="grid gap-5 xl:grid-cols-2">
            <section className="panel p-6">
              <h2 className="font-semibold mb-4">Device details</h2>
              <dl className="divide-y divide-line text-sm">
                {Object.entries({
                  Category: kinds[d.kind],
                  Model: d.type ? catalog[d.type]?.label : "Legacy device",
                  Group: d.groupName ?? "Ungrouped",
                  "Desired state": live
                    ? (live.desired ?? "Not set")
                    : (d.configuration?.desired ?? "Not set"),
                  "Reported state": live
                    ? String(live.value ?? "Not reported")
                    : String(d.state?.attributes?.value ?? "Not reported"),
                  Location: d.location.name,
                  ...(!live
                    ? { Connectivity: d.state?.connectivity ?? "Unconnected" }
                    : {}),
                  "Last contact": live?.lastSeen
                    ? new Date(live.lastSeen).toLocaleString()
                    : d.state?.lastSeenAt
                      ? new Date(d.state.lastSeenAt).toLocaleString()
                      : "No contact recorded",
                  Reporting: !d.configuration
                    ? "Not configured"
                    : d.configuration.enabled
                      ? "Enabled"
                      : "Disabled",
                  Interval: d.configuration
                    ? d.configuration.intervalSeconds + " seconds"
                    : "Not configured",
                  Registered: new Date(d.createdAt).toLocaleString(),
                }).map(([key, value]) => (
                  <div
                    key={key}
                    className="flex flex-wrap justify-between py-3 gap-2"
                  >
                    <dt className="muted">{key}</dt>
                    <dd className="font-medium break-all">{value}</dd>
                  </div>
                ))}
              </dl>
            </section>
            <section className="panel p-6">
              <h2 className="font-semibold mb-4">Sensor channels</h2>
              {d.sensors.length ? (
                <ul>
                  {d.sensors.map((sensor) => (
                    <li
                      className="flex gap-3 items-center border-t border-line py-4 text-sm"
                      key={sensor.id}
                    >
                      <Radio size={18} className="text-accent" />
                      <span className="capitalize break-all">
                        {sensor.metric}
                      </span>
                      <span className="ml-auto muted">
                        {sensor.minimum != null
                          ? sensor.minimum + " – " + sensor.maximum + " "
                          : ""}
                        {sensor.unit}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="muted text-sm">No sensor channels configured.</p>
              )}
            </section>
          </div>
        </>
      )}
    </>
  );
}
