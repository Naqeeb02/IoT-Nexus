import "dotenv/config";
import { connectDatabase } from "../src/database.js";
import { seedDevelopment } from "./fixtures.js";
import { seedAccounts } from "./demo.js";

const url = new URL(process.env.DATABASE_URL ?? "");
if (
  process.env.NODE_ENV === "production" ||
  !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) ||
  url.pathname !== "/nexus" ||
  url.search
)
  throw Error(
    "Development seed requires a local nexus database without URL overrides.",
  );
const db = connectDatabase(url.href);
try {
  const { device } = await seedDevelopment(db);
  await seedAccounts(db, process.env, device.id);
  console.log("Development seed ready:", device.key);
} finally {
  await db.$disconnect();
}
