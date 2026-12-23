import { config } from "dotenv";
import { fileURLToPath } from "node:url";
import { startSimulator } from "./transport.js";

config({
  path: fileURLToPath(new URL("../../.env", import.meta.url)),
  quiet: true,
});
if (!process.env.MQTT_URL) throw Error("Configure MQTT_URL in the root .env");
const simulator = startSimulator(
  process.env.MQTT_URL,
  process.env.MQTT_SIM_PASSWORD,
);
process.once("SIGINT", simulator.stop);
process.once("SIGTERM", simulator.stop);
