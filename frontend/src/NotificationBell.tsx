import { Bell, ArrowUpRight } from "lucide-react";
import { Link } from "react-router";
import type { useAlerts } from "./monitor";

export type AlertFeed = ReturnType<typeof useAlerts>;

export function NotificationBell({ feed }: { feed: AlertFeed }) {
  const count = feed.data?.unread;
  const label =
    count === undefined
      ? "Alert count unavailable"
      : count +
        " unread alerts" +
        (feed.status === "Live" ? "" : " · last known count");
  return (
    <Link
      to={count ? "/alerts?unread=true" : "/alerts"}
      className="icon-btn relative"
      title={label}
      aria-label={label}
    >
      <Bell />
      <span aria-live="polite" className="sr-only">
        {label}
      </span>
      {count === undefined ? (
        <span className="absolute top-0 right-1 muted">?</span>
      ) : (
        count > 0 && (
          <span
            aria-hidden
            className="absolute top-0 right-0 rounded-full bg-rose-600 px-1 text-white text-[11px] leading-5 min-w-5 text-center"
          >
            {count > 99 ? "99+" : count}
          </span>
        )
      )}
    </Link>
  );
}

export function AlertStats({ feed }: { feed: AlertFeed }) {
  const { data, status } = feed;
  return (
    <section className="panel p-5 grid gap-4" aria-label="Incident overview">
      <header className="flex gap-2 items-center flex-wrap">
        <Bell size={18} className="text-accent" />
        <h2 className="font-semibold">My incidents</h2>
        <span className="text-xs muted">
          {status === "Live"
            ? "Live"
            : data
              ? "Last known counts"
              : "Waiting for feed"}
        </span>
        <Link
          to="/alerts"
          className="link text-sm ml-auto flex gap-1 items-center"
        >
          All alerts <ArrowUpRight size={15} />
        </Link>
      </header>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {(
          [
            ["Active", data?.active, "status=active", "text-accent"],
            ["Acknowledged", data?.acknowledged, "status=acknowledged", ""],
            [
              "Critical open",
              data?.critical,
              "status=open&severity=CRITICAL",
              "text-negative",
            ],
            ["Resolved", data?.resolved, "status=resolved", "text-positive"],
          ] as const
        ).map(([label, count, query, color]) => (
          <Link
            key={label}
            to={"/alerts?" + query}
            className="border-l-2 border-line pl-3 hover:underline"
          >
            <span className="muted text-xs">{label}</span>
            <strong className={"block tabular-nums text-2xl " + color}>
              {count ?? "—"}
            </strong>
          </Link>
        ))}
      </div>
      {feed.error && (
        <button className="link text-sm text-left" onClick={feed.retry}>
          Retry alert feed
        </button>
      )}
    </section>
  );
}
