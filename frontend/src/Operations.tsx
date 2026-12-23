import { useEffect, useState } from "react";
import { Link } from "react-router";
import { api, useData, message, type Session, type Device } from "./api";
import { Heading, Failure, Pending } from "./ui";

type Prefs = { notifications?: boolean; theme?: string; timeZone?: string };
const local = Intl.DateTimeFormat().resolvedOptions().timeZone;
export function usePreferences(id: string) {
  const [prefs, set] = useState<Prefs>({});
  const [error, fail] = useState("");
  useEffect(() => {
    let alive = true,
      changed = false;
    function apply(p: Prefs) {
      if (!alive) return;
      set(p);
      if (p.theme)
        window.dispatchEvent(
          new CustomEvent("nexus-theme", { detail: p.theme }),
        );
    }
    api<Prefs>("preferences")
      .then((p) => {
        if (!changed) apply(p);
      })
      .catch((e) => {
        if (alive) fail(message(e));
      });
    let chain = Promise.resolve();
    function theme(e: Event) {
      changed = true;
      const theme = (e as CustomEvent).detail;
      chain = chain
        .then(async () => {
          const p = await api<Prefs>("preferences", { theme }, "PATCH");
          if (alive) {
            set(p);
            fail("");
          }
        })
        .catch((e) => {
          if (alive) fail(message(e));
        });
    }
    window.addEventListener("nexus-save-theme", theme);
    return () => {
      alive = false;
      window.removeEventListener("nexus-save-theme", theme);
    };
  }, [id]);
  return { ...prefs, error };
}
export function Settings({ user }: { user: Session["user"] }) {
  const { data, error, retry } = useData<Prefs>("preferences");
  const [busy, wait] = useState(false),
    [notice, tell] = useState("");
  if (error) return <Failure text={error} retry={retry} />;
  if (!data) return <Pending />;
  return (
    <section className="panel p-5 grid gap-5 lg:grid-cols-2">
      <form
        className="grid gap-3"
        onSubmit={async (e) => {
          e.preventDefault();
          const form = new FormData(e.currentTarget);
          if (form.get("password") !== form.get("repeat"))
            return tell("New passwords must match.");
          wait(true);
          tell("");
          try {
            await api(
              "profile",
              {
                displayName: form.get("name"),
                email: form.get("email"),
                current: form.get("current"),
                password: form.get("password") || undefined,
              },
              "PATCH",
            );
            window.location.reload();
          } catch (err) {
            tell(message(err));
            wait(false);
          }
        }}
      >
        <h2 className="font-semibold">Personal details</h2>
        <label>
          Name
          <input
            name="name"
            defaultValue={user.displayName}
            required
            maxLength={100}
          />
        </label>
        <label>
          Email
          <input
            name="email"
            type="email"
            defaultValue={user.email}
            required
            maxLength={254}
          />
        </label>
        <label>
          Current password
          <input
            name="current"
            type="password"
            autoComplete="current-password"
            maxLength={128}
          />
        </label>
        <p className="muted text-sm">
          Required for email or password changes. These sign out your other
          sessions.
        </p>
        <label>
          New password (optional)
          <input
            name="password"
            minLength={12}
            maxLength={128}
            type="password"
            autoComplete="new-password"
          />
        </label>
        <label>
          Confirm new password
          <input name="repeat" type="password" autoComplete="new-password" />
        </label>
        <button className="btn primary" disabled={busy}>
          Save profile
        </button>
      </form>
      <form
        className="grid gap-4 content-start"
        onSubmit={async (e) => {
          e.preventDefault();
          const form = new FormData(e.currentTarget);
          wait(true);
          tell("");
          try {
            await api(
              "preferences",
              { notifications: form.has("notify"), timeZone: form.get("zone") },
              "PATCH",
            );
            window.location.reload();
          } catch (err) {
            tell(message(err));
            wait(false);
          }
        }}
      >
        <h2 className="font-semibold">Preferences</h2>
        <label>
          Analytics and activity time zone
          <select
            className="w-full block mt-1.5"
            name="zone"
            defaultValue={data.timeZone ?? local}
          >
            {[
              ...new Set([
                local,
                data.timeZone ?? local,
                "UTC",
                ...Intl.supportedValuesOf("timeZone"),
              ]),
            ].map((z) => (
              <option key={z}>{z}</option>
            ))}
          </select>
        </label>
        <label className="flex gap-2 items-center">
          <input
            className="w-auto!"
            type="checkbox"
            name="notify"
            defaultChecked={data.notifications !== false}
          />
          Show notification bell and unread count
        </label>
        <p className="muted text-sm">
          Incidents remain available in Alerts. Appearance changes are saved
          automatically.
        </p>
        <button className="btn secondary" disabled={busy}>
          Save preferences
        </button>
      </form>
      {notice && (
        <p className="text-negative" role="alert">
          {notice}
        </p>
      )}
    </section>
  );
}
export function Pager({
  page,
  more,
  set,
}: {
  page: number;
  more: boolean;
  set: (page: number) => void;
}) {
  return (
    <div className="flex gap-3 flex-wrap items-center text-sm">
      <button
        className="btn secondary"
        disabled={page === 1}
        onClick={() => set(page - 1)}
      >
        Previous
      </button>
      Page {page}
      <button
        className="btn secondary"
        disabled={!more}
        onClick={() => set(page + 1)}
      >
        Next
      </button>
    </div>
  );
}
type Page<T> = { rows: T[]; more: boolean };
type Entry = {
  id: string;
  actor: string;
  actorId?: string;
  action: string;
  at: string;
  device?: string;
  key?: string;
  resource?: string;
  outcome: string;
};
export function ActivityPage({ admin = false }: { admin?: boolean }) {
  const [q, search] = useState(""),
    [scope, change] = useState(admin ? "admin" : "mine"),
    [outcome, filter] = useState(""),
    [page, set] = useState(1);
  const prefs = useData<Prefs>("preferences");
  const { data, error, retry } = useData<Page<Entry>>(
    "activity?" +
      new URLSearchParams({
        q,
        scope,
        page: String(page),
        ...(outcome ? { outcome } : {}),
      }),
  );
  return (
    <>
      {!admin && (
        <Heading
          title="Activity logs"
          description="Account and device events recorded since activity tracking began."
        />
      )}
      <section className="panel p-5 grid gap-4">
        <h2 className="font-semibold">
          {admin ? "Platform activity" : "Event history"}
        </h2>
        <div className="grid sm:grid-cols-3 gap-3">
          <input
            type="search"
            aria-label="Search activity"
            placeholder="Action, user, device or resource"
            maxLength={100}
            value={q}
            onChange={(e) => {
              set(1);
              search(e.target.value);
            }}
          />
          <select
            aria-label="Outcome"
            value={outcome}
            onChange={(e) => {
              set(1);
              filter(e.target.value);
            }}
          >
            <option value="">All outcomes</option>
            {["SUCCESS", "OBSERVED", "REQUESTED", "SKIPPED", "FAILURE"].map(
              (o) => (
                <option key={o}>{o}</option>
              ),
            )}
          </select>
          {admin && (
            <select
              aria-label="Log scope"
              value={scope}
              onChange={(e) => {
                set(1);
                change(e.target.value);
              }}
            >
              <option value="admin">Administrative changes</option>
              <option value="all">All events</option>
            </select>
          )}
          <button className="btn secondary" onClick={retry}>
            Refresh
          </button>
        </div>
        {error ? (
          <Failure text={error} retry={retry} />
        ) : !data ? (
          <Pending />
        ) : (
          <>
            {!data.rows.length && <p>No matching events.</p>}
            {data.rows.map((r) => (
              <article
                className="border-t border-line pt-3 text-sm grid sm:grid-cols-3 gap-2"
                key={r.id}
              >
                <div>
                  <strong>{r.action}</strong>
                  <p className="muted">
                    {new Date(r.at).toLocaleString(undefined, {
                      timeZone: prefs.data?.timeZone,
                      timeZoneName: "short",
                    })}
                  </p>
                </div>
                <div>
                  {r.actor} · {r.outcome}
                  <p className="text-xs muted">{r.actorId}</p>
                </div>
                <div>
                  {r.device} {r.key}
                  <p className="muted text-xs">{r.resource}</p>
                </div>
              </article>
            ))}
            <Pager page={page} more={data.more} set={set} />
          </>
        )}
      </section>
    </>
  );
}
export function useHealth() {
  const [health, set] = useState<Record<string, boolean>>();
  useEffect(() => {
    let active = true;
    async function poll() {
      try {
        const r = await fetch("/health", {
          cache: "no-store",
          signal: AbortSignal.timeout(4000),
        });
        const h = await r.json();
        if (active) set({ ...h, api: true });
      } catch {
        if (active) set({ api: false });
      }
    }
    void poll();
    const timer = setInterval(poll, 10000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, []);
  return health;
}
type Member = Session["user"] & { active: boolean };
export function Management() {
  const h = useHealth();
  const [q, search] = useState(""),
    [page, set] = useState(1),
    [busy, wait] = useState(false),
    [notice, tell] = useState("");
  const { data, error, retry } = useData<Page<Member>>(
    "admin/users?" + new URLSearchParams({ q, page: String(page) }),
  );
  const inventory = useData<Device[]>("devices");
  async function update(u: Member, body: object) {
    if (
      !window.confirm(
        "Change access for " + u.email + " and revoke their sessions?",
      )
    )
      return;
    wait(true);
    tell("");
    try {
      await api("admin/users/" + u.id, body, "PATCH");
      retry();
      tell("Access updated. Existing sessions revoked.");
    } catch (e) {
      tell(message(e));
    } finally {
      wait(false);
    }
  }
  return (
    <>
      <section className="panel p-5 grid gap-3">
        <h2 className="font-semibold">Service health</h2>
        <div className="flex flex-wrap gap-5">
          {["api", "database", "mqtt", "simulator"].map((k) => (
            <span key={k}>
              {k.toUpperCase()} ·{" "}
              {h?.[k] == null ? "Unknown" : h[k] ? "Available" : "Unavailable"}
            </span>
          ))}
        </div>
        <Link className="link" to="/devices">
          Open registered devices
        </Link>
        {inventory.error ? (
          <Failure text={inventory.error} retry={inventory.retry} />
        ) : inventory.data ? (
          <p>
            {Object.entries(
              inventory.data.reduce<Record<string, number>>((a, d) => {
                a[d.kind] = (a[d.kind] ?? 0) + 1;
                return a;
              }, {}),
            )
              .map(([k, n]) => k + " " + n)
              .join(" · ") || "No devices registered"}
          </p>
        ) : (
          <Pending />
        )}
      </section>
      <section className="panel p-5 grid gap-4">
        <h2 className="font-semibold">Manage accounts</h2>
        <input
          type="search"
          aria-label="Search users"
          placeholder="Name or email"
          maxLength={100}
          value={q}
          onChange={(e) => {
            search(e.target.value);
            set(1);
          }}
        />
        <p role="status">{notice}</p>
        {error ? (
          <Failure text={error} retry={retry} />
        ) : !data ? (
          <Pending />
        ) : (
          <>
            {!data.rows.length && <p>No matching accounts.</p>}
            {data.rows.map((u) => (
              <div
                className="flex flex-wrap items-center gap-3 border-t border-line pt-3"
                key={u.id}
              >
                <div className="flex-1 min-w-44">
                  <strong>{u.displayName}</strong>
                  <p className="muted text-sm">
                    {u.email} · {u.role} · {u.active ? "Active" : "Inactive"}
                  </p>
                </div>
                <button
                  className="btn secondary"
                  disabled={busy}
                  onClick={() =>
                    update(u, { role: u.role === "ADMIN" ? "USER" : "ADMIN" })
                  }
                >
                  {u.role === "ADMIN" ? "Make user" : "Make admin"}
                </button>
                <button
                  className="btn secondary"
                  disabled={busy}
                  onClick={() => update(u, { active: !u.active })}
                >
                  {u.active ? "Deactivate" : "Activate"}
                </button>
              </div>
            ))}
            <Pager page={page} more={data.more} set={set} />
          </>
        )}
      </section>
      <ActivityPage admin />
    </>
  );
}
