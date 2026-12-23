import { beforeAll, afterAll, it, expect } from "vitest";
import { randomUUID, randomBytes } from "node:crypto";
import { writeFileSync, mkdirSync } from "node:fs";
import request from "supertest";
import { migratedDatabase } from "./setup.js";
import { authService, authSettings } from "../../backend/src/services/auth.js";
import { deviceService } from "../../backend/src/services/devices.js";
import { measurement } from "../../backend/src/services/incidents.js";
import { createApp } from "../../backend/src/app.js";
import { databaseHealthy } from "../../backend/src/database.js";

let db: Awaited<ReturnType<typeof migratedDatabase>>["db"];
let app: ReturnType<typeof createApp>;
let owner: string,
  other: string,
  admin: string,
  userId: string,
  adminId: string,
  deviceId: string,
  sensorId: string,
  generation: number;
const oldPassword = randomUUID();
const start = new Date(Date.now() - 7200000);
const time = (min: number) => new Date(+start + min * 60000);
const params = { start: start.toISOString(), end: time(90).toISOString() };
const get = (path: string, cookie = owner) =>
  request(app)
    .get("/api/v1/" + path)
    .set("Cookie", cookie);
const patch = (path: string, body: object, cookie = owner) =>
  request(app)
    .patch("/api/v1/" + path)
    .set("Cookie", cookie)
    .set("X-Nexus-Request", "1")
    .send(body);
beforeAll(async () => {
  db = (await migratedDatabase()).db;
  const auth = authService(
    db,
    authSettings({ JWT_SECRET: randomBytes(32).toString("hex") }),
  );
  const registry = deviceService(db);
  app = createApp(
    async () => {
      throw Error("Unexpected health call");
    },
    () => databaseHealthy(db),
    registry,
    auth,
    undefined,
    undefined,
    db,
  );
  const account = (name: string) =>
    auth.register({
      displayName: name,
      email: name + "@example.org",
      password: oldPassword,
    });
  const u = await account("owner"),
    b = await account("other"),
    a = await account("admin");
  owner = "nexus_session=" + u.token;
  other = "nexus_session=" + b.token;
  admin = "nexus_session=" + a.token;
  userId = u.user.id;
  adminId = a.user.id;
  await db.userRole.create({
    data: {
      user: { connect: { id: adminId } },
      role: { connect: { name: "ADMIN" } },
    },
  });
  const device = await registry.save(
    {
      type: "temperature",
      key: "probe",
      name: '=probe,"Café"',
      location: "Lab",
      groupName: null,
      desired: null,
      minimum: 0,
      maximum: 100,
      intervalSeconds: 1,
      enabled: true,
    },
    u.user,
  );
  deviceId = device.id;
  await db.device.update({
    where: { id: deviceId },
    data: { createdAt: start },
  });
  generation = (
    await db.deviceConfiguration.findUniqueOrThrow({ where: { deviceId } })
  ).generation;
  sensorId = (await db.sensor.findFirstOrThrow({ where: { deviceId } })).id;
  for (const [i, value] of [20, 25, 30, 20000].entries())
    await db.sensorReading.create({
      data: { sensorId, value, messageId: randomUUID(), observedAt: time(i) },
    });
  await db.sensorReading.create({
    data: { sensorId, value: 99, observedAt: time(8) },
  });
  for (const [status, from, to] of [
    ["Online", 0, 45],
    ["Offline", 45, 60],
    ["Paused", 60, 70],
    ["Stopped", 70, 80],
  ] as const)
    await db.devicePeriod.create({
      data: {
        deviceId,
        status,
        startedAt: time(from),
        evidenceAt: time(to),
        endedAt: time(to),
      },
    });
  const rule = await db.automationRule.create({
    data: {
      name: "Fixture",
      authorId: userId,
      sensorId,
      comparison: "GT",
      threshold: 20,
      action: "sample",
    },
  });
  for (let i = 0; i < 12; i++)
    await db.ruleExecution.create({
      data: {
        ruleId: rule.id,
        executedAt: time(i),
        outcome: i < 8 ? "SUCCESS" : i < 10 ? "FAILURE" : null,
        detail:
          i < 10
            ? null
            : i === 10
              ? "Skipped duplicate or already reported state"
              : "Awaiting MQTT acknowledgements",
      },
    });
  mkdirSync(".local/b11", { recursive: true });
}, 120000);
afterAll(async () => {
  await db?.$disconnect();
});
it("keeps PostgreSQL, Prisma and native UTC timestamps aligned", async () => {
  const [clock] = await db.$queryRaw<
    { zone: string; instant: Date; epoch: number }[]
  >`SELECT current_setting('TimeZone') AS zone, now() AS instant, extract(epoch FROM now())::float8 AS epoch`;
  expect(clock.zone).toBe("UTC");
  expect(Math.abs(+clock.instant - clock.epoch * 1000)).toBeLessThan(2);
  const [sample] = await db.$queryRaw<
    { epoch: number }[]
  >`SELECT extract(epoch FROM min("observedAt"))::float8 AS epoch FROM "SensorReading" WHERE "sensorId"=${sensorId}::uuid`;
  expect(sample.epoch * 1000).toBeCloseTo(start.getTime(), 0);
});
it("computes exact temperature, monitored uptime, completed success and missing coverage", async () => {
  const { body } = await get("analytics/dashboard").query(params).expect(200);
  expect(body.data.stats[0]).toMatchObject({
    unit: "°C",
    minimum: 20,
    maximum: 30,
    average: 25,
    samples: 3,
  });
  expect(body.data.devices[0]).toMatchObject({
    uptimePct: 75,
    pausedSec: 600,
    stoppedSec: 600,
    unknownSec: 600,
    downSec: 900,
    onlineSec: 2700,
  });
  expect(body.data.kpis).toMatchObject({
    success: 8,
    failure: 2,
    successPct: 80,
    skipped: 1,
    pending: 1,
  });
  expect(body.data.trend.length).toBeLessThanOrEqual(96);
});
it("filters half-open dates and returns N/A on absent evidence", async () => {
  const { body } = await get("analytics/dashboard")
    .query({
      ...params,
      start: time(1).toISOString(),
      end: time(2).toISOString(),
      device: deviceId,
      sensor: "temperature",
      scenario: "Default",
    })
    .expect(200);
  expect(body.data.stats[0]).toMatchObject({ average: 25, samples: 1 });
  const blank = await get("analytics/dashboard")
    .query({ ...params, start: time(85).toISOString() })
    .expect(200);
  expect(blank.body.data.stats).toEqual([]);
  expect(blank.body.data.devices[0].uptimePct).toBeNull();
  expect(blank.body.data.kpis.successPct).toBeNull();
  await get("analytics/dashboard")
    .query({ ...params, end: params.start })
    .expect(400);
  await get("analytics/dashboard")
    .query({ ...params, owner: userId })
    .expect(400);
});
it("denies anonymous and isolates administrator and peer reports", async () => {
  await request(app).get("/api/v1/analytics/csv").query(params).expect(401);
  for (const cookie of [other, admin]) {
    const data = await get("analytics/dashboard", cookie)
      .query({ ...params, device: deviceId })
      .expect(200);
    expect(data.body.data.kpis.devices).toBe(0);
    const file = await get("analytics/csv", cookie)
      .query({ ...params, report: "readings" })
      .expect(200);
    expect(file.text).not.toContain("Café");
  }
});
it("streams six Excel CSV selections with escaped labels and no credentials", async () => {
  for (const report of [
    "summary",
    "inventory",
    "uptime",
    "automation",
    "readings",
    "alerts",
  ]) {
    const r = await get("analytics/csv")
      .query({ ...params, report })
      .expect(200);
    expect(r.text.startsWith("\uFEFF")).toBe(true);
    expect(r.text).toContain("filter_start");
    expect(r.text).not.toContain(oldPassword);
    expect(r.text).not.toContain(owner);
    if (report === "readings") {
      expect(r.text).toContain(`"'=probe,""Café"""`);
      expect(r.text.trim().split("\r\n")).toHaveLength(4);
    }
    if (report === "uptime") expect(r.text).toContain('"75"');
    if (report === "automation")
      expect(r.text.trim().split("\r\n")).toHaveLength(13);
    writeFileSync(".local/b11/" + report + ".csv", r.text);
  }
}, 30000);
it("renders a local multi-page PDF for the analytical fixture", async () => {
  const r = await get("analytics/pdf")
    .query({ ...params, report: "automation" })
    .buffer(true)
    .expect(200);
  expect(r.body.subarray(0, 5).toString()).toBe("%PDF-");
  expect(r.body.length).toBeGreaterThan(5000);
  writeFileSync(".local/b11/fixture.pdf", r.body);
}, 60000);
it("serializes duplicate decisions, rejects stale data and separates reading, acknowledgement, recovery and recurrence", async () => {
  const emit = async (value: number, at: Date) => {
    await db.sensorReading.create({
      data: { sensorId, value, observedAt: at, messageId: randomUUID() },
    });
    await db.$transaction((tx) =>
      measurement(tx, deviceId, generation, at, value),
    );
  };
  await emit(55, new Date(Date.now() - 60000));
  const summary = async () =>
    (await get("alerts/summary").expect(200)).body.data;
  expect((await summary()).active).toBe(0);
  const at = new Date(Date.now() - 2000);
  await emit(38, at);
  await Promise.all(
    [1, 2, 3].map(() =>
      db.$transaction((tx) => measurement(tx, deviceId, generation, at, 38)),
    ),
  );
  expect(await summary()).toMatchObject({ active: 1, unread: 1 });
  const item = await db.alert.findFirstOrThrow({ where: { deviceId } });
  expect(item.severity).toBe("WARNING");
  const path = "alerts/" + item.id;
  for (const cookie of [other, admin]) {
    await get(path, cookie).expect(404);
    await patch(path, { action: "acknowledge" }, cookie).expect(404);
  }
  await patch(path, { action: "read" }).expect(204);
  expect(await summary()).toMatchObject({ active: 1, unread: 0 });
  await patch(path, { action: "acknowledge" }).expect(204);
  expect(await summary()).toMatchObject({ acknowledged: 1, resolved: 0 });
  await emit(35, new Date(+at + 500));
  await emit(40, new Date(+at + 1000));
  expect(await summary()).toMatchObject({ active: 1, unread: 1, resolved: 1 });
  await patch(path, { action: "acknowledge" }).expect(409);
  const latest = await db.alert.findFirstOrThrow({
    where: { deviceId, resolvedAt: null },
  });
  await patch("alerts/" + latest.id, {
    action: "resolve",
    reason: "Investigated",
  }).expect(204);
  await emit(40, new Date(+at + 1500));
  expect(await summary()).toMatchObject({ active: 0, resolved: 2 });
  const logs = await get("activity")
    .query({ q: "Incident", outcome: "SUCCESS" })
    .expect(200);
  expect(logs.body.data.rows.length).toBeGreaterThanOrEqual(3);
  expect(JSON.stringify(logs.body)).not.toContain(oldPassword);
});
it("rejects invalid preferences and passwords, persists profile changes and revokes other sessions", async () => {
  await patch("preferences", { timeZone: "Wrong/Zone" }).expect(400);
  await patch("preferences", {
    theme: "dark",
    notifications: false,
    timeZone: "Asia/Karachi",
  }).expect(200);
  expect((await get("preferences")).body.data.notifications).toBe(false);
  const change = {
    email: "owner@example.org",
    displayName: "Changed",
    password: randomUUID(),
  };
  await patch("profile", { ...change, current: "wrong" }).expect(400);
  const login = () =>
    request(app)
      .post("/api/v1/auth/login")
      .set("X-Nexus-Request", "1")
      .send({ email: change.email, password: oldPassword });
  const second = (await login().expect(200)).headers["set-cookie"][0].split(
    ";",
  )[0];
  await patch("profile", { ...change, current: oldPassword }).expect(204);
  await get("auth/me", second).expect(401);
  await login().expect(401);
  expect((await get("auth/me")).body.data.user.displayName).toBe("Changed");
});
it("protects the final active administrator under concurrent edits and revokes disabled access", async () => {
  await get("admin/users").expect(403);
  await get("activity?scope=all").expect(403);
  await patch("admin/users/" + adminId, { active: false }, admin).expect(409);
  await patch("admin/users/" + userId, { role: "ADMIN" }, admin).expect(204);
  await get("auth/me").expect(401);
  const responses = await Promise.all(
    [adminId, userId].map((id) =>
      patch("admin/users/" + id, { active: false }, admin),
    ),
  );
  expect(responses.filter((r) => r.status === 204)).toHaveLength(1);
  expect([403, 409]).toContain(responses.find((r) => r.status !== 204)?.status);
  expect(
    await db.user.count({
      where: { active: true, roles: { some: { role: { name: "ADMIN" } } } },
    }),
  ).toBe(1);
});
