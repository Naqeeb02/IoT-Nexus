import { useEffect, useState, useRef, lazy, Suspense } from "react";
import { Link, NavLink, Routes, Route, useLocation } from "react-router";
import {
  Activity,
  ChartColumn,
  Bell,
  Workflow,
  Network,
  FlaskConical,
  LayoutDashboard,
  Cpu,
  ShieldCheck,
  UserRound,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  X,
  LogOut,
  ArrowUpRight,
  Users,
} from "lucide-react";
import { api, RequestError, useData, type Session, type Summary } from "./api";
import {
  Brand,
  ThemeButton,
  Empty,
  Failure,
  Pending,
  Heading,
  saved,
  save,
} from "./ui";
const Devices = lazy(async () => ({
  default: (await import("./Devices")).Devices,
}));
const DeviceDetails = lazy(async () => ({
  default: (await import("./Devices")).DeviceDetails,
}));
const VirtualLab = lazy(() =>
  import("./VirtualLab").then((m) => ({ default: m.VirtualLab })),
);
import { Account } from "./Account";
import { useAlerts } from "./monitor";
import { AlertStats, NotificationBell } from "./NotificationBell";
const Alerts = lazy(() => import("./Alerts"));

const Dashboard = lazy(() => import("./Dashboard"));
const Automation = lazy(() => import("./Automation"));
import { ActivityPage, Management, usePreferences } from "./Operations";
const Analytics = lazy(() => import("./Analytics"));
const Topology = lazy(() => import("./Topology"));
const views = [
  {
    path: "/topology",
    name: "Network topology",
    icon: Network,
    Page: Topology,
  },
  {
    path: "/analytics",
    name: "Analytics & reports",
    icon: ChartColumn,
    Page: Analytics,
  },
  {
    path: "/activity",
    name: "Activity logs",
    icon: Activity,
    Page: ActivityPage,
  },
];
const groups = [
  {
    name: "Workspace",
    items: [
      { path: "/dashboard", name: "Dashboard", icon: LayoutDashboard },
      { path: "/devices", name: "Device management", icon: Cpu },
      { path: "/simulation", name: "Simulation lab", icon: FlaskConical },
      { path: "/automation", name: "Automation rules", icon: Workflow },
      ...views.slice(0, 1),
    ],
  },
  {
    name: "Monitoring",
    items: [{ path: "/alerts", name: "Alerts", icon: Bell }, ...views.slice(1)],
  },
  {
    name: "Account",
    items: [
      { path: "/account", name: "Profile & settings", icon: UserRound },
      { path: "/admin", name: "Admin panel", icon: ShieldCheck },
    ],
  },
];
function Admin() {
  const { data, error, retry } = useData<Summary>("admin/summary");
  return (
    <>
      <Heading
        title="Admin panel"
        description="Platform totals across all users."
      />
      {error ? (
        <Failure text={error} retry={retry} />
      ) : data ? (
        <div className="grid gap-5 sm:grid-cols-2">
          {[
            {
              name: "Accounts with credentials",
              icon: Users,
              value: data.accounts,
            },
            { name: "Registered devices", icon: Cpu, value: data.devices },
          ].map(({ name, icon: Icon, value }) => (
            <div className="panel p-6" key={name}>
              <span className="tile">
                <Icon />
              </span>
              <p className="muted mt-5 text-sm">{name}</p>
              <strong className="text-3xl">{value}</strong>
            </div>
          ))}
        </div>
      ) : (
        <Pending />
      )}
      <Management />
    </>
  );
}

export function Workspace({
  session,
  end,
}: {
  session: Session;
  end: () => void;
}) {
  const { user } = session;
  const alerts = useAlerts();
  const prefs = usePreferences(user.id);
  const { pathname } = useLocation();
  const [compact, setCompact] = useState(() => saved("sidebar") === "compact");
  const [failure, setFailure] = useState("");
  const [busy, setBusy] = useState(false);
  const drawer = useRef<HTMLDialogElement>(null);
  const main = useRef<HTMLElement>(null);
  const isAdmin = user.role === "ADMIN";
  const current = groups
    .flatMap((group) => group.items)
    .find(
      (item) => pathname === item.path || pathname.startsWith(item.path + "/"),
    );
  const title = pathname.startsWith("/devices/")
    ? "Device details"
    : (current?.name ?? "Page not found");
  useEffect(() => {
    drawer.current?.close();
    main.current?.focus();
    window.scrollTo(0, 0);
    document.title = title + " · IoT Nexus";
    return () => {
      document.title = "IoT Nexus";
    };
  }, [pathname, title]);
  useEffect(() => {
    const query = matchMedia("(min-width: 64rem)");
    function close() {
      drawer.current?.close();
    }
    query.addEventListener("change", close);
    return () => query.removeEventListener("change", close);
  }, []);
  async function logout(all = false) {
    setBusy(true);
    try {
      await api(all ? "auth/logout-all" : "auth/logout", {});
      end();
    } catch (err) {
      if (err instanceof RequestError && err.status === 401) end();
      else setFailure("Sign out failed. Please retry.");
    } finally {
      setBusy(false);
    }
  }
  function sidebar(small: boolean, mobile = false) {
    return (
      <div className="flex h-full flex-col overflow-y-auto bg-[#0d2140] text-white">
        <div
          className={
            "h-20 shrink-0 flex items-center " +
            (small ? "justify-center" : "px-6 justify-between")
          }
        >
          <Brand compact={small} />
          {mobile && (
            <button
              className="icon-btn hover:!bg-white/10"
              aria-label="Close menu"
              onClick={() => drawer.current?.close()}
            >
              <X />
            </button>
          )}
        </div>
        <nav aria-label="Workspace" className="flex-1 px-3 pb-4">
          {groups.map((group) => (
            <div key={group.name} className="mb-5">
              {small ? (
                <div className="my-3 border-t border-white/10" />
              ) : (
                <p className="px-3 py-2 text-[10px] font-semibold uppercase tracking-[.16em] text-[#91aaca]">
                  {group.name}
                </p>
              )}
              {group.items
                .filter((i) => i.path !== "/admin" || isAdmin)
                .map(({ path, name, icon: Icon }) => (
                  <NavLink
                    key={path}
                    aria-label={name}
                    title={small ? name : undefined}
                    to={path}
                    onClick={() => drawer.current?.close()}
                    className={({ isActive }) =>
                      "my-1 flex items-center min-h-11 rounded-lg px-3 gap-3 font-medium text-[13px] transition-colors " +
                      (small ? "justify-center " : "") +
                      (isActive
                        ? "bg-[#1b60db] text-white"
                        : "text-blue-100 hover:bg-white/10")
                    }
                  >
                    <Icon size={19} />
                    {!small && name}
                  </NavLink>
                ))}
            </div>
          ))}
        </nav>
        <div className="border-t border-white/10 p-3">
          <Link
            to="/#health"
            aria-label="System health"
            title="System health"
            className={
              "flex items-center gap-3 rounded-lg p-3 text-sm text-teal-300 hover:bg-white/10 " +
              (small ? "justify-center" : "")
            }
          >
            <Activity size={19} />
            {!small && (
              <>
                System health
                <ArrowUpRight className="ml-auto" size={16} />
              </>
            )}
          </Link>
        </div>
      </div>
    );
  }
  return (
    <div className="flex min-h-dvh">
      <a
        href="#content"
        className="sr-only focus:not-sr-only focus:fixed z-50 bg-surface"
      >
        Skip to content
      </a>
      <aside
        className={
          "hidden lg:block sticky top-0 h-dvh shrink-0 " +
          (compact ? "w-20" : "w-62")
        }
      >
        {sidebar(compact)}
      </aside>
      <dialog
        aria-label="Navigation"
        ref={drawer}
        className="w-72"
        onClick={(e) => {
          if (e.target === drawer.current) drawer.current.close();
        }}
      >
        {sidebar(false, true)}
      </dialog>
      <div className="min-w-0 flex-1">
        <header className="sticky top-0 z-20 h-17 flex items-center px-3 sm:px-7 bg-surface border-b border-line">
          <button
            className="icon-btn lg:hidden!"
            aria-label="Open menu"
            onClick={() => drawer.current?.showModal()}
          >
            <Menu />
          </button>
          <button
            className="icon-btn hidden! lg:inline-flex!"
            aria-label={compact ? "Expand sidebar" : "Collapse sidebar"}
            aria-expanded={!compact}
            onClick={() => {
              save("sidebar", compact ? "full" : "compact");
              setCompact(!compact);
            }}
          >
            {compact ? <PanelLeftOpen /> : <PanelLeftClose />}
          </button>
          <span className="text-sm font-semibold ml-2 truncate">{title}</span>
          <div className="ml-auto flex items-center">
            {prefs.notifications !== false && (
              <NotificationBell feed={alerts} />
            )}
            <ThemeButton />
            <Link
              to="/account"
              className="flex items-center gap-2 sm:mx-3 p-1"
              aria-label="My profile"
            >
              <span className="tile !rounded-full !size-9 font-bold text-sm">
                {user.displayName.slice(0, 1).toUpperCase()}
              </span>
              <span className="hidden sm:block truncate max-w-40 text-sm font-semibold">
                {user.displayName}
              </span>
            </Link>
            <button
              aria-label="Sign out"
              title="Sign out"
              className="icon-btn"
              disabled={busy}
              onClick={() => logout()}
            >
              <LogOut />
            </button>
          </div>
        </header>
        <main
          ref={main}
          tabIndex={-1}
          id="content"
          className="mx-auto max-w-[1480px] grid grid-cols-1 gap-5 p-4 sm:p-7 xl:p-9 outline-none! [overflow-wrap:anywhere]"
        >
          {prefs.error && <p role="alert">{prefs.error}</p>}
          {failure && (
            <p role="alert" className="text-negative">
              {failure}
            </p>
          )}
          <Routes>
            <Route
              path="/alerts"
              element={
                <Suspense fallback={<Pending />}>
                  <Alerts feed={alerts} />
                </Suspense>
              }
            />
            <Route
              path="/dashboard"
              element={
                <Suspense fallback={<Pending />}>
                  <Dashboard alerts={<AlertStats feed={alerts} />} />
                </Suspense>
              }
            />
            <Route
              path="/devices"
              element={
                <Suspense fallback={<Pending />}>
                  <Devices />
                </Suspense>
              }
            />
            <Route
              path="/devices/:id"
              element={
                <Suspense fallback={<Pending />}>
                  <DeviceDetails />
                </Suspense>
              }
            />
            <Route
              path="/simulation"
              element={
                <Suspense fallback={<Pending />}>
                  <VirtualLab />
                </Suspense>
              }
            />
            <Route
              path="/automation"
              element={
                <Suspense fallback={<Pending />}>
                  <Automation owner={user.id} />
                </Suspense>
              }
            />
            {views.map(({ path, Page }) => (
              <Route
                key={path}
                path={path}
                element={
                  <Suspense fallback={<Pending />}>
                    <Page />
                  </Suspense>
                }
              />
            ))}
            <Route
              path="/admin"
              element={
                isAdmin ? (
                  <Admin />
                ) : (
                  <div className="panel">
                    <Empty
                      icon={ShieldCheck}
                      title="Administrator access required"
                    >
                      <Link to="/dashboard" className="link">
                        Back to dashboard
                      </Link>
                    </Empty>
                  </div>
                )
              }
            />
            <Route
              path="/account"
              element={
                <Account
                  session={session}
                  busy={busy}
                  logoutAll={() => logout(true)}
                />
              }
            />
            <Route
              path="*"
              element={
                <div className="panel">
                  <Empty title="Page not found" icon={Network}>
                    <Link className="link" to="/dashboard">
                      Go to dashboard
                    </Link>
                  </Empty>
                </div>
              }
            />
          </Routes>
        </main>
      </div>
    </div>
  );
}
