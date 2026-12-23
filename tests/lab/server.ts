import { startBridge } from "../../tinkercad-bridge/index.js";
import { fork, spawn } from "node:child_process";
import { createServer } from "node:http";
import { once } from "node:events";
import { existsSync } from "node:fs";
import { brokerFixture } from "../mqtt/fixture.js";
import express from "express";
import { resolve } from "node:path";
import { migratedDatabase } from "../database/setup.js";
import { seedDevelopment } from "../../backend/prisma/fixtures.js";
import { seedAccounts } from "../../backend/prisma/demo.js";
import { createApp } from "../../backend/src/app.js";
import { authService, authSettings } from "../../backend/src/services/auth.js";
import { monitoring } from "../../backend/src/services/monitor.js";
import { deviceService } from "../../backend/src/services/devices.js";
import { liveFeed } from "../../backend/src/live.js";
import { startTransport } from "../../backend/src/transport.js";
import { databaseHealthy } from "../../backend/src/database.js";
import { simulatorProbe } from "../../backend/src/probe.js";

const { db } = await migratedDatabase();
if (process.argv.includes("--fixtures")) {
  const { device } = await seedDevelopment(db);
  await seedAccounts(db, process.env, device.id);
}
const reservation = createServer().listen(0, "127.0.0.1");
await once(reservation, "listening");
const port = (reservation.address() as { port: number }).port;
await new Promise<void>((done) => reservation.close(() => done()));
const { config: conf, api, simulator, tank } = brokerFixture(port);
const broker = spawn(
  existsSync(".local/broker/mosquitto.exe")
    ? ".local/broker/mosquitto.exe"
    : "mosquitto",
  ["-c", conf],
  { windowsHide: true, stdio: "inherit" },
);
const endpoint = "mqtt://127.0.0.1:" + port;
if (process.argv.includes("--tank")) startBridge(endpoint, tank);
const sim = fork("simulator/src/index.ts", [], {
  execArgv: ["--import", "tsx"],
  env: { ...process.env, MQTT_URL: endpoint, MQTT_SIM_PASSWORD: simulator },
});
process.once("disconnect", () => {
  sim.kill();
  broker.kill();
  process.exit();
});
const root = express();
const server = createServer(root).listen(0, "127.0.0.1");
await once(server, "listening");
const origin =
  "http://127.0.0.1:" + (server.address() as { port: number }).port;
const auth = authService(
  db,
  authSettings({
    ...process.env,
    WEB_ORIGIN: undefined,
    WEB_PORT: new URL(origin).port,
  }),
);
const monitor = monitoring(db),
  feed = liveFeed(auth, monitor, db);
const transport = startTransport(db, endpoint, api, feed.changed);
const probe = simulatorProbe(transport.client);
root.use(express.static("frontend/dist"));
root.get(/^\/(?!api(?:\/|$)|health(?:\/|$)).*/, (_req, res) =>
  res.sendFile(resolve("frontend/dist/index.html")),
);
root.use(
  createApp(
    async () => ({
      mqtt: transport.client.connected,
      database: await databaseHealthy(db),
      simulator: await probe(),
    }),
    () => databaseHealthy(db),
    deviceService(db, feed.changed),
    auth,
    transport,
    monitor,
    db,
  ),
);
feed.attach(server);
process.send?.(origin);
