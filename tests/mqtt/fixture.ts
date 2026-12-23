import { execFileSync } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";

// Never use development broker passwords, even on an isolated port.
export function brokerFixture(port: number) {
  if (port === 1883) throw Error("Reserved development port");
  mkdirSync(".local/mqtt", { recursive: true });
  const path = ".local/mqtt/fixture-" + randomUUID();
  const config = path + ".conf";
  const api = randomBytes(32).toString("hex");
  const tank = randomBytes(32).toString("hex");
  const simulator = randomBytes(32).toString("hex");
  writeFileSync(
    path,
    "api:" + api + "\nsimulator:" + simulator + "\ntank:" + tank + "\n",
    {
      flag: "wx",
    },
  );
  try {
    const binary = ".local/broker/mosquitto_passwd.exe";
    execFileSync(
      existsSync(binary) ? binary : "mosquitto_passwd",
      ["-U", path],
      { windowsHide: true },
    );
  } catch {
    writeFileSync(path, "");
    throw Error("Cannot create isolated broker credentials");
  }
  writeFileSync(
    config,
    readFileSync("infrastructure/native.conf", "utf8")
      .replace("listener 1883", "listener " + port)
      .replace(".local/mqtt/passwords", path),
  );
  return { config, api, simulator, tank };
}
