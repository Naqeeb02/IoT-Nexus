import { expect, it } from "vitest";
import request from "supertest";
import { randomUUID } from "node:crypto";
import { decode, requestSchema, responseSchema } from "@nexus/shared";
import { createApp } from "../../backend/src/app.js";
const unusedDevices = {
  save: async () => {
    throw Error("unexpected write");
  },
  remove: async () => {
    throw Error("unexpected removal");
  },
  list: () => {
    throw Error("unexpected device list");
  },
  get: async () => {
    throw Error("unexpected lookup");
  },
};

it("returns a correlated 503 when the database probe fails", async () => {
  const app = createApp(
    async () => {
      throw Error("unexpected aggregate probe");
    },
    async () => false,
    unusedDevices,
  );
  const response = await request(app).get("/health/db").expect(503);
  expect(response.body.error.code).toBe("DATABASE_UNAVAILABLE");
  expect(response.body.requestId).toBe(response.headers["x-request-id"]);
});

it("does not expose internal exception details", async () => {
  const app = createApp(
    async () => {
      throw Error("private detail");
    },
    async () => false,
    unusedDevices,
  );
  const response = await request(app).get("/health").expect(500);
  expect(response.body.error.code).toBe("INTERNAL_ERROR");
  expect(response.text).not.toContain("private detail");
});

it("distinguishes a simulator response from a request", () => {
  const id = randomUUID();
  expect(requestSchema.parse({ id })).toEqual({ id });
  expect(responseSchema.safeParse({ id }).success).toBe(false);
  expect(responseSchema.parse({ id, service: "simulator" }).id).toBe(id);
});
it.each([
  "{",
  "{}",
  '{"id":"invalid"}',
  JSON.stringify({ id: randomUUID(), extra: true }),
])("ignores malformed requests %s", (payload) => {
  expect(decode(requestSchema, payload)).toBeUndefined();
});
it.each([
  [true, true, true, 200],
  [false, true, true, 503],
  [true, true, false, 503],
  [true, false, false, 503],
] as const)(
  "reports database=%s mqtt=%s simulator=%s",
  async (database, mqtt, simulator, status) => {
    const checks = { database, mqtt, simulator };
    await request(
      createApp(
        async () => checks,
        async () => database,
        unusedDevices,
      ),
    )
      .get("/health")
      .expect("Cache-Control", "no-store")
      .expect(status, checks);
  },
);
