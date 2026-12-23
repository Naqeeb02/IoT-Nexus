import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router";
import {
  Bell,
  CheckCheck,
  ChevronLeft,
  ChevronRight,
  Search,
  X,
  CircleCheck,
  ShieldAlert,
} from "lucide-react";
import {
  alertLabels,
  severityLabels,
  type Incident,
  type AlertPage,
} from "@nexus/shared";
import { Heading, Empty, Failure, Pending } from "./ui";
import { api, message, RequestError } from "./api";
import type { AlertFeed } from "./NotificationBell";

const date = (value: string) => new Date(value).toLocaleString();
const state = (item: Incident) =>
  item.resolvedAt
    ? "Resolved"
    : item.acknowledgedAt
      ? "Acknowledged"
      : "Active";
const tones = {
  CRITICAL: "bg-rose-500/10 text-negative",
  WARNING: "bg-amber-500/10 text-amber-800 dark:text-amber-300",
  INFO: "bg-blue-500/10 text-accent",
};
function Badge({ item }: { item: Incident }) {
  return (
    <span
      className={
        "text-xs font-semibold rounded-full px-3 py-1 " + tones[item.severity]
      }
    >
      {severityLabels[item.severity]}
    </span>
  );
}
function useResource<T>(path: string, revision: string) {
  const [result, set] = useState<{ path: string; data?: T; error?: string }>();
  const [attempt, retry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    api<T>(path, undefined, "GET", controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) set({ path, data });
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        if (err instanceof RequestError && err.status === 401)
          window.dispatchEvent(new Event("nexus-expired"));
        else set({ path, error: message(err) });
      });
    return () => controller.abort();
  }, [path, revision, attempt]);
  return {
    ...(result?.path === path ? result : {}),
    retry: () => retry((n) => n + 1),
  };
}

function Detail({
  id,
  revision,
  close,
  mutate,
  busy,
  error,
}: {
  id: string;
  revision: string;
  close: () => void;
  busy: boolean;
  error: string;
  mutate: (action: string, reason?: string) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [reason, setReason] = useState("");
  const detail = useResource<Incident>("alerts/" + id, revision);
  const item = detail.data;
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  return (
    <dialog
      className="editor"
      ref={dialog}
      aria-label="Incident details"
      onClose={close}
    >
      <header className="flex gap-2 items-center justify-between border-b border-line px-5 py-3">
        <h2 className="font-semibold">Incident details</h2>
        <button
          className="icon-btn"
          aria-label="Close details"
          onClick={() => dialog.current?.close()}
        >
          <X />
        </button>
      </header>
      {detail.error ? (
        <Failure text={detail.error} retry={detail.retry} />
      ) : !item ? (
        <Pending />
      ) : (
        <div className="grid gap-5 p-5 sm:p-6 text-sm">
          <div>
            <div className="flex gap-2 items-center">
              <Badge item={item} />
              <b>{state(item)}</b>
            </div>
            <h3 className="font-semibold text-xl mt-3">
              {alertLabels[item.type]}
            </h3>
            <p className="muted mt-1">{item.message}</p>
          </div>
          <dl className="grid grid-cols-2 gap-3">
            {Object.entries({
              Device: item.deviceName,
              Location: item.locationName,
              "Observed value": item.actual,
              "Threshold or target": item.threshold,
              "Device ID": item.deviceId,
              "Incident ID": item.id,
              "Rule execution": item.executionId,
            }).map(([key, value]) => (
              <div key={key} className="min-w-0">
                <dt className="muted text-xs">{key}</dt>
                <dd>{value ?? "—"}</dd>
              </div>
            ))}
          </dl>
          <section className="border-t border-line pt-4">
            <h3 className="font-semibold mb-3">Incident history</h3>
            {Object.entries({
              Observed: item.observedAt,
              Created: item.createdAt,
              Read: item.readAt,
              Acknowledged: item.acknowledgedAt,
              Resolved: item.resolvedAt,
            }).map(([key, value]) => (
              <div
                key={key}
                className="flex flex-wrap justify-between gap-1 py-1"
              >
                <span className="muted">{key}</span>
                {value ? <time dateTime={value}>{date(value)}</time> : "—"}
              </div>
            ))}
            {item.resolutionReason && (
              <p className="mt-2 text-positive">{item.resolutionReason}</p>
            )}
          </section>
          <div className="flex flex-wrap gap-2">
            {!item.readAt && (
              <button
                className="btn secondary"
                disabled={busy}
                onClick={() => mutate("read")}
              >
                Mark as read
              </button>
            )}
            {!item.resolvedAt && !item.acknowledgedAt && (
              <button
                className="btn primary"
                disabled={busy}
                onClick={() => mutate("acknowledge")}
              >
                Acknowledge
              </button>
            )}
          </div>
          {!item.resolvedAt && (
            <form
              className="grid gap-3"
              onSubmit={(e) => {
                e.preventDefault();
                mutate("resolve", reason.trim());
              }}
            >
              <label>
                Resolution reason
                <input
                  required
                  maxLength={500}
                  placeholder="Describe what was done"
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                />
              </label>
              <button
                className="btn secondary"
                disabled={busy || !reason.trim()}
              >
                <CircleCheck />
                Resolve incident
              </button>
              <p className="muted text-xs">
                Closing an incident leaves the device unchanged. A continuous
                condition must clear before it can trigger again.
              </p>
            </form>
          )}
          {error && (
            <p className="text-negative" role="alert">
              {error}
            </p>
          )}
        </div>
      )}
    </dialog>
  );
}

export default function Alerts({ feed }: { feed: AlertFeed }) {
  const [params, update] = useSearchParams();
  const [selected, select] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [version, refresh] = useState(0);
  const revision = [feed.data?.revision, feed.epoch, version].join("/");
  const list = useResource<AlertPage>("alerts?" + params.toString(), revision);
  const page = list.data;
  function change(key: string, value: string) {
    const next = new URLSearchParams(params);
    if (key !== "page") next.delete("page");
    if (value) next.set(key, value);
    else next.delete(key);
    update(next, { replace: true });
  }
  async function mutate(action: string, reason?: string) {
    setBusy(true);
    setError("");
    try {
      if (action === "all") await api("alerts/read-all", {});
      else await api("alerts/" + selected, { action, reason }, "PATCH");
      refresh((n) => n + 1);
    } catch (err) {
      if (err instanceof RequestError && err.status === 401)
        window.dispatchEvent(new Event("nexus-expired"));
      else setError(message(err));
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <Heading
        title="Alerts"
        description="Review device incidents and track recovery across your locations."
      >
        <button
          className="btn secondary"
          disabled={busy || !feed.data?.unread}
          onClick={() => mutate("all")}
        >
          <CheckCheck />
          Mark all as read
        </button>
      </Heading>
      <section className="panel overflow-hidden">
        <div className="grid sm:grid-cols-2 xl:grid-cols-4 gap-3 p-4">
          <label className="relative flex items-center">
            <Search size={17} className="absolute left-3 muted" />
            <input
              className="pl-10! w-full"
              aria-label="Search alerts"
              maxLength={100}
              placeholder="Search incidents"
              value={params.get("q") ?? ""}
              onChange={(e) => change("q", e.target.value)}
            />
          </label>
          <select
            aria-label="Status"
            value={params.get("status") ?? ""}
            onChange={(e) => change("status", e.target.value)}
          >
            <option value="">All statuses</option>
            <option value="open">All open</option>
            <option value="active">Active</option>
            <option value="acknowledged">Acknowledged</option>
            <option value="resolved">Resolved history</option>
          </select>
          <select
            aria-label="Severity"
            value={params.get("severity") ?? ""}
            onChange={(e) => change("severity", e.target.value)}
          >
            <option value="">All severities</option>
            {Object.entries(severityLabels).map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
          <select
            aria-label="Alert type"
            value={params.get("type") ?? ""}
            onChange={(e) => change("type", e.target.value)}
          >
            <option value="">All types</option>
            {Object.entries(alertLabels).map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        </div>
        <div className="flex flex-wrap items-center gap-3 px-5 pb-4 text-sm">
          <label className="flex items-center gap-2">
            <input
              className="size-4!"
              type="checkbox"
              checked={params.get("unread") === "true"}
              onChange={(e) => change("unread", e.target.checked ? "true" : "")}
            />
            Unread only {feed.data && "(" + feed.data.unread + ")"}
          </label>
          {params.size > 0 && (
            <button className="link" onClick={() => update({})}>
              Clear filters
            </button>
          )}
          <span className="ml-auto muted text-xs">{feed.status}</span>
          {feed.error && (
            <button className="link" onClick={feed.retry}>
              Reconnect
            </button>
          )}
        </div>
        {error && !selected && (
          <p className="p-4 text-negative" role="alert">
            {error}
          </p>
        )}
        {list.error ? (
          <Failure text={list.error} retry={list.retry} />
        ) : !page ? (
          <Pending text="Loading incidents…" />
        ) : !page.items.length ? (
          <Empty
            icon={Bell}
            title={params.size ? "No matching alerts" : "No incidents yet"}
          >
            {params.size
              ? "Change the filters to see more incidents."
              : "Your alerts will appear here when devices report problems."}
          </Empty>
        ) : (
          <>
            {page.items.map((item) => (
              <button
                key={item.id}
                onClick={() => {
                  setError("");
                  select(item.id);
                }}
                className="w-full grid grid-cols-[auto_minmax(0,1fr)_auto] items-center text-left gap-3 p-4 sm:p-5 border-t border-line hover:bg-accent/5"
              >
                <span className="tile relative">
                  {item.resolvedAt ? (
                    <CircleCheck className="text-positive" />
                  ) : (
                    <ShieldAlert
                      className={
                        item.severity === "CRITICAL" ? "text-negative" : ""
                      }
                    />
                  )}
                  {!item.readAt && (
                    <span className="absolute -right-1 -top-1 size-3 rounded-full bg-accent">
                      <span className="sr-only">Unread</span>
                    </span>
                  )}
                </span>
                <span className="min-w-0">
                  <span className="flex flex-wrap gap-2 items-center">
                    <strong className="text-sm">
                      {alertLabels[item.type]}
                    </strong>
                    <Badge item={item} />
                    <span className="text-xs muted">{state(item)}</span>
                  </span>
                  <span className="block text-sm mt-1">
                    {item.deviceName} · {item.locationName}
                  </span>
                  <span className="block muted text-xs mt-1">
                    {item.message} · {date(item.createdAt)}
                  </span>
                </span>
                <ChevronRight size={18} className="muted" />
              </button>
            ))}
            <footer className="flex items-center gap-2 flex-wrap border-t border-line px-4 py-2 text-sm">
              <span className="muted mr-auto">
                {page.total} results · Page {page.page} of {page.pages}
              </span>
              <button
                className="icon-btn"
                aria-label="Previous page"
                disabled={page.page <= 1}
                onClick={() => change("page", String(page.page - 1))}
              >
                <ChevronLeft />
              </button>
              <button
                className="icon-btn"
                aria-label="Next page"
                disabled={page.page >= page.pages}
                onClick={() => change("page", String(page.page + 1))}
              >
                <ChevronRight />
              </button>
            </footer>
          </>
        )}
      </section>
      {selected && (
        <Detail
          id={selected}
          revision={revision}
          busy={busy}
          error={error}
          mutate={mutate}
          close={() => {
            select("");
            setError("");
          }}
        />
      )}
    </>
  );
}
