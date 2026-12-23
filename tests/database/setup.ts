import "dotenv/config";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import pg from "pg";
import { connectDatabase } from "../../backend/src/database.js";

export async function migratedDatabase() {
  const url = new URL(process.env.DATABASE_URL ?? "");
  if (
    !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) ||
    url.search ||
    process.env.NODE_ENV === "production"
  )
    throw Error(
      "Database tests require a local PostgreSQL URL without overrides.",
    );
  // CREATE DATABASE has no IF NOT EXISTS here. Never reuse a database or reset existing data.
  const name = "nexus_test_" + randomUUID().replaceAll("-", "");
  url.pathname = "/postgres";
  const admin = new pg.Client({ connectionString: url.href });
  await admin.connect();
  try {
    await admin.query('CREATE DATABASE "' + name + '"');
  } finally {
    await admin.end();
  }
  url.pathname = "/" + name;
  console.log("Isolated database:", name);
  const run = (...args: string[]) =>
    execFileSync(
      process.execPath,
      ["node_modules/prisma/build/index.js", "migrate", ...args],
      { env: { ...process.env, DATABASE_URL: url.href }, stdio: "inherit" },
    );
  run("deploy");
  run("deploy");
  run(
    "diff",
    "--from-config-datasource",
    "--to-schema",
    "backend/prisma/schema.prisma",
    "--exit-code",
  );
  const db = connectDatabase(url.href);
  return { db, name };
}
