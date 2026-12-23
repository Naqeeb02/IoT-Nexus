import { randomBytes } from "node:crypto";
import { URL } from "node:url";
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { parse } from "dotenv";
const file = new URL("../.env", import.meta.url);
let contents = readFileSync(
  existsSync(file) ? file : new URL("../.env.example", import.meta.url),
  "utf8",
);
const values = parse(contents);
for (const [name, value] of Object.entries({
  JWT_SECRET: randomBytes(32).toString("hex"),
  DEMO_ADMIN_EMAIL: "admin@dev.example.invalid",
  DEMO_USER_EMAIL: "member@dev.example.invalid",
  DEMO_ADMIN_PASSWORD: randomBytes(20).toString("base64url"),
  DEMO_USER_PASSWORD: randomBytes(20).toString("base64url"),
})) {
  if (values[name]) continue;
  const pattern = new RegExp("^" + name + "=[ \\t]*$", "m");
  const line = name + "=" + value;
  contents = pattern.test(contents)
    ? contents.replace(pattern, line)
    : contents + "\n" + line + "\n";
}
writeFileSync(file, contents, { mode: 0o600 });
