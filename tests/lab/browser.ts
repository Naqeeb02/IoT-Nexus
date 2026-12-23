import { fork } from "node:child_process";
import { once } from "node:events";
import { randomBytes } from "node:crypto";
import { createRequire } from "node:module";
import { existsSync } from "node:fs";
import "dotenv/config";

if (!existsSync("frontend/dist/index.html"))
  throw Error("Run npm run build first.");
const env = { ...process.env, JWT_SECRET: randomBytes(32).toString("hex") };
for (const role of ["USER", "ADMIN"]) {
  Object.assign(env, {
    ["DEMO_" + role + "_EMAIL"]: role.toLowerCase() + "@dev.example.invalid",
    ["DEMO_" + role + "_PASSWORD"]: randomBytes(24).toString("hex"),
  });
}
const server = fork("tests/lab/server.ts", ["--fixtures"], {
  execArgv: ["--import", "tsx"],
  env,
});
try {
  const origin = await Promise.race([
    once(server, "message").then(([url]) => new URL(url)),
    once(server, "exit").then(() => {
      throw Error("Fixture service exited before startup");
    }),
  ]);
  const cli = createRequire(import.meta.url).resolve("@playwright/test/cli");
  const runner = fork(cli, ["test", ...process.argv.slice(2)], {
    execArgv: [],
    env: { ...env, WEB_PORT: origin.port, NEXUS_TEST_ORIGIN: origin.origin },
  });
  const [code] = await once(runner, "exit");
  process.exitCode = code ?? 1;
} finally {
  if (server.connected) server.disconnect();
}
