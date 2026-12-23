import { randomBytes } from "node:crypto";
import { execFileSync } from "node:child_process";
import { readFileSync, appendFileSync, writeFileSync } from "node:fs";
import { parse } from "dotenv";
const file = ".local/mqtt/passwords",
  env = parse(readFileSync(".env"));
if (env.MQTT_TANK_PASSWORD || /^tank:/m.test(readFileSync(file, "utf8")))
  throw Error("Existing tank credentials found. No change made.");
const key = randomBytes(32).toString("hex"),
  tmp = ".local/mqtt/tank-" + randomBytes(12).toString("hex");
writeFileSync(tmp, "tank:" + key + "\n", { flag: "wx", mode: 0o600 });
try {
  execFileSync(".local/broker/mosquitto_passwd.exe", ["-U", tmp], {
    windowsHide: true,
  });
  const entry = readFileSync(tmp, "utf8").trim();
  if (!/^tank:\$/.test(entry)) throw Error("Password conversion failed");
  appendFileSync(file, "\n" + entry + "\n");
  appendFileSync(".env", "\nMQTT_TANK_PASSWORD=" + key + "\n");
} finally {
  writeFileSync(tmp, "");
}
