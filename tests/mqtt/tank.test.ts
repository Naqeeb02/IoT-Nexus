import { it, expect } from "vitest";
import { createHash, randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:net";
import { setTimeout as delay } from "node:timers/promises";
import { existsSync } from "node:fs";
import mqtt from "mqtt";
import { brokerFixture } from "./fixture.js";
import { startBridge } from "../../tinkercad-bridge/index.js";
import { stamp, tankTopics } from "@nexus/shared";
it("requires pairing, filters stale and duplicate packets, forwards equal samples and reconnects", async () => {
  const reservation = createServer().listen(0, "127.0.0.1");
  await once(reservation, "listening");
  const port = (reservation.address() as { port: number }).port;
  await new Promise<void>((done) => reservation.close(() => done()));
  const url = "mqtt://127.0.0.1:" + port;
  const { api, tank, config } = brokerFixture(port);
  const launch = () =>
    spawn(
      existsSync(".local/broker/mosquitto.exe")
        ? ".local/broker/mosquitto.exe"
        : "mosquitto",
      ["-c", config],
      { windowsHide: true },
    );
  let child = launch();
  const stop = async () => {
    if (child.exitCode === null && child.signalCode === null) {
      const exited = once(child, "exit");
      child.kill();
      await exited;
    }
  };
  const backend = mqtt.connect(url, { username: "api", password: api });
  backend.on("error", () => {});
  const bridge = startBridge(url, tank, 0);
  try {
    await once(bridge.server, "listening");
    const origin =
      "http://127.0.0.1:" + (bridge.server.address() as { port: number }).port;
    const key = randomUUID(),
      session = randomUUID();
    const send = async (data: object, secret: string = key) =>
      (
        await fetch(origin + "/sample", {
          method: "POST",
          headers: {
            Origin: "chrome-extension://" + "a".repeat(32),
            Authorization: secret,
          },
          body: JSON.stringify(data),
        })
      ).status;
    const ready = async () =>
      expect
        .poll(
          async () => backend.connected && (await fetch(origin + "/health")).ok,
          { timeout: 12000 },
        )
        .toBe(true);
    await ready();
    const rows: { session: string; id: string }[] = [];
    backend.on("message", (_, data) => rows.push(JSON.parse(data.toString())));
    await backend.subscribeAsync(tankTopics.sample);
    await backend.publishAsync(
      tankTopics.grant,
      JSON.stringify({
        session,
        digest: createHash("sha256").update(key).digest("hex"),
        expires: Date.now() + 60000,
      }),
      { qos: 1 },
    );
    await delay(300);
    const line =
      "Distance: 55.0 cm | Level: 50.0% | Condition: MEDIUM | Pump: ON";
    expect(await send({ ...stamp(), line }, "wrong")).toBe(401);
    expect(
      await send({ ...stamp(), line, timestamp: new Date(0).toISOString() }),
    ).toBe(422);
    expect(await send({ ...stamp(), line: "invalid" })).toBe(422);
    const msg = { ...stamp(), line };
    expect(await send(msg)).toBe(204);
    expect(await send(msg)).toBe(409);
    expect(await send({ ...stamp(), line })).toBe(204);
    await expect.poll(() => rows.length).toBe(2);
    expect(rows[0].session).toBe(session);
    await stop();
    await delay(500);
    expect(await send({ ...stamp(), line })).toBe(503);
    child = launch();
    await ready();
    await delay(300);
    expect(await send({ ...stamp(), line })).toBe(204);
    await expect.poll(() => rows.length).toBe(3);
    const request = { ...stamp(), line, controllable: true };
    const target = { ...stamp(), session, sampleId: request.id, level: 50 };
    backend.once("message", async () => {
      for (const payload of [
        { ...target, id: randomUUID(), session: randomUUID() },
        { ...target, id: randomUUID(), sampleId: randomUUID() },
        { ...target, id: randomUUID(), timestamp: new Date(0).toISOString() },
        { ...target, level: 110 },
        target,
      ])
        await backend.publishAsync(tankTopics.target, JSON.stringify(payload), {
          qos: 1,
        });
    });
    const response = await fetch(origin + "/sample", {
      method: "POST",
      headers: {
        Origin: "chrome-extension://" + "a".repeat(32),
        Authorization: key,
      },
      body: JSON.stringify(request),
    });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      id: target.id,
      distance: 55,
      timestamp: target.timestamp,
    });
    expect(await send(request)).toBe(409);
  } finally {
    bridge.stop();
    backend.end(true);
    await stop();
  }
}, 40000);
