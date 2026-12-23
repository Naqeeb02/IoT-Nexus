import { Settings } from "./Operations";
import { Link } from "react-router";
import { useData, type Session, type Summary, type Device } from "./api";
import { DeviceList } from "./DeviceList";
import { Heading, Pending, Failure, ThemeButton } from "./ui";

function Counts() {
  const { data, error, retry } = useData<Summary>("admin/summary");
  return error ? (
    <Failure text={error} retry={retry} />
  ) : data ? (
    <Link to="/admin" className="link block mt-3">
      {data.accounts} accounts · {data.devices} devices in total
    </Link>
  ) : (
    <Pending />
  );
}

export function Account({
  session,
  busy,
  logoutAll,
}: {
  session: Session;
  busy: boolean;
  logoutAll: () => void;
}) {
  const { user } = session;
  const { data, error, retry } = useData<Device[]>("devices");
  return (
    <>
      <Heading
        title="Profile & settings"
        description="Manage appearance and signed-in sessions."
      >
        <Link to="/dashboard" className="btn primary">
          Open dashboard
        </Link>
      </Heading>
      <Settings user={user} />
      <div className="grid gap-5 xl:grid-cols-2 items-start">
        <div className="panel p-6">
          <p className="eyebrow">
            {user.role === "ADMIN" ? "Administrator" : "Standard user"}
          </p>
          <h2 className="mt-3 text-xl font-semibold">{user.displayName}</h2>
          <p className="muted text-sm mt-1">{user.email}</p>
          {user.role === "ADMIN" && <Counts />}
          <div className="border-y border-line py-5 my-5">
            <h2 className="mb-3 text-sm font-semibold">Appearance</h2>
            <ThemeButton full />
          </div>
          <p className="muted text-sm mb-4">
            Session expires {new Date(session.expiresAt).toLocaleString()}
          </p>
          <button
            className="btn secondary text-negative"
            disabled={busy}
            onClick={logoutAll}
          >
            Sign out everywhere
          </button>
        </div>
        <div className="panel">
          <div className="flex items-center justify-between p-5 border-b border-line">
            <h2 className="font-semibold">
              {user.role === "ADMIN" ? "All devices" : "My devices"}
            </h2>
            <Link className="link" to="/devices">
              View all
            </Link>
          </div>
          {error ? (
            <Failure text={error} retry={retry} />
          ) : !data ? (
            <Pending />
          ) : data.length ? (
            <DeviceList devices={data.slice(0, 25)} />
          ) : (
            <p className="p-5 muted text-sm">No devices assigned yet.</p>
          )}
        </div>
      </div>
    </>
  );
}
