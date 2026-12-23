import { config } from "dotenv";
import { fileURLToPath } from "node:url";
import { startTransport } from "./transport.js";
import { connectDatabase, databaseHealthy } from "./database.js";
import { deviceService } from "./services/devices.js";
import { log } from "./logger.js";
import { createApp } from "./app.js";
import { authService, authSettings } from "./services/auth.js";
import { simulatorProbe } from "./probe.js";
import { monitoring } from "./services/monitor.js";
import { liveFeed } from "./live.js";

config({
  path: fileURLToPath(new URL("../../.env", import.meta.url)),
  quiet: true,
});
const { DATABASE_URL, MQTT_URL, API_PORT = "4000" } = process.env;
if (!DATABASE_URL || !MQTT_URL)
  throw Error("Configure DATABASE_URL and MQTT_URL in the root .env");
const db = connectDatabase(DATABASE_URL);
const database = () => databaseHealthy(db);
const auth = authService(db, authSettings(process.env));
const monitor = monitoring(db);
const feed = liveFeed(auth, monitor, db);
const transport = startTransport(
  db,
  MQTT_URL,
  process.env.MQTT_API_PASSWORD,
  feed.changed,
);
const broker = transport.client;
const probe = simulatorProbe(broker);
const app = createApp(
  async () => {
    const [available, simulator] = await Promise.all([database(), probe()]);
    return { database: available, mqtt: broker.connected, simulator };
  },
  database,
  deviceService(db, feed.changed),
  auth,
  transport,
  monitor,
  db,
);
const server = app.listen(Number(API_PORT), "127.0.0.1", () =>
  log("info", "api.started", { port: Number(API_PORT) }),
);
feed.attach(server);
function stop() {
  void feed.close();
  transport.stop();
  void db.$disconnect();
}
process.once("SIGINT", stop);
process.once("SIGTERM", stop);
