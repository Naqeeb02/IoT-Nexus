import { it, expect } from "vitest";
import { io, type Socket } from "socket.io-client";
import { randomUUID, randomBytes } from "node:crypto";
import { once } from "node:events";
import request from "supertest";
import { migratedDatabase } from "./setup.js";
import { authService, authSettings } from "../../backend/src/services/auth.js";
import { monitoring } from "../../backend/src/services/monitor.js";
import { deviceService } from "../../backend/src/services/devices.js";
import { liveFeed } from "../../backend/src/live.js";
import { createApp } from "../../backend/src/app.js";
import { chartLimit, type Snapshot } from "@nexus/shared";
it("authenticates sockets, partitions snapshots, bounds history and rejects revoked sessions", async () => {
  const { db } = await migratedDatabase();
  const auth = authService(
    db,
    authSettings({ JWT_SECRET: randomBytes(32).toString("hex") }),
  );
  const monitor = monitoring(db),
    feed = liveFeed(auth, monitor);
  const registry = deviceService(db, feed.changed);
  const app = createApp(
    async () => {
      throw Error("unexpected probe");
    },
    async () => false,
    registry,
    auth,
    undefined,
    monitor,
  );
  const server = app.listen(0, "127.0.0.1");
  feed.attach(server);
  const clients: Socket[] = [];
  try {
    await once(server, "listening");
    const address = server.address();
    if (!address || typeof address === "string") throw Error("missing address");
    const connect = (cookie = "", origin = auth.settings.origin) => {
      const socket = io("http://127.0.0.1:" + address.port, {
        path: "/api/socket.io",
        transports: ["websocket"],
        extraHeaders: { Cookie: cookie, Origin: origin },
        reconnection: false,
        forceNew: true,
      });
      clients.push(socket);
      return socket;
    };
    const event = (s: Socket, name: string) =>
      new Promise<Snapshot>((resolve, reject) => {
        const timer = setTimeout(
          () => reject(Error("Timeout waiting for " + name)),
          6000,
        );
        s.once(name, (v) => {
          clearTimeout(timer);
          resolve(v);
        });
      });
    const register = () =>
      auth.register({
        email: randomUUID() + "@example.org",
        password: randomUUID(),
        displayName: "Socket QA",
      });
    const owner = await register(),
      other = await register();
    const cookie = "nexus_session=" + owner.token,
      foreign = "nexus_session=" + other.token;
    await event(connect(), "connect_error");
    await event(connect(cookie, "http://untrusted.invalid"), "connect_error");
    const a = connect(cookie);
    expect((await event(a, "monitor:snapshot")).devices).toHaveLength(0);
    const b = connect(foreign);
    expect((await event(b, "monitor:snapshot")).devices).toHaveLength(0);
    let leaked = false;
    b.on("monitor:snapshot", () => {
      leaked = true;
    });
    const next = event(a, "monitor:snapshot");
    const d = await registry.save(
      {
        name: "Bounded",
        key: "bounded",
        location: "QA",
        groupName: null,
        type: "humidity",
        minimum: 0,
        maximum: 100,
        intervalSeconds: 1,
        desired: null,
        enabled: true,
      },
      owner.user,
    );
    expect((await next).devices[0]).toMatchObject({
      id: d.id,
      status: "Unconnected",
      value: null,
    });
    const sensor = await db.sensor.findFirstOrThrow({
      where: { deviceId: d.id },
    });
    const now = Date.now();
    await db.sensorReading.createMany({
      data: Array.from({ length: 200 }, (_, i) => ({
        sensorId: sensor.id,
        messageId: randomUUID(),
        observedAt: new Date(now - (200 - i) * 1000),
        value: i % 100,
      })),
    });
    const path = "/api/v1/devices/" + d.id + "/history";
    await request(app).get(path).expect(401);
    await request(app).get(path).set("Cookie", foreign).expect(404);
    await request(app)
      .get(path + "?range=bad")
      .set("Cookie", cookie)
      .expect(400);
    const history = (
      await request(app)
        .get(path + "?range=15m")
        .set("Cookie", cookie)
        .expect(200)
    ).body.data;
    expect(history.points).toHaveLength(chartLimit);
    expect(history.points[0].value).toBe(20);
    expect(history.points.at(-1).value).toBe(99);
    expect(history.truncated).toBe(true);
    const past = await request(app)
      .get(path)
      .query({ range: "15m", end: new Date(now - 300000).toISOString() })
      .set("Cookie", cookie)
      .expect(200);
    expect(past.body.data.points).toHaveLength(0);
    const refresh = event(a, "monitor:snapshot");
    feed.changed(owner.user.id);
    expect((await refresh).devices[0].value).toBe(99);
    expect(leaked).toBe(false);
    const attributes = {
      generation: 0,
      mode: "Automatic",
      scenario: "Default",
      room: d.locationId,
      tick: 4,
      random: 1,
      networkRandom: 2,
      value: 99,
    };
    const deviceId = d.id;
    await db.deviceState.create({
      data: {
        deviceId,
        connectivity: "ONLINE",
        lastSeenAt: new Date(Date.now() - 30000),
        attributes,
      },
    });
    const snapshot = async () =>
      (await monitor.snapshot(owner.user)).devices[0];
    expect((await snapshot()).status).toBe("Offline");
    await db.deviceState.update({
      where: { deviceId },
      data: { lastSeenAt: new Date() },
    });
    expect((await snapshot()).status).toBe("Online");
    await db.deviceConfiguration.update({
      where: { deviceId },
      data: { generation: 1 },
    });
    expect((await snapshot()).status).toBe("Offline");
    await db.deviceConfiguration.update({
      where: { deviceId },
      data: {
        generation: 0,
        simulation: {
          lab: {
            key: "classroom",
            paused: true,
            resetAt: new Date().toISOString(),
          },
        },
      },
    });
    expect(await snapshot()).toMatchObject({
      status: "Paused",
      value: null,
      at: null,
    });
    const motion = await registry.save(
      {
        name: "Motion",
        key: "motion",
        location: "QA",
        groupName: null,
        type: "motion",
        minimum: null,
        maximum: null,
        intervalSeconds: 60,
        desired: null,
        enabled: true,
      },
      owner.user,
    );
    const channel = await db.sensor.findFirstOrThrow({
      where: { deviceId: motion.id },
    });
    const observe = async () =>
      (await monitor.snapshot(owner.user)).devices.find(
        (x) => x.id === motion.id,
      )?.value;
    await db.sensorReading.create({
      data: {
        sensorId: channel.id,
        messageId: randomUUID(),
        observedAt: new Date(now - 3000),
        value: 0,
      },
    });
    await db.deviceEvent.create({
      data: {
        deviceId: motion.id,
        messageId: randomUUID(),
        observedAt: new Date(now - 2000),
        kind: "motion",
        value: "1",
      },
    });
    expect(await observe()).toBe(1);
    await db.sensorReading.create({
      data: {
        sensorId: channel.id,
        messageId: randomUUID(),
        observedAt: new Date(now - 1000),
        value: 0,
      },
    });
    expect(await observe()).toBe(0);
    const expired = event(a, "session:expired");
    await auth.revoke(owner.user.id);
    feed.changed(owner.user.id);
    await expired;
    await event(connect(cookie), "connect_error");
  } finally {
    for (const socket of clients) socket.disconnect();
    await feed.close();
    await db.$disconnect();
  }
}, 120000);
