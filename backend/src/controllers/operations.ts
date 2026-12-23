import { Router, json } from "express";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import { Prisma, type PrismaClient } from "../generated/prisma/client.js";
import { ApiError } from "../errors.js";
import {
  registration,
  matches,
  hashPassword,
  password,
} from "../services/passwords.js";

const preferences = z.strictObject({
  theme: z.enum(["dark", "light"]).optional(),
  notifications: z.boolean().optional(),
  timeZone: z
    .string()
    .max(80)
    .refine((zone) => {
      try {
        new Intl.DateTimeFormat("en", { timeZone: zone });
        return true;
      } catch {
        return false;
      }
    }, "Choose a supported time zone.")
    .optional(),
});
const forbidden = () =>
  new ApiError(403, "FORBIDDEN", "Administrator access required.");
const pageInput = z.coerce.number().int().min(1).max(1000000).default(1);
const activeAdmin = {
  active: true,
  passwordHash: { not: null },
  roles: { some: { role: { name: "ADMIN" } } },
};
export function operations(db: PrismaClient) {
  const router = Router();
  const body = json({ limit: "8kb" });
  router.get("/preferences", async (_req, res) => {
    const row = await db.user.findUniqueOrThrow({
      where: { id: res.locals.identity.user.id },
      select: { preferences: true },
    });
    res.json({ data: preferences.parse(row.preferences) });
  });
  router.patch("/preferences", body, async (req, res) => {
    const change = preferences.parse(req.body);
    const [row] = await db.$queryRaw<
      { preferences: unknown }[]
    >`UPDATE "User" SET preferences=preferences||${JSON.stringify(change)}::jsonb,"updatedAt"=now() WHERE id=${res.locals.identity.user.id}::uuid RETURNING preferences`;
    res.json({ data: row.preferences });
  });
  router.patch(
    "/profile",
    rateLimit({
      windowMs: 900000,
      limit: 20,
      handler: (_req, _res, next) =>
        next(
          new ApiError(429, "RATE_LIMIT", "Too many attempts. Please wait."),
        ),
    }),
    body,
    async (req, res) => {
      const { user, sessionId } = res.locals.identity;
      const input = z
        .strictObject({
          displayName: registration.shape.displayName,
          email: z.string().trim().toLowerCase(),
          current: z.string().max(128),
          password: password.optional(),
        })
        .parse(req.body);
      const sensitive = input.email !== user.email || !!input.password;
      if (input.email !== user.email)
        registration.shape.email.parse(input.email);
      const before = await db.user.findUniqueOrThrow({
        where: { id: user.id },
        select: { passwordHash: true },
      });
      if (sensitive && !(await matches(before.passwordHash, input.current)))
        throw new ApiError(400, "PASSWORD", "Current password is incorrect.");
      const passwordHash = input.password
        ? await hashPassword(input.password)
        : undefined;
      try {
        await db.$transaction(async (tx) => {
          const saved = await tx.user.updateMany({
            where: {
              id: user.id,
              email: user.email,
              passwordHash: before.passwordHash,
              active: true,
            },
            data: {
              displayName: input.displayName,
              email: input.email,
              passwordHash,
            },
          });
          if (!saved.count)
            throw new ApiError(
              409,
              "CHANGED",
              "Reload your profile before editing.",
            );
          if (sensitive)
            await tx.session.updateMany({
              where: {
                userId: user.id,
                id: { not: sessionId },
                revokedAt: null,
              },
              data: { revokedAt: new Date() },
            });
          await tx.activityLog.create({
            data: {
              actorId: user.id,
              action: passwordHash ? "Password changed" : "Profile updated",
              metadata: { resource: user.id, outcome: "SUCCESS" },
            },
          });
        });
      } catch (e) {
        if (
          e instanceof Prisma.PrismaClientKnownRequestError &&
          e.code === "P2002"
        )
          throw new ApiError(409, "EMAIL", "Email already registered.");
        throw e;
      }
      res.status(204).end();
    },
  );
  router.get("/activity", async (req, res) => {
    const user = res.locals.identity.user;
    const { q, page, outcome, scope } = z
      .strictObject({
        q: z.string().trim().max(100).default(""),
        page: pageInput,
        outcome: z
          .enum(["SUCCESS", "FAILURE", "OBSERVED", "REQUESTED", "SKIPPED"])
          .optional(),
        scope: z.enum(["mine", "all", "admin"]).default("mine"),
      })
      .parse(req.query);
    if (scope !== "mine" && user.role !== "ADMIN") throw forbidden();
    const match = { contains: q, mode: "insensitive" as const };
    const where: Prisma.ActivityLogWhereInput = {
      AND: [
        scope === "mine"
          ? { OR: [{ actorId: user.id }, { device: { ownerId: user.id } }] }
          : scope === "admin"
            ? { action: { startsWith: "Admin " } }
            : {},
        q
          ? {
              OR: [
                { action: match },
                { actor: { displayName: match } },
                { device: { name: match } },
                { device: { key: match } },
                { metadata: { path: ["resource"], string_contains: q } },
              ],
            }
          : {},
        outcome ? { metadata: { path: ["outcome"], equals: outcome } } : {},
      ],
    };
    const rows = await db.activityLog.findMany({
      where,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: (page - 1) * 25,
      take: 26,
      include: {
        actor: { select: { displayName: true } },
        device: { select: { name: true, key: true } },
      },
    });
    res.json({
      data: {
        more: rows.length > 25,
        rows: rows.slice(0, 25).map((r) => {
          const m = z
            .object({
              resource: z.uuid().optional(),
              outcome: z
                .enum([
                  "SUCCESS",
                  "FAILURE",
                  "OBSERVED",
                  "REQUESTED",
                  "SKIPPED",
                ])
                .optional(),
            })
            .safeParse(r.metadata).data;
          return {
            id: String(r.id),
            at: r.createdAt,
            actor: r.actor?.displayName ?? "System",
            actorId: r.actorId,
            action: r.action,
            device: r.device?.name,
            key: r.device?.key,
            resource: m?.resource ?? r.deviceId,
            outcome: m?.outcome ?? "Unspecified",
          };
        }),
      },
    });
  });
  router.use("/admin", (_req, res, next) => {
    if (res.locals.identity.user.role !== "ADMIN") throw forbidden();
    next();
  });
  router.get("/admin/users", async (req, res) => {
    const { page, q } = z
      .strictObject({
        page: pageInput,
        q: z.string().trim().max(100).default(""),
      })
      .parse(req.query);
    const match = { contains: q, mode: "insensitive" as const };
    const rows = await db.user.findMany({
      where: {
        passwordHash: { not: null },
        OR: [{ displayName: match }, { email: match }],
      },
      select: {
        id: true,
        displayName: true,
        email: true,
        active: true,
        roles: { select: { role: { select: { name: true } } } },
      },
      orderBy: { email: "asc" },
      skip: (page - 1) * 25,
      take: 26,
    });
    res.json({
      data: {
        more: rows.length > 25,
        rows: rows.slice(0, 25).map(({ roles, ...u }) => ({
          ...u,
          role: roles.some((r) => r.role.name === "ADMIN") ? "ADMIN" : "USER",
        })),
      },
    });
  });
  router.patch("/admin/users/:id", body, async (req, res) => {
    const actorId: string = res.locals.identity.user.id,
      id = z.uuid().parse(req.params.id);
    const input = z
      .union([
        z.strictObject({ role: z.enum(["USER", "ADMIN"]) }),
        z.strictObject({ active: z.boolean() }),
      ])
      .parse(req.body);
    await db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Role" WHERE name='ADMIN' FOR UPDATE`;
      await tx.$queryRaw`SELECT id FROM "User" WHERE id=${id}::uuid FOR UPDATE`;
      if (
        !(await tx.user.findFirst({ where: { id: actorId, ...activeAdmin } }))
      )
        throw forbidden();
      if (
        !(await tx.user.findFirst({
          where: { id, passwordHash: { not: null } },
        }))
      )
        throw new ApiError(404, "USER", "Account unavailable.");
      if ("role" in input) {
        const role = await tx.role.findUniqueOrThrow({
          where: { name: input.role },
        });
        await tx.userRole.deleteMany({
          where: {
            userId: id,
            role: { name: { in: ["ADMIN", "USER"], not: input.role } },
          },
        });
        await tx.userRole.upsert({
          where: { userId_roleId: { userId: id, roleId: role.id } },
          update: {},
          create: { userId: id, roleId: role.id },
        });
      } else await tx.user.update({ where: { id }, data: input });
      if (!(await tx.user.count({ where: activeAdmin })))
        throw new ApiError(
          409,
          "LAST_ADMIN",
          "Keep at least one active administrator.",
        );
      await tx.session.updateMany({
        where: { userId: id, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      await tx.activityLog.create({
        data: {
          actorId,
          action:
            "Admin " +
            ("role" in input
              ? "assigned " + input.role
              : input.active
                ? "activated account"
                : "deactivated account"),
          metadata: { resource: id, outcome: "SUCCESS" },
        },
      });
    });
    res.status(204).end();
  });
  return router;
}
