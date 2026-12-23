import { randomBytes } from "node:crypto";
import { execFileSync } from "node:child_process";
import {
  existsSync,
  readFileSync,
  writeFileSync,
  mkdirSync,
  renameSync,
} from "node:fs";
import { resolve } from "node:path";
import process from "node:process";
import { parse } from "dotenv";
const folder = resolve(".local/mqtt");
mkdirSync(folder, { recursive: true, mode: 0o700 });
let env = readFileSync(".env", "utf8");
const existing = parse(env);
function secret(key) {
  if (existing[key]) {
    if (!/^[A-Za-z0-9_-]{24,128}$/.test(existing[key]))
      throw Error("Check " + key + " format");
    return existing[key];
  }
  const value = randomBytes(32).toString("hex");
  const blank = new RegExp("^" + key + "=[ \\t]*$", "m");
  env = blank.test(env)
    ? env.replace(blank, key + "=" + value)
    : env + "\n" + key + "=" + value + "\n";
  return value;
}
const api = secret("MQTT_API_PASSWORD"),
  sim = secret("MQTT_SIM_PASSWORD");
if (api === sim) throw Error("Use distinct MQTT passwords");
const probe = randomBytes(24).toString("hex");
const file = resolve(folder, "staging");
writeFileSync(
  file,
  "api:" +
    api +
    "\nsimulator:" +
    sim +
    "\nprobe:" +
    probe +
    "\n" +
    (existing.MQTT_TANK_PASSWORD
      ? "tank:" + secret("MQTT_TANK_PASSWORD") + "\n"
      : ""),
  { mode: 0o600 },
);
try {
  const local = ".local/broker/mosquitto_passwd.exe";
  if (existsSync(local)) execFileSync(local, ["-U", file]);
  else if (process.argv.includes("--docker"))
    execFileSync("docker", [
      "run",
      "--rm",
      "-v",
      folder + ":/work",
      "--entrypoint",
      "mosquitto_passwd",
      "eclipse-mosquitto:2",
      "-U",
      "/work/staging",
    ]);
  else execFileSync("mosquitto_passwd", ["-U", file]);
  if (
    !readFileSync(file, "utf8")
      .split(/\r?\n/)
      .filter(Boolean)
      .every((line) => line.includes(":$"))
  )
    throw Error("Password conversion failed");
  renameSync(file, resolve(folder, "passwords"));
  writeFileSync(
    resolve(folder, "mosquitto_pub"),
    "-u probe\n-P " + probe + "\n",
    { mode: 0o600 },
  );
  writeFileSync(".env", env, { mode: 0o600 });
} finally {
  if (existsSync(file)) writeFileSync(file, "");
}
