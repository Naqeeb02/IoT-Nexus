import { defineConfig } from "@playwright/test";
import "dotenv/config";
if (
  !process.env.NEXUS_TEST_ORIGIN ||
  process.env.NEXUS_TEST_ORIGIN !== "http://127.0.0.1:" + process.env.WEB_PORT
)
  throw Error("Use npm run test:e2e for isolated browser fixtures.");
export default defineConfig({
  workers: 1,
  testDir: "tests/e2e",
  use: {
    baseURL: process.env.NEXUS_TEST_ORIGIN,
    channel: process.env.BROWSER_CHANNEL || undefined,
  },
});
