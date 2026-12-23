import { it, expect } from "vitest";
import { spawn, type ChildProcess } from "node:child_process";
import { existsSync } from "node:fs";
import { brokerFixture } from "./fixture.js";
import { createServer } from "node:net";
import { once } from "node:events";
import { randomUUID } from "node:crypto";
import { setTimeout as wait } from "node:timers/promises";
import mqtt from "mqtt";
import request from "supertest";
import { migratedDatabase } from "../database/setup.js";
import { startTransport } from "../../backend/src/transport.js";
import { deviceService } from "../../backend/src/services/devices.js";
import { authService, authSettings } from "../../backend/src/services/auth.js";
import { createApp } from "../../backend/src/app.js";
import { databaseHealthy } from "../../backend/src/database.js";
import { simulatorProbe } from "../../backend/src/probe.js";
import { topic, stamp } from "@nexus/shared";

async function stop(child?: ChildProcess) {
  if (child?.pid && child.exitCode === null && child.signalCode === null) {
    const closed = once(child, "exit");
    child.kill();
    await closed;
  }
}
it("isolated Mosquitto ACLs, sync, persistence, round trip, timeout and reconnect", async () => {
  const { db } = await migratedDatabase();
  const socket = createServer();
  socket.listen(0, "127.0.0.1");
  await once(socket, "listening");
  const address = socket.address();
  if (!address || typeof address === "string")
    throw Error("Missing local port");
  const url = "mqtt://127.0.0.1:" + address.port;
  socket.close();
  await once(socket, "close");
  const {
    config: file,
    api,
    simulator: simPassword,
  } = brokerFixture(address.port);
  function broker() {
    const child = spawn(
      existsSync(".local/broker/mosquitto.exe")
        ? ".local/broker/mosquitto.exe"
        : "mosquitto",
      ["-c", file],
      { windowsHide: true, stdio: "inherit" },
    );
    return child;
  }
  let server = broker();
  let simulator: ChildProcess | undefined;
  const transport = startTransport(db, url, api);
  const auth = authService(db, authSettings(process.env));
  const registry = deviceService(db);
  const probe = simulatorProbe(transport.client);
  const app = createApp(
    async () => ({
      mqtt: transport.client.connected,
      database: await databaseHealthy(db),
      simulator: await probe(),
    }),
    () => databaseHealthy(db),
    registry,
    auth,
    transport,
    undefined,
    db,
  );
  const options = { timeout: 20000, interval: 300 };
  try {
    await expect.poll(() => transport.client.connected, options).toBe(true);
    await expect(
      mqtt.connectAsync(url, { reconnectPeriod: 0, connectTimeout: 3000 }),
    ).rejects.toThrow(/authori|credentials|refused/i);
    const login = await auth.register({
      email: "fixture@example.org",
      displayName: "MQTT test",
      password: randomUUID(),
    });
    const device = await registry.save(
      {
        type: "temperature",
        key: "integration",
        name: "Fixture",
        location: "Test",
        groupName: null,
        desired: null,
        minimum: 0,
        maximum: 50,
        intervalSeconds: 10,
        enabled: true,
      },
      login.user,
    );
    const id = device.id;
    const state = () => db.deviceState.findUnique({ where: { deviceId: id } });
    expect(await state()).toBeNull();
    const path = topic({ deviceId: id, userId: login.user.id }, "telemetry");
    const forbidden = await mqtt.connectAsync(url, {
      username: "api",
      password: api,
      protocolVersion: 5,
      reconnectPeriod: 0,
    });
    try {
      await expect(
        forbidden.publishAsync(path, "{}", { qos: 1 }),
      ).rejects.toThrow();
    } finally {
      forbidden.end(true);
    }
    simulator = spawn(
      process.execPath,
      ["--import", "tsx", "tests/mqtt/device.ts"],
      {
        windowsHide: true,
        stdio: "inherit",
        env: {
          PATH: process.env.PATH,
          SystemRoot: process.env.SystemRoot,
          TEMP: process.env.TEMP,
          MQTT_URL: url,
          MQTT_SIM_PASSWORD: simPassword,
          TEST_DEVICE: id,
        },
      },
    );
    await expect
      .poll(async () => (await state())?.connectivity, options)
      .toBe("ONLINE");
    await expect.poll(() => db.sensorReading.count(), options).toBe(1);
    const sample = await db.sensorReading.findFirstOrThrow();
    expect(sample.value.toString()).toBe("22.375");
    expect(sample.messageId).toBeTruthy();
    const cookie = "nexus_session=" + login.token;
    const base = "/api/v1/devices/" + id;
    const ping = await request(app)
      .post(base + "/ping")
      .set("Cookie", cookie)
      .set("X-Nexus-Request", "1")
      .expect(202);
    const commandId = ping.body.data.id;
    await expect
      .poll(() => db.acknowledgement.count({ where: { commandId } }), options)
      .toBe(1);
    const result = await request(app)
      .get(base + "/commands/" + commandId)
      .set("Cookie", cookie)
      .expect(200);
    expect(result.body.data.acknowledgement.outcome).toBe("SUCCESS");
    expect(result.body.data.acknowledgement.messageId).toBeTruthy();
    const other = await auth.register({
      email: "other@example.org",
      displayName: "Other user",
      password: randomUUID(),
    });
    await request(app)
      .post(base + "/ping")
      .set("Cookie", "nexus_session=" + other.token)
      .set("X-Nexus-Request", "1")
      .expect(404);
    await request(app)
      .get(base + "/commands/" + commandId)
      .set("Cookie", "nexus_session=" + other.token)
      .expect(404);
    const previous = (await state())!.lastSeenAt!;
    await stop(server);
    await expect.poll(() => transport.client.connected, options).toBe(false);
    await expect
      .poll(async () => (await state())?.connectivity, options)
      .toBe("OFFLINE");
    server = broker();
    await expect
      .poll(async () => (await state())?.connectivity, options)
      .toBe("ONLINE");
    expect((await state())!.lastSeenAt!.getTime()).toBeGreaterThan(
      previous.getTime(),
    );
    await wait(500);
    expect(await db.sensorReading.count()).toBe(1);
    expect(await db.acknowledgement.count()).toBe(1);
    await expect
      .poll(
        () =>
          db.alert.count({
            where: {
              deviceId: id,
              type: "DISCONNECTED",
              resolvedAt: { not: null },
            },
          }),
        options,
      )
      .toBe(1);
    expect(
      await db.alert.count({
        where: { deviceId: id, type: "RECOVERED", severity: "INFO" },
      }),
    ).toBe(1);
    await db.deviceConfiguration.update({
      where: { deviceId: id },
      data: { enabled: false },
    });
    await expect
      .poll(async () => (await state())?.connectivity, options)
      .toBe("OFFLINE");
    await request(app)
      .post(base + "/ping")
      .set("Cookie", cookie)
      .set("X-Nexus-Request", "1")
      .expect(409);
    await stop(simulator);
    const make = async (type: string, desired: string | null = null) =>
      registry.save(
        {
          type,
          key: "engine-" + type,
          name: type,
          location: "Engine room",
          groupName: null,
          desired,
          minimum: null,
          maximum: null,
          intervalSeconds: 1,
          enabled: true,
        },
        login.user,
      );
    const fan = await make("fan", "OFF"),
      motion = await make("motion"),
      reader = await make("rfid");
    const configure = (id: string, body: object) =>
      request(app)
        .post("/api/v1/devices/" + id + "/simulation")
        .set("Cookie", cookie)
        .set("X-Nexus-Request", "1")
        .send(body);
    await configure(reader.id, {
      action: "configure",
      settings: { mode: "Manual", manual: "LAB-01" },
    }).expect(200);
    await configure(motion.id, {
      action: "configure",
      settings: { mode: "Manual", manual: 2 },
    }).expect(400);
    await configure(motion.id, {
      action: "configure",
      settings: { mode: "Manual", manual: 1 },
    }).expect(200);
    const launch = () =>
      spawn(process.execPath, ["--import", "tsx", "simulator/src/index.ts"], {
        windowsHide: true,
        stdio: "inherit",
        env: { ...process.env, MQTT_URL: url, MQTT_SIM_PASSWORD: simPassword },
      });
    simulator = launch();
    const fanState = () =>
      db.deviceState.findUnique({ where: { deviceId: fan.id } });
    await expect
      .poll(async () => (await fanState())?.connectivity, options)
      .toBe("ONLINE");
    await expect
      .poll(
        () =>
          db.deviceEvent.count({
            where: { deviceId: reader.id, value: "LAB-01" },
          }),
        options,
      )
      .toBeGreaterThan(0);
    expect(
      await db.deviceEvent.count({
        where: { deviceId: motion.id, value: "1" },
      }),
    ).toBe(1);
    await expect
      .poll(
        () =>
          db.sensorReading.count({
            where: { sensor: { deviceId: motion.id }, value: 1 },
          }),
        options,
      )
      .toBeGreaterThan(0);
    const send = (value: string) =>
      request(app)
        .post("/api/v1/devices/" + fan.id + "/commands")
        .set("Cookie", cookie)
        .set("X-Nexus-Request", "1")
        .send({ state: value });
    await send("LOCKED").expect(400);
    const turnOn = await send("ON").expect(202);
    await expect
      .poll(
        () =>
          db.acknowledgement.findUnique({
            where: { commandId: turnOn.body.data.id },
          }),
        options,
      )
      .toMatchObject({ outcome: "SUCCESS", detail: "ON" });
    await expect
      .poll(async () => (await fanState())?.attributes, options)
      .toMatchObject({ value: "ON" });
    await stop(simulator);
    const last = (await fanState())!.lastSeenAt!;
    simulator = launch();
    await expect
      .poll(async () => (await fanState())!.lastSeenAt!.getTime(), options)
      .toBeGreaterThan(last.getTime());
    expect((await fanState())?.attributes).toMatchObject({ value: "ON" });
    await configure(fan.id, { action: "stop" }).expect(200);
    await expect
      .poll(async () => (await fanState())?.connectivity, options)
      .toBe("OFFLINE");
    await configure(fan.id, { action: "start" }).expect(200);
    await expect
      .poll(async () => (await fanState())?.connectivity, options)
      .toBe("ONLINE");
    await configure(fan.id, { action: "restart" }).expect(200);
    await expect
      .poll(async () => (await fanState())?.attributes, options)
      .toMatchObject({ generation: 3, value: "ON" });
    await configure(fan.id, {
      action: "configure",
      settings: { mode: "Device Failure" },
    }).expect(200);
    await expect
      .poll(async () => (await fanState())?.connectivity, options)
      .toBe("OFFLINE");
    await configure(fan.id, {
      action: "configure",
      settings: { mode: "Normal" },
    }).expect(200);
    await expect
      .poll(async () => (await fanState())?.connectivity, options)
      .toBe("ONLINE");
    await configure(fan.id, {
      action: "configure",
      settings: { mode: "Emergency" },
    }).expect(200);
    await expect
      .poll(async () => (await fanState())?.attributes, options)
      .toMatchObject({ mode: "Emergency" });
    const denied = await send("OFF").expect(202);
    await expect
      .poll(
        () =>
          db.acknowledgement.findUnique({
            where: { commandId: denied.body.data.id },
          }),
        options,
      )
      .toMatchObject({ outcome: "FAILURE" });
    await configure(fan.id, {
      action: "configure",
      settings: { mode: "Network Failure" },
    }).expect(200);
    await expect
      .poll(async () => (await fanState())?.connectivity, options)
      .toBe("OFFLINE");
    expect(
      (await db.deviceState.findUnique({ where: { deviceId: reader.id } }))
        ?.connectivity,
    ).toBe("ONLINE");
    await configure(fan.id, {
      action: "configure",
      settings: { mode: "Normal", latencyMs: 250 },
    }).expect(200);
    await expect
      .poll(async () => (await fanState())?.connectivity, options)
      .toBe("ONLINE");
    const started = Date.now();
    const off = await send("OFF").expect(202);
    await expect
      .poll(
        () =>
          db.acknowledgement.findUnique({
            where: { commandId: off.body.data.id },
          }),
        options,
      )
      .toMatchObject({ outcome: "SUCCESS", detail: "OFF" });
    expect(Date.now() - started).toBeGreaterThanOrEqual(480);
    const buzzer = await make("buzzer", "OFF");
    await expect
      .poll(
        async () =>
          (await db.deviceState.findUnique({ where: { deviceId: buzzer.id } }))
            ?.connectivity,
        options,
      )
      .toBe("ONLINE");
    const rules = "/api/v1/rules";
    const create = (body: object, session = cookie) =>
      request(app)
        .post(rules)
        .set("Cookie", session)
        .set("X-Nexus-Request", "1")
        .send(body);
    const config = {
      name: "Access",
      logic: "AND",
      cooldown: 0,
      enabled: true,
      window: null,
      conditions: [
        {
          deviceId: reader.id,
          operator: "!=",
          value: "ALLOWED",
          hold: 0,
          hysteresis: 0,
        },
        {
          deviceId: motion.id,
          operator: "==",
          value: 1,
          hold: 0,
          hysteresis: 0,
        },
      ],
      actions: [
        { deviceId: fan.id, state: "ON" },
        { deviceId: buzzer.id, state: "ON" },
      ],
    };
    await create(config, "nexus_session=" + other.token).expect(400);
    await create({
      ...config,
      actions: [config.actions[0], config.actions[0]],
    }).expect(400);
    const saved = (await create(config).expect(201)).body.data.id;
    const execution = (ruleId: string) =>
      db.ruleExecution.findFirst({
        where: { ruleId },
        include: { commands: { include: { acknowledgement: true } } },
      });
    await expect
      .poll(async () => (await execution(saved))?.outcome, options)
      .toBe("SUCCESS");
    const run = await execution(saved);
    expect(run?.commands).toHaveLength(2);
    for (const cmd of run!.commands) {
      expect(cmd.issuedById).toBeNull();
      expect(cmd.acknowledgement).toMatchObject({
        outcome: "SUCCESS",
        detail: "ON",
      });
    }
    await wait(2200);
    expect(await db.ruleExecution.count({ where: { ruleId: saved } })).toBe(1);
    const opposite = {
      ...config,
      actions: [{ deviceId: fan.id, state: "OFF" }],
    };
    const conflict = (await create(opposite).expect(201)).body.data.id;
    await expect
      .poll(async () => (await execution(conflict))?.detail, options)
      .toMatch(/Conflict/);
    expect((await execution(conflict))?.commands).toHaveLength(0);
    const remove = (id: string) =>
      request(app)
        .delete(rules + "/" + id)
        .set("Cookie", cookie)
        .set("X-Nexus-Request", "1")
        .expect(204);
    await remove(conflict);
    await remove(saved);
    await configure(fan.id, {
      action: "configure",
      settings: { mode: "Emergency" },
    }).expect(200);
    await expect
      .poll(async () => (await fanState())?.attributes, options)
      .toMatchObject({ mode: "Emergency" });
    const rejected = (await create(opposite).expect(201)).body.data.id;
    await expect
      .poll(async () => (await execution(rejected))?.outcome, options)
      .toBe("FAILURE");
    expect(
      (await execution(rejected))?.commands[0].acknowledgement?.outcome,
    ).toBe("FAILURE");
    await remove(rejected);
    await configure(fan.id, { action: "stop" }).expect(200);
    const disconnected = (await create(opposite).expect(201)).body.data.id;
    await expect
      .poll(async () => (await execution(disconnected))?.detail, options)
      .toMatch(/offline/);
    expect((await execution(disconnected))?.commands).toHaveLength(0);
    const history = await request(app)
      .get(rules + "/history")
      .set("Cookie", cookie)
      .expect(200);
    expect(history.body.data).toHaveLength(4);
    const hidden = await request(app)
      .get(rules + "/history")
      .set("Cookie", "nexus_session=" + other.token)
      .expect(200);
    expect(hidden.body.data).toEqual([]);
    await request(app)
      .patch(rules + "/" + disconnected)
      .set("Cookie", "nexus_session=" + other.token)
      .set("X-Nexus-Request", "1")
      .send({ enabled: false })
      .expect(404);
    await remove(disconnected);
    // Alternate real actuator commands and verify the seventh cannot oscillate the pump.
    const pump = await make("pump", "OFF");
    const pumpState = async () =>
      (await db.deviceState.findUnique({ where: { deviceId: pump.id } }))
        ?.attributes;
    await expect.poll(pumpState, options).toMatchObject({ value: "OFF" });
    for (let index = 0; index < 7; index++) {
      const state = index % 2 ? "OFF" : "ON";
      const rule = (
        await create({
          ...config,
          actions: [{ deviceId: pump.id, state }],
        }).expect(201)
      ).body.data.id;
      if (index < 6) {
        await expect
          .poll(async () => (await execution(rule))?.outcome, options)
          .toBe("SUCCESS");
        await expect.poll(pumpState, options).toMatchObject({ value: state });
      } else {
        await expect
          .poll(async () => (await execution(rule))?.detail, options)
          .toMatch(/Loop guard/);
        expect((await execution(rule))?.commands).toHaveLength(0);
      }
      await remove(rule);
    }
    // A real command must expire if the simulator disappears before execution.
    const lamp = await make("lamp", "OFF");
    await configure(lamp.id, {
      action: "configure",
      settings: { mode: "Normal", latencyMs: 4500 },
    }).expect(200);
    await expect
      .poll(
        async () =>
          (await db.deviceState.findUnique({ where: { deviceId: lamp.id } }))
            ?.attributes,
        options,
      )
      .toMatchObject({ mode: "Normal", value: "OFF" });
    const unanswered = (
      await create({
        ...config,
        actions: [{ deviceId: lamp.id, state: "ON" }],
      }).expect(201)
    ).body.data.id;
    await expect
      .poll(async () => (await execution(unanswered))?.commands.length, options)
      .toBe(1);
    await stop(simulator);
    const pending = (await execution(unanswered))!.commands[0];
    const publisher = await mqtt.connectAsync(url, {
      username: "simulator",
      password: simPassword,
      reconnectPeriod: 0,
    });
    try {
      await publisher.publishAsync(
        topic({ userId: login.user.id, deviceId: lamp.id }, "ack"),
        JSON.stringify({
          ...stamp(),
          commandId: pending.id,
          outcome: "SUCCESS",
          detail: "OFF",
        }),
        { qos: 1 },
      );
    } finally {
      publisher.end(true);
    }
    await expect
      .poll(async () => (await execution(unanswered))?.detail, options)
      .toBe("Acknowledgement timed out");
    expect((await execution(unanswered))?.outcome).toBe("FAILURE");
    for (const type of ["COMMAND", "AUTOMATION"]) {
      await expect
        .poll(
          () =>
            db.alert.count({
              where: { executionId: pending.executionId!, type },
            }),
          options,
        )
        .toBe(1);
    }
    expect(
      (await execution(unanswered))?.commands[0].acknowledgement,
    ).toBeNull();
  } finally {
    await stop(simulator);
    transport.stop();
    await stop(server);
    await db.$disconnect();
  }
}, 180000);
