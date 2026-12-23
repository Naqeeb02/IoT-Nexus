import type { PrismaClient } from "../src/generated/prisma/client.js";
import {
  email,
  password,
  hashPassword,
  matches,
} from "../src/services/passwords.js";

export async function seedAccounts(
  db: PrismaClient,
  env: Record<string, string | undefined>,
  deviceId: string,
) {
  const entries = await Promise.all(
    (["ADMIN", "USER"] as const).map(async (role) => {
      const address = email.parse(env["DEMO_" + role + "_EMAIL"]);
      if (!address.endsWith("@dev.example.invalid"))
        throw Error("Use the reserved demo email domain.");
      const value = password.parse(env["DEMO_" + role + "_PASSWORD"]);
      const existing = await db.user.findUnique({
        where: { email: address },
        include: { roles: { include: { role: true } } },
      });
      if (
        existing &&
        (!existing.roles.some((r) => r.role.name === role) ||
          !(await matches(existing.passwordHash, value)))
      )
        throw Error(
          "Demo identity conflicts with existing data. No credentials changed.",
        );
      return {
        role,
        address,
        passwordHash: existing?.passwordHash ?? (await hashPassword(value)),
      };
    }),
  );
  if (
    entries[0].address === entries[1].address ||
    env.DEMO_ADMIN_PASSWORD === env.DEMO_USER_PASSWORD
  )
    throw Error("Configure distinct demo identities and passwords.");
  await db.$transaction(async (tx) => {
    for (const { role, address, passwordHash } of entries) {
      const user = await tx.user.upsert({
        where: { email: address },
        update: {},
        create: {
          email: address,
          displayName: role === "ADMIN" ? "Demo administrator" : "Demo member",
          passwordHash,
          roles: { create: { role: { connect: { name: role } } } },
        },
      });
      if (role === "USER")
        await tx.device.updateMany({
          where: { id: deviceId, ownerId: null },
          data: { ownerId: user.id },
        });
    }
  });
}
