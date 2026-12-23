import { expect, it } from "vitest";
import { randomBytes } from "node:crypto";
import { authSettings } from "../../backend/src/services/auth.js";

const env = { JWT_SECRET: randomBytes(32).toString("hex"), WEB_PORT: "5190" };
it("accepts only the two local development origins on the configured port", () => {
  const { allowsOrigin } = authSettings(env);
  expect(allowsOrigin("http://127.0.0.1:5190")).toBe(true);
  expect(allowsOrigin("http://localhost:5190")).toBe(true);
  for (const origin of [
    undefined,
    "null",
    "http://localhost:5173",
    "https://localhost:5190",
    "http://localhost.example.org:5190",
  ])
    expect(allowsOrigin(origin)).toBe(false);
});
it("keeps production and explicit origins exact", () => {
  expect(
    authSettings({ ...env, NODE_ENV: "production" }).allowsOrigin(
      "http://localhost:5190",
    ),
  ).toBe(false);
  const { allowsOrigin } = authSettings({
    ...env,
    WEB_ORIGIN: "https://nexus.example.org",
  });
  expect(allowsOrigin("https://nexus.example.org")).toBe(true);
  expect(allowsOrigin("http://localhost:5190")).toBe(false);
  expect(allowsOrigin("http://127.0.0.1:5190")).toBe(false);
});
