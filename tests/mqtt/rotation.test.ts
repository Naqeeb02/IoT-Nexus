import { it, expect } from "vitest";
import mqtt from "mqtt";
import { randomBytes, randomUUID } from "node:crypto";
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { once } from "node:events";

// A broker-only fixture. No publisher, API or database is involved.
it("reloads isolated broker credentials and rejects the superseded password", async () => {
  const socket = createServer().listen(0, "127.0.0.1");
  await once(socket, "listening");
  const port = (socket.address() as { port: number }).port;
  await new Promise<void>((done) => socket.close(() => done()));
  const url = "mqtt://127.0.0.1:" + port;
  mkdirSync(".local/mqtt", { recursive: true });
  const base = ".local/mqtt/rotation-" + randomUUID();
  const config = base + ".conf";
  const binary = (name: string) =>
    existsSync(".local/broker/" + name + ".exe")
      ? ".local/broker/" + name + ".exe"
      : name;
  const connect = (password: string) =>
    mqtt.connectAsync(url, {
      username: "api",
      password,
      reconnectPeriod: 0,
      connectTimeout: 2500,
    });
  const previous = randomBytes(24).toString("hex");
  for (const password of [previous, randomBytes(24).toString("hex")]) {
    const file = base + ".passwd";
    writeFileSync(file, "api:" + password + "\n", { mode: 0o600 });
    try {
      execFileSync(binary("mosquitto_passwd"), ["-U", file], {
        windowsHide: true,
        stdio: "pipe",
      });
    } catch {
      writeFileSync(file, "");
      throw Error("Fixture password setup failed");
    }
    writeFileSync(
      config,
      readFileSync("infrastructure/native.conf", "utf8")
        .replace("listener 1883", "listener " + port)
        .replace(".local/mqtt/passwords", file),
    );
    const broker = spawn(binary("mosquitto"), ["-c", config], {
      windowsHide: true,
      stdio: "ignore",
    });
    try {
      await expect
        .poll(
          async () => {
            const client = await connect(password).catch(() => undefined);
            if (!client) return false;
            await client.endAsync();
            return true;
          },
          { timeout: 8000 },
        )
        .toBe(true);
      if (password !== previous)
        await expect(connect(previous)).rejects.toThrow(
          /authori|credentials|refused/i,
        );
    } finally {
      if (broker.pid && broker.exitCode === null) {
        const exit = once(broker, "exit");
        broker.kill();
        await exit;
      }
    }
  }
}, 30000);
