import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link, Navigate, useLocation } from "react-router";
import { api, RequestError, message, type Session } from "./api";
import { Workspace } from "./Workspace";
import { Brand, ThemeButton, Pending, Failure } from "./ui";
const button = "btn primary";
const link = "link";
function Form({
  register,
  complete,
}: {
  register: boolean;
  complete: (s: Session) => void;
}) {
  const { state } = useLocation();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const password = String(data.get("password"));
    if (register && password !== data.get("confirm"))
      return setError("Passwords do not match.");
    if (
      register &&
      (!String(data.get("displayName")).trim() || !password.trim())
    )
      return setError("Enter a name and password containing more than spaces.");
    data.delete("confirm");
    setBusy(true);
    setError("");
    try {
      complete(
        await api<Session>(
          register ? "auth/register" : "auth/login",
          Object.fromEntries(data),
        ),
      );
    } catch (err) {
      setError(message(err));
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <h1 className="text-3xl font-semibold tracking-tight">
        {register ? "Create an account" : "Sign in"}
      </h1>
      <p className="mt-2 text-sm muted">
        {register
          ? "New accounts receive standard user access."
          : "Access your IoT Nexus account and devices."}
      </p>
      <form className="mt-7 grid gap-4" onSubmit={submit}>
        {register && (
          <label>
            Display name
            <input
              name="displayName"
              autoComplete="name"
              maxLength={100}
              required
            />
          </label>
        )}
        <label>
          Email address
          <input
            name="email"
            type="email"
            autoComplete="username"
            maxLength={254}
            required
          />
        </label>
        <label>
          Password
          <input
            type="password"
            name="password"
            autoComplete={register ? "new-password" : "current-password"}
            minLength={register ? 12 : 1}
            maxLength={128}
            required
          />
          {register && (
            <span className="mt-1 block text-xs font-normal muted">
              Use 12 to 128 characters.
            </span>
          )}
        </label>
        {register && (
          <label>
            Confirm password
            <input
              type="password"
              name="confirm"
              autoComplete="new-password"
              required
            />
          </label>
        )}
        {error && (
          <p role="alert" className="text-sm text-negative">
            {error}
          </p>
        )}
        <button className={button} disabled={busy}>
          {busy ? "Please wait…" : register ? "Create account" : "Sign in"}
        </button>
      </form>
      <p className="mt-6 text-center text-sm">
        {register ? "Already registered? " : "New to IoT Nexus? "}
        <Link
          className={link}
          state={state}
          to={register ? "/login" : "/register"}
        >
          {register ? "Sign in" : "Create account"}
        </Link>
      </p>
    </>
  );
}

export function AuthPages() {
  const { pathname, state } = useLocation();
  const [session, setSession] = useState<Session | null>();
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const revision = useRef(0);
  const channel = useRef<BroadcastChannel | null>(null);
  function change(value: Session | null) {
    revision.current++;
    setError("");
    setNotice("");
    setSession(value);
    channel.current?.postMessage("changed");
  }
  useEffect(() => {
    async function refresh() {
      const sequence = ++revision.current;
      try {
        const result = await api<Session>("auth/me");
        if (sequence === revision.current) {
          setSession(result);
          setError("");
        }
      } catch (err) {
        if (sequence !== revision.current) return;
        setSession(null);
        setError(
          err instanceof RequestError && err.status === 401 ? "" : message(err),
        );
      }
    }
    channel.current = new BroadcastChannel("nexus-session");
    channel.current.onmessage = () => {
      setSession(undefined);
      void refresh();
    };
    const expired = () => {
      change(null);
      setNotice("Session expired. Please sign in again.");
    };
    window.addEventListener("nexus-expired", expired);
    void refresh();
    window.addEventListener("pageshow", refresh);
    window.addEventListener("focus", refresh);
    return () => {
      revision.current++;
      channel.current?.close();
      window.removeEventListener("nexus-expired", expired);
      window.removeEventListener("focus", refresh);
      window.removeEventListener("pageshow", refresh);
    };
  }, []);
  useEffect(() => {
    if (!session) return;
    const timer = setTimeout(
      () => {
        change(null);
        setNotice("Session expired. Please sign in again.");
      },
      Math.max(0, Date.parse(session.expiresAt) - Date.now()),
    );
    return () => clearTimeout(timer);
  }, [session]);

  const form = pathname === "/login" || pathname === "/register";
  if (session && !error) {
    if (form)
      return (
        <Navigate
          to={
            typeof state?.from === "string" &&
            /^\/(dashboard|devices|simulation|automation|topology|alerts|analytics|activity|account|admin)(\/[^/]*)?$/.test(
              state.from,
            )
              ? state.from
              : "/account"
          }
          replace
        />
      );
    return (
      <Workspace
        key={session.user.id + session.user.role}
        session={session}
        end={() => change(null)}
      />
    );
  }
  if (!form && session === null && !error)
    return <Navigate to="/login" state={{ from: pathname }} replace />;
  return (
    <main className="hero min-h-dvh px-5 py-9">
      <div className="max-w-md mx-auto">
        <div className="mb-7 flex justify-between items-center">
          <Brand />
          <ThemeButton />
        </div>
        <section className="panel p-6 sm:p-9">
          {notice && (
            <p role="status" className="mb-4 text-sm">
              {notice}
            </p>
          )}
          {error ? (
            <Failure text={error} retry={() => window.location.reload()} />
          ) : session === undefined ? (
            <Pending text="Checking session…" />
          ) : (
            <Form
              key={pathname}
              register={pathname === "/register"}
              complete={change}
            />
          )}
        </section>
        <Link className="link block text-center mt-6" to="/#health">
          System health
        </Link>
      </div>
    </main>
  );
}
