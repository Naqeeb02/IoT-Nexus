import "dotenv/config";
import process from "node:process";
import { startBridge } from "./index.js";
const bridge = startBridge(
  process.env.MQTT_URL!,
  process.env.MQTT_TANK_PASSWORD!,
);
process.once("SIGINT", bridge.stop);
process.once("SIGTERM", bridge.stop);
