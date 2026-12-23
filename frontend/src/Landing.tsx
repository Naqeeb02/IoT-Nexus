import { useState, useEffect } from "react";
import { Link } from "react-router";
import { healthSchema, type Health } from "@nexus/shared";
import {
  ArrowRight,
  Server,
  Database,
  RadioTower,
  Cpu,
  RefreshCw,
} from "lucide-react";
import { Brand, ThemeButton } from "./ui";
import { NetworkArt } from "./NetworkArt";
async function readHealth() {
  try {
    const response = await fetch("/health", {
      signal: AbortSignal.timeout(6500),
    });
    if (response.status === 200 || response.status === 503)
      return healthSchema.parse(await response.json());
  } catch {
    /* Network or invalid response. Dependency state is unknown. */
  }
  return null;
}

export function Landing() {
  const [health, setHealth] = useState<Health | null>();
  const [checking, setChecking] = useState(true);
  async function check() {
    setChecking(true);
    setHealth(await readHealth());
    setChecking(false);
  }
  useEffect(() => {
    void check();
    if (window.location.hash === "#health")
      document.getElementById("health")?.scrollIntoView();
    else window.scrollTo(0, 0);
  }, []);
  const services = [
    ["Backend API", health === undefined ? undefined : health !== null],
    ["PostgreSQL", health?.database],
    ["MQTT broker", health?.mqtt],
    ["Simulator", health?.simulator],
  ] as const;

  return (
    <div className="min-h-screen">
      <header className="border-b border-line bg-surface">
        <nav
          className="wrap flex h-19 items-center justify-between gap-2"
          aria-label="Public navigation"
        >
          <Brand />
          <div className="flex items-center gap-2 sm:gap-5">
            <a
              href="#health"
              className="hidden sm:block text-sm font-medium muted"
            >
              System health
            </a>
            <ThemeButton />
            <Link className="btn primary" to="/login">
              Sign in <ArrowRight className="hidden sm:block" />
            </Link>
          </div>
        </nav>
      </header>
      <main>
        <div className="hero border-b border-line">
          <div className="wrap grid items-center gap-2 py-10 sm:py-14 lg:grid-cols-2 lg:py-12">
            <div className="z-1">
              <p className="eyebrow flex items-center gap-2">
                <span className="h-0.5 w-6 bg-teal-500" />
                IoT management platform
              </p>
              <h1 className="mt-5 text-[clamp(2.5rem,5vw,4.3rem)] leading-[1.08] font-bold tracking-[-.055em]">
                Your IoT network,
                <br />
                <span className="text-accent">in one place.</span>
              </h1>
              <p className="mt-5 max-w-[29rem] text-base sm:text-lg muted leading-relaxed">
                Explore your devices, inspect sensor configurations and check
                service health from one local workspace.
              </p>
              <div className="mt-7 flex flex-wrap gap-3">
                <Link className="btn primary" to="/dashboard">
                  Open dashboard <ArrowRight />
                </Link>
                <Link className="btn secondary" to="/register">
                  Create account
                </Link>
              </div>
            </div>
            <div className="mx-auto w-full max-w-[360px] sm:max-w-[420px] lg:max-w-none">
              <NetworkArt />
            </div>
          </div>
        </div>
        <section className="wrap py-9" id="health">
          <div className="flex flex-wrap justify-between items-center gap-3 mb-5">
            <h2 className="text-xl sm:text-2xl font-bold tracking-tight">
              System health
            </h2>
            <button
              className="btn secondary"
              disabled={checking}
              onClick={check}
            >
              <RefreshCw
                className={checking ? "motion-safe:animate-spin" : ""}
              />
              {checking ? "Checking…" : "Check again"}
            </button>
          </div>
          <ul
            className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4"
            aria-live="polite"
          >
            {services.map(([name, ok], i) => {
              const Icon = [Server, Database, RadioTower, Cpu][i];
              return (
                <li key={name} className="panel flex gap-4 items-center p-5">
                  <span className="tile">
                    <Icon />
                  </span>
                  <div>
                    <p className="font-semibold text-sm">{name}</p>
                    <p
                      className={
                        "flex items-center gap-2 mt-1 text-sm " +
                        (ok === undefined
                          ? "muted"
                          : ok
                            ? "text-positive"
                            : "text-negative")
                      }
                    >
                      <span className="size-2 rounded-full bg-current" />
                      {ok === undefined
                        ? "Unknown"
                        : ok
                          ? "Online"
                          : "Unavailable"}
                    </p>
                  </div>
                </li>
              );
            })}
          </ul>
          <p className="mt-4 text-sm muted">
            Each check queries PostgreSQL and waits for a simulator reply over
            MQTT.
          </p>
        </section>
      </main>
    </div>
  );
}
