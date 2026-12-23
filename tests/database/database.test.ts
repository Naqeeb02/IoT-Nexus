import { beforeAll, afterAll, it, expect } from "vitest";
import request from "supertest";
import { randomUUID } from "node:crypto";
import { migratedDatabase } from "./setup.js";
import { seedDevelopment } from "../../backend/prisma/fixtures.js";
import { databaseHealthy } from "../../backend/src/database.js";
import { deviceService } from "../../backend/src/services/devices.js";
import { createApp } from "../../backend/src/app.js";

import { authService, authSettings } from "../../backend/src/services/auth.js";
import { seedAccounts } from "../../backend/prisma/demo.js";
import { randomBytes } from "node:crypto";
const demo = {
  DEMO_ADMIN_EMAIL: "admin@dev.example.invalid",
  DEMO_ADMIN_PASSWORD: randomUUID(),
  DEMO_USER_EMAIL: "member@dev.example.invalid",
  DEMO_USER_PASSWORD: randomUUID(),
};
const settings = authSettings({ JWT_SECRET: randomBytes(32).toString("hex") });
let member: string;
let admin: string;
function post(path: string) {
  return request(app)
    .post("/api/v1/auth/" + path)
    .set("X-Nexus-Request", "1");
}
function cookie(res: request.Response) {
  return res.headers["set-cookie"][0].split(";")[0];
}
async function login(email: string, password: string) {
  const res = await post("login").send({ email, password }).expect(200);
  return cookie(res);
}
let db: Awaited<ReturnType<typeof migratedDatabase>>["db"];
let seed: Awaited<ReturnType<typeof seedDevelopment>>;
let app: ReturnType<typeof createApp>;
beforeAll(async () => {
  const isolated = await migratedDatabase();
  db = isolated.db;
  const rows = await db.$queryRaw<
    { name: string }[]
  >`SELECT current_database() AS name`;
  expect(rows[0].name).toBe(isolated.name);
  seed = await seedDevelopment(db);
  await seedAccounts(db, demo, seed.device.id);
  app = createApp(
    async () => {
      throw Error("unexpected aggregate probe");
    },
    () => databaseHealthy(db),
    deviceService(db),
    authService(db, settings),
  );
  member = await login(demo.DEMO_USER_EMAIL, demo.DEMO_USER_PASSWORD);
  admin = await login(demo.DEMO_ADMIN_EMAIL, demo.DEMO_ADMIN_PASSWORD);
}, 120000);
afterAll(async () => {
  await db?.$disconnect();
});

it("rejects oversized auth payloads before account creation", async () => {
  await post("register")
    .send({ displayName: "a".repeat(9000) })
    .expect(413);
});
it("rotating the signing key invalidates old cookies while new logins work", async () => {
  const rotated = authService(
    db,
    authSettings({ JWT_SECRET: randomBytes(32).toString("hex") }),
  );
  await expect(
    rotated.authenticate(member.slice("nexus_session=".length)),
  ).rejects.toMatchObject({ status: 401 });
  const next = await rotated.login({
    email: demo.DEMO_USER_EMAIL,
    password: demo.DEMO_USER_PASSWORD,
  });
  expect((await rotated.authenticate(next.token)).user.role).toBe("USER");
});
it("connects and records nine finished migrations after two deploys", async () => {
  await request(app)
    .get("/health/db")
    .expect(200)
    .expect((res) => expect(res.body.data.database).toBe(true));
  const rows =
    await db.$queryRaw`SELECT migration_name FROM _prisma_migrations WHERE finished_at IS NOT NULL ORDER BY migration_name`;
  expect(rows).toEqual([
    { migration_name: "20261219000100_foundation" },
    { migration_name: "20261219000200_auth" },
    { migration_name: "20261219000400_devices" },
    { migration_name: "20261219000500_mqtt" },
    { migration_name: "20261220000600_engine" },
    { migration_name: "20261221000800_automation" },
    { migration_name: "20261223001000_incidents" },
    { migration_name: "20261223001100_analytics" },
    { migration_name: "20261224000100_tank_source" },
  ]);
});
it("repeats development fixtures without duplicating relationships", async () => {
  const again = await seedDevelopment(db);
  expect(again.device.id).toBe(seed.device.id);
  await seedAccounts(db, demo, seed.device.id);
  expect(await db.userRole.count()).toBe(3);
  expect(await db.scenarioDevice.count()).toBe(1);
  expect(await db.device.count()).toBe(1);
  expect(await db.sensorReading.count()).toBe(0);
});
it("persists linked telemetry, rule execution, command, acknowledgement and audit records", async () => {
  const deviceId = seed.device.id;
  const sensor = await db.sensor.findFirstOrThrow({ where: { deviceId } });
  const sensorId = sensor.id;
  await db.deviceState.create({ data: { deviceId } });
  await db.sensorReading.create({
    data: { sensorId, value: "21.123456", observedAt: new Date() },
  });
  const rule = await db.automationRule.create({
    data: {
      sensorId,
      authorId: seed.user.id,
      name: "Test",
      comparison: "GT",
      threshold: 20,
      action: "sample",
    },
  });
  const execution = await db.ruleExecution.create({
    data: { ruleId: rule.id, outcome: "SUCCESS", observedValue: "21.123456" },
  });
  const executionId = execution.id;
  const command = await db.command.create({
    data: {
      deviceId,
      executionId,
      action: "sample",
      acknowledgement: { create: { outcome: "SUCCESS" } },
    },
  });
  await db.alert.create({
    data: { deviceId, executionId, severity: "INFO", message: "Test" },
  });
  await db.activityLog.create({
    data: { deviceId, actorId: seed.user.id, action: "test" },
  });
  const linked = await db.ruleExecution.findUniqueOrThrow({
    where: { id: executionId },
    include: {
      commands: { include: { acknowledgement: true } },
      alerts: true,
      rule: { include: { sensor: { include: { readings: true } } } },
    },
  });
  expect(linked.commands[0].acknowledgement?.outcome).toBe("SUCCESS");
  expect(linked.alerts[0].deviceId).toBe(deviceId);
  expect(linked.rule.sensor.readings[0].value.toString()).toBe("21.123456");
  await expect(
    db.acknowledgement.create({
      data: { commandId: command.id, outcome: "FAILURE" },
    }),
  ).rejects.toMatchObject({ code: "P2002" });
});
it("rejects missing parents and duplicate keys", async () => {
  await expect(
    db.device.create({
      data: {
        key: "orphan",
        kind: "HYBRID",
        name: "test",
        locationId: randomUUID(),
      },
    }),
  ).rejects.toMatchObject({ code: "P2003" });
  await expect(
    db.device.create({
      data: {
        key: seed.device.key,
        kind: "HYBRID",
        name: "test",
        locationId: seed.location.id,
      },
    }),
  ).rejects.toMatchObject({ code: "P2002" });
});
it("enforces SQL constraints outside the request layer", async () => {
  await expect(
    db.$executeRaw`UPDATE "DeviceConfiguration" SET "intervalSeconds"=0 WHERE "deviceId"=${seed.device.id}::uuid`,
  ).rejects.toThrow(/valid_interval|23514/);
  await expect(
    db.$executeRaw`INSERT INTO "Command" ("deviceId",action) VALUES (${seed.device.id}::uuid,'sample')`,
  ).rejects.toThrow(/one_origin|23514/);
  expect(
    (
      await db.deviceConfiguration.findUniqueOrThrow({
        where: { deviceId: seed.device.id },
      })
    ).intervalSeconds,
  ).toBe(60);
});
it("serves persisted data, filters, IDs and request correlation", async () => {
  const response = await request(app)
    .get("/api/v1/devices?kind=SENSOR&limit=1")
    .set("Cookie", member)
    .expect(200);
  expect(response.body.requestId).toBe(response.headers["x-request-id"]);
  expect(response.body.data[0].location.id).toBe(seed.location.id);
  await request(app)
    .get("/api/v1/devices/" + seed.device.id)
    .set("Cookie", member)
    .expect(200)
    .expect((res) =>
      expect(res.body.data.sensors[0].metric).toBe("temperature"),
    );
  await request(app)
    .get("/api/v1/devices/" + randomUUID())
    .set("Cookie", member)
    .expect(404);
});
it.each([
  "?limit=0",
  "?offset=-1",
  "?kind=bad",
  "?limit=101",
  "?extra=x",
  "?locationId=no",
  "/oops",
  "?limit=1&limit=2",
])("rejects invalid requests %s", async (suffix) => {
  const response = await request(app)
    .get("/api/v1/devices" + suffix)
    .set("Cookie", member)
    .expect(400);
  expect(response.body.error.code).toBe("INVALID_REQUEST");
});
it("registers only a standard user, hashes passwords and rejects duplicate email", async () => {
  const data = {
    displayName: "Local reader",
    email: "Reader@example.org",
    password: randomUUID(),
  };
  await post("register")
    .send({ ...data, role: "ADMIN" })
    .expect(400);
  await post("register")
    .send({ ...data, password: "short" })
    .expect(400);
  const res = await post("register").send(data).expect(201);
  expect(res.body.data.user.role).toBe("USER");
  expect(res.text).not.toContain("password");
  expect(res.headers["set-cookie"][0]).toMatch(/HttpOnly.*SameSite=Strict/);
  const user = await db.user.findUniqueOrThrow({
    where: { email: "reader@example.org" },
  });
  expect(user.passwordHash).toMatch(/^\$argon2id\$/);
  await post("register")
    .send({ ...data, email: data.email.toLowerCase() })
    .expect(409);
  const token = await login(data.email, data.password);
  await request(app).get("/api/v1/auth/me").set("Cookie", token).expect(200);
});
it("returns the same error for unknown email and incorrect password", async () => {
  const first = await post("login")
    .send({ email: demo.DEMO_USER_EMAIL, password: randomUUID() })
    .expect(401);
  const second = await post("login")
    .send({ email: "unknown@example.org", password: randomUUID() })
    .expect(401);
  expect(first.body.error).toEqual(second.body.error);
});
it("blocks untrusted origins and missing custom headers", async () => {
  await request(app)
    .post("/api/v1/auth/logout")
    .set("Cookie", member)
    .expect(403);
  await post("logout")
    .set("Cookie", member)
    .set("Origin", "https://other.example")
    .expect(403);
  await post("login")
    .set("Content-Type", "application/json")
    .send("{")
    .expect(400);
});
it("denies anonymous and invalid sessions", async () => {
  await request(app).get("/api/v1/devices").expect(401);
  await request(app)
    .get("/api/v1/devices/" + seed.device.id)
    .expect(401);
  await request(app)
    .get("/api/v1/auth/me")
    .set("Cookie", member + "bad")
    .expect(401);
});
it("isolates device lists and detail queries while granting administrators access", async () => {
  const data = {
    displayName: "Second user",
    email: "another@example.org",
    password: randomUUID(),
  };
  const second = await post("register").send(data).expect(201);
  const other = cookie(second);
  const device = await db.device.create({
    data: {
      name: "Other",
      kind: "SENSOR",
      key: "other",
      locationId: seed.location.id,
      ownerId: second.body.data.user.id,
    },
  });
  const list = await request(app)
    .get("/api/v1/devices?locationId=" + seed.location.id)
    .set("Cookie", other)
    .expect(200);
  expect(list.body.data.map((d: { id: string }) => d.id)).toEqual([device.id]);
  await request(app)
    .get("/api/v1/devices/" + seed.device.id)
    .set("Cookie", other)
    .expect(404);
  await request(app)
    .get("/api/v1/devices/" + device.id)
    .set("Cookie", member)
    .expect(404);
  await request(app)
    .get("/api/v1/devices/" + device.id)
    .set("Cookie", admin)
    .expect(200);
  await request(app)
    .get("/api/v1/admin/summary")
    .set("Cookie", member)
    .expect(403);
  await request(app)
    .get("/api/v1/admin/summary")
    .set("Cookie", admin)
    .expect(200);
});
it("revokes one session and rejects replay while another remains active", async () => {
  const token = await login(demo.DEMO_USER_EMAIL, demo.DEMO_USER_PASSWORD);
  const res = await post("logout").set("Cookie", token).expect(204);
  expect(res.headers["set-cookie"][0]).toContain("1970");
  await request(app).get("/api/v1/auth/me").set("Cookie", token).expect(401);
  await request(app).get("/api/v1/auth/me").set("Cookie", member).expect(200);
});
it("rejects expired JWTs and expired database sessions independently", async () => {
  const auth = authService(db, settings);
  const creds = {
    email: demo.DEMO_USER_EMAIL,
    password: demo.DEMO_USER_PASSWORD,
  };
  const { token } = await auth.login(creds);
  const identity = await auth.authenticate(token);
  await db.session.update({
    where: { id: identity.sessionId },
    data: {
      createdAt: new Date(Date.now() - 120000),
      expiresAt: new Date(Date.now() - 60000),
    },
  });
  await request(app)
    .get("/api/v1/auth/me")
    .set("Cookie", "nexus_session=" + token)
    .expect(401);
  const short = await authService(db, { ...settings, seconds: 2 }).login(creds);
  const active = await auth.authenticate(short.token);
  await db.session.update({
    where: { id: active.sessionId },
    data: { expiresAt: new Date(Date.now() + 60000) },
  });
  await new Promise((resolve) => setTimeout(resolve, 2100));
  await request(app)
    .get("/api/v1/auth/me")
    .set("Cookie", "nexus_session=" + short.token)
    .expect(401);
}, 10000);
const base = {
  name: "Room sensor",
  key: "room-1",
  location: "Test lab",
  groupName: "West",
  type: "humidity",
  enabled: true,
  intervalSeconds: 10,
  minimum: 10,
  maximum: 90,
  desired: null,
};
const root = "/api/v1/devices";
const write = { "X-Nexus-Request": "1" };
it("persists edits, isolates writes and preserves the deleted key", async () => {
  const created = await request(app)
    .post(root)
    .set(write)
    .set("Cookie", member)
    .send(base)
    .expect(201);
  const id = created.body.data.id;
  const path = root + "/" + id;
  await request(app)
    .post(root)
    .set(write)
    .set("Cookie", admin)
    .send(base)
    .expect(409);
  const foreign = cookie(
    await post("register")
      .send({
        email: "isolated@example.org",
        password: randomUUID(),
        displayName: "Other",
      })
      .expect(201),
  );
  await request(app)
    .put(path)
    .set(write)
    .set("Cookie", foreign)
    .send(base)
    .expect(404);
  await request(app).delete(path).set(write).set("Cookie", foreign).expect(404);
  await request(app)
    .put(path)
    .set(write)
    .set("Cookie", member)
    .send({ ...base, key: seed.device.key })
    .expect(409);
  await request(app)
    .put(path)
    .set(write)
    .set("Cookie", member)
    .send({
      ...base,
      name: "Moved",
      location: "East",
      maximum: 95,
      intervalSeconds: 42,
    })
    .expect(200);
  const saved = await request(app).get(path).set("Cookie", member).expect(200);
  expect(saved.body.data).toMatchObject({
    name: "Moved",
    state: null,
    configuration: { intervalSeconds: 42 },
    location: { name: "East" },
    sensors: [{ maximum: "95", unit: "%" }],
  });
  await request(app).delete(path).set(write).set("Cookie", admin).expect(204);
  await request(app).get(path).set("Cookie", member).expect(404);
  expect(
    (await db.device.findUniqueOrThrow({ where: { id } })).deletedAt,
  ).toBeInstanceOf(Date);
  await request(app)
    .post(root)
    .set(write)
    .set("Cookie", member)
    .send(base)
    .expect(409);
});
it("stores actuator intent without reporting state or sending commands", async () => {
  const data = {
    ...base,
    type: "lock",
    key: "test-lock",
    minimum: null,
    maximum: null,
    desired: "LOCKED",
  };
  const res = await request(app)
    .post(root)
    .set(write)
    .set("Cookie", member)
    .send(data)
    .expect(201);
  const id = res.body.data.id;
  await request(app)
    .put(root + "/" + id)
    .set(write)
    .set("Cookie", admin)
    .send({ ...data, desired: "UNLOCKED" })
    .expect(200);
  expect(
    await db.device.findUnique({
      where: { id },
      include: {
        configuration: true,
        state: true,
        commands: true,
        sensors: true,
      },
    }),
  ).toMatchObject({
    configuration: { desired: "UNLOCKED" },
    state: null,
    commands: [],
    sensors: [],
  });
});
it("rejects invalid settings and client-controlled authority", async () => {
  await request(app).post(root).set("Cookie", member).send(base).expect(403);
  await request(app).post(root).set(write).send(base).expect(401);
  for (const change of [
    { maximum: 101 },
    { minimum: 90 },
    { intervalSeconds: 0 },
    { intervalSeconds: 1.2 },
    { type: "motion" },
    { type: "bogus" },
    { desired: "ON" },
    { ownerId: randomUUID() },
    { state: "ONLINE" },
    { key: "bad/key" },
    { unit: "V" },
  ]) {
    await request(app)
      .post(root)
      .set(write)
      .set("Cookie", member)
      .send({ ...base, ...change })
      .expect(400);
  }
});
it("signs out all sessions for only the caller", async () => {
  const token = await login(demo.DEMO_USER_EMAIL, demo.DEMO_USER_PASSWORD);
  await post("logout-all").set("Cookie", token).expect(204);
  for (const value of [token, member])
    await request(app).get("/api/v1/auth/me").set("Cookie", value).expect(401);
  await request(app).get("/api/v1/auth/me").set("Cookie", admin).expect(200);
});
