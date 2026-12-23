import { config } from "dotenv";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import pgDriver from "pg";
import mqttClient from "mqtt";
import process from "node:process";
import { createServer, createConnection } from "node:net";
import { once } from "node:events";
import { spawn, execFileSync } from "node:child_process";
import { existsSync, openSync, closeSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { URL } from "node:url";
import { setTimeout, clearTimeout } from "node:timers";
const { fetch, AbortController } = globalThis;

const host = "127.0.0.1";
const env = { ...config({ quiet: true }).parsed, ...process.env };
const api = Number(env.API_PORT || 4000),
  web = Number(env.WEB_PORT || 5173);
const bin = resolve(
  ".local/node_modules/@embedded-postgres/windows-x64/native/bin",
);
const broker = resolve(".local/broker/mosquitto.exe");
const output = (s) => process.stdout.write(s + "\n");
const listening = async (port) => {
  const socket = createConnection({ host, port });
  try {
    await once(socket, "connect");
    return true;
  } catch (err) {
    if (err.code === "ECONNREFUSED") return false;
    throw err;
  } finally {
    socket.destroy();
  }
};
async function request(port, path) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const response = await fetch("http://" + host + ":" + port + path, {
      signal: controller.signal,
      redirect: "error",
    });
    return path === "/"
      ? (await response.text()).includes("<title>IoT Nexus</title>")
      : await response.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
async function waitFor(label, check, seconds = 25) {
  const deadline = Date.now() + seconds * 1000;
  do {
    if (await check()) return;
    await delay(700);
  } while (Date.now() < deadline);
  throw Error(label + " unavailable. Check .local logs and the assigned port.");
}
function start(name, executable, args) {
  const fd = openSync(".local/" + name + ".log", "a");
  try {
    const child = spawn(executable, args, {
      cwd: name === "frontend" ? resolve("frontend") : process.cwd(),
      windowsHide: true,
      detached: true,
      stdio: ["ignore", fd, fd],
    });
    child.unref();
    if (!child.pid) throw Error("Cannot start " + name);
    writeFileSync(".local/" + name + ".pid", String(child.pid));
    remember(name, child.pid);
    output("Started " + name + " (PID " + child.pid + ")");
  } finally {
    closeSync(fd);
  }
}
function processes() {
  return JSON.parse(
    execFileSync(
      "powershell.exe",
      [
        "-NoProfile",
        "-NonInteractive",
        "-Command",
        "ConvertTo-Json -Compress -InputObject @(Get-CimInstance Win32_Process -Filter \"Name='node.exe' OR Name='mosquitto.exe' OR Name='postgres.exe'\" | Select-Object ProcessId,ParentProcessId,ExecutablePath,CommandLine,@{n='Born';e={$_.CreationDate.ToUniversalTime().Ticks.ToString()}})",
      ],
      { encoding: "utf8" },
    ),
  );
}
const ownership = resolve(".local/owned.json");
function records() {
  return existsSync(ownership)
    ? JSON.parse(readFileSync(ownership, "utf8"))
    : {};
}
function identity(p) {
  return createHash("sha256")
    .update(
      JSON.stringify([
        process.cwd(),
        p.ProcessId,
        p.Born,
        p.ExecutablePath,
        p.CommandLine,
      ]),
    )
    .digest("hex");
}
function remember(name, pid) {
  const p = processes().find((p) => p.ProcessId === pid);
  if (!p?.Born || !p.ExecutablePath || !p.CommandLine)
    throw Error("Cannot identify started " + name + ". Check .local logs.");
  writeFileSync(
    ownership,
    JSON.stringify({ ...records(), [name]: identity(p) }),
  );
}
function postgresPid() {
  return Number(
    readFileSync(resolve(".local/data/postmaster.pid"), "utf8").split("\n")[0],
  );
}
async function stopOwned() {
  const owned = records();
  for (const name of [
    "frontend",
    "bridge",
    "simulator",
    "backend",
    "broker",
    "database",
  ]) {
    const all = processes();
    const p = all.find((item) => identity(item) === owned[name]);
    if (!p) continue;
    if (name === "database") {
      if (postgresPid() !== p.ProcessId)
        throw Error("Database identity changed. Shutdown cancelled.");
      execFileSync(
        resolve(bin, "pg_ctl.exe"),
        ["-D", resolve(".local/data"), "-m", "fast", "-w", "stop"],
        { windowsHide: true, stdio: "inherit" },
      );
    } else {
      const tree = [p];
      for (const parent of tree)
        tree.push(
          ...all.filter(
            (c) =>
              c.ParentProcessId === parent.ProcessId &&
              c.Born >= parent.Born &&
              c.ExecutablePath?.toLowerCase() ===
                process.execPath.toLowerCase() &&
              !tree.includes(c),
          ),
        );
      for (const child of tree) {
        const id = Number(child.ProcessId),
          born = BigInt(child.Born);
        execFileSync(
          "powershell.exe",
          [
            "-NoProfile",
            "-NonInteractive",
            "-Command",
            "$ErrorActionPreference='Stop'; $p=Get-CimInstance Win32_Process -Filter 'ProcessId=" +
              id +
              "'; if ($p -and $p.CreationDate.ToUniversalTime().Ticks.ToString() -eq '" +
              born +
              "') { Stop-Process -Id " +
              id +
              " -ErrorAction Stop }",
          ],
          { windowsHide: true },
        );
      }
    }
    output("Stopped project " + name);
    delete owned[name];
    writeFileSync(ownership, JSON.stringify(owned));
  }
}
async function ready() {
  const client = new pgDriver.Client({
    connectionString: env.DATABASE_URL,
    connectionTimeoutMillis: 4000,
    query_timeout: 4000,
  });
  try {
    await client.connect();
    await client.query("SELECT 1");
  } catch {
    throw Error(
      "PostgreSQL login or query failed. Check local database configuration.",
    );
  } finally {
    await client.end();
  }
  try {
    const probe = await mqttClient.connectAsync(env.MQTT_URL, {
      username: "api",
      password: env.MQTT_API_PASSWORD,
      reconnectPeriod: 0,
      connectTimeout: 5000,
      clean: true,
    });
    await probe.endAsync();
  } catch {
    throw Error(
      "Mosquitto authentication failed. Check local MQTT configuration.",
    );
  }
}
const isHealth = (h) =>
  ["database", "mqtt", "simulator"].every((k) => typeof h?.[k] === "boolean");
async function main() {
  if (
    process.platform !== "win32" ||
    !existsSync(".local/data/PG_VERSION") ||
    !existsSync(broker) ||
    !existsSync(".env")
  )
    throw Error(
      "This launcher needs the provisioned Windows checkout, existing .local data and .env.",
    );
  const pg = new URL(env.DATABASE_URL),
    mqtt = new URL(env.MQTT_URL);
  const dbPort = Number(pg.port || 5432),
    brokerPort = Number(mqtt.port || 1883);
  if (
    ![pg, mqtt].every((url) => [host, "localhost"].includes(url.hostname)) ||
    !readFileSync("infrastructure/native.conf", "utf8")
      .split(/\r?\n/)
      .includes("listener " + brokerPort + " " + host) ||
    mqtt.protocol !== "mqtt:"
  )
    throw Error(
      "Expected native loopback PostgreSQL and a matching Mosquitto listener.",
    );
  if (
    new Set([dbPort, brokerPort, api, web, 45173]).size !== 5 ||
    ![dbPort, brokerPort, api, web].every(
      (p) => Number.isInteger(p) && p > 0 && p <= 65535,
    )
  )
    throw Error("Conflicting or invalid application ports.");
  const dbUp = await listening(dbPort),
    mqttUp = await listening(brokerPort),
    apiUp = await listening(api),
    webUp = await listening(web);
  if (apiUp && !isHealth(await request(api, "/health")))
    throw Error("Port " + api + " is occupied by an unrecognized API.");
  if (webUp && !(await request(web, "/")))
    throw Error("Port " + web + " is occupied by an unrecognized web server.");
  const running = processes();
  const owned = records();
  const starting = (name) => running.some((p) => identity(p) === owned[name]);
  if (
    !webUp &&
    (starting("frontend") ||
      running.some((p) =>
        p.CommandLine?.toLowerCase().includes(
          resolve("node_modules/vite/bin/vite.js").toLowerCase(),
        ),
      ))
  )
    throw Error(
      "Vite already running or starting. Check the web port and .local/frontend.log.",
    );
  if (!apiUp && starting("backend"))
    throw Error("Backend process already exists. Check .local/backend.log.");
  const listeners = JSON.parse(
    execFileSync(
      "powershell.exe",
      [
        "-NoProfile",
        "-NonInteractive",
        "-Command",
        "ConvertTo-Json -Compress -InputObject @(Get-NetTCPConnection -State Listen | Where-Object { $_.LocalAddress -in '0.0.0.0','127.0.0.1','::' } | Select-Object LocalPort,OwningProcess)",
      ],
      { encoding: "utf8" },
    ),
  );
  for (const [port, up, path] of [
    [dbPort, dbUp, resolve(bin, "postgres.exe")],
    [brokerPort, mqttUp, broker],
  ]) {
    const own = running.filter(
      (p) => p.ExecutablePath?.toLowerCase() === path.toLowerCase(),
    );
    const matches = own.some((p) =>
      listeners.some(
        (l) => l.LocalPort === port && l.OwningProcess === p.ProcessId,
      ),
    );
    if (up ? !matches : own.length > 0)
      throw Error(
        "Port " +
          port +
          " or its native process is busy. No duplicate started.",
      );
  }
  if (!dbUp) {
    execFileSync(
      resolve(bin, "pg_ctl.exe"),
      [
        "-D",
        "data",
        "-o",
        "-h 127.0.0.1 -p " + dbPort,
        "-l",
        "postgres.log",
        "-w",
        "start",
      ],
      // The postmaster must not keep the launcher's redirected pipes open.
      { cwd: resolve(".local"), windowsHide: true, stdio: "ignore" },
    );
    remember("database", postgresPid());
  }
  if (!mqttUp) start("broker", broker, ["-c", "infrastructure/native.conf"]);
  await waitFor("Mosquitto", () => listening(brokerPort));
  await ready();
  const npm = (...args) =>
    execFileSync(process.execPath, [env.npm_execpath, ...args], {
      stdio: "inherit",
    });
  if (!apiUp || !webUp) {
    if (
      running.some(
        (p) =>
          p.CommandLine?.includes(process.cwd()) &&
          p.CommandLine.includes("concurrently.js"),
      )
    )
      throw Error(
        "Development stack already starting. Retry after it settles.",
      );
    npm("run", "prepare");
  }
  if (!apiUp)
    start("backend", process.execPath, [
      "--watch-path=" + resolve("backend/src"),
      "--watch-path=" + resolve("shared/dist"),
      "--import",
      "tsx",
      resolve("backend/src/index.ts"),
    ]);
  await waitFor("API, database or MQTT", async () => {
    const h = await request(api, "/health");
    return isHealth(h) && h.database && h.mqtt;
  });
  if (!(await request(api, "/health"))?.simulator) {
    const active = processes().some(
      (p) =>
        p.CommandLine?.includes(process.cwd()) &&
        /simulator[\\/]((src|dist)[\\/])?index\.|run (dev|start) -w simulator/.test(
          p.CommandLine || "",
        ),
    );
    if (!active && !starting("simulator"))
      start("simulator", process.execPath, [
        "--watch-path=" + resolve("simulator/src"),
        "--watch-path=" + resolve("shared/dist"),
        "--import",
        "tsx",
        resolve("simulator/src/index.ts"),
      ]);
  }
  if (env.MQTT_TANK_PASSWORD) {
    if (await listening(41883)) {
      if (!starting("bridge"))
        throw Error("Tank bridge port 41883 is occupied.");
    } else if (!starting("bridge"))
      start("bridge", process.execPath, [
        "--import",
        "tsx",
        resolve("tinkercad-bridge/start.ts"),
      ]);
    await waitFor(
      "Tank bridge",
      async () => (await request(41883, "/health"))?.service === "nexus-tank",
    );
  }
  if (!webUp)
    start("frontend", process.execPath, [
      resolve("node_modules/vite/bin/vite.js"),
    ]);
  await waitFor("Web client", () => request(web, "/"));
  await waitFor("Proxied health", async () => {
    const h = await request(web, "/health");
    return h?.database === true && h.mqtt === true && h.simulator === true;
  });
  output(
    "Verified PostgreSQL, Mosquitto, simulator, API and frontend at http://" +
      host +
      ":" +
      web,
  );
}
// A loopback lock prevents simultaneous launches from racing on unbound ports.
const lock = createServer((socket) => socket.destroy());
try {
  lock.listen(45173, host);
  await once(lock, "listening");
  if (process.argv.includes("--stop")) await stopOwned();
  else await main();
} catch (error) {
  process.stderr.write(
    (error.code === "EADDRINUSE"
      ? "Launcher busy on 45173. Retry later."
      : error.message) + "\n",
  );
  process.exitCode = 1;
} finally {
  lock.close();
}
