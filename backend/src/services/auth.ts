import { SignJWT, jwtVerify } from "jose";
import { z } from "zod";
import { Prisma, type PrismaClient } from "../generated/prisma/client.js";
import { ApiError } from "../errors.js";
import {
  credentials,
  registration,
  hashPassword,
  matches,
} from "./passwords.js";

export function authSettings(env: Record<string, string | undefined>) {
  const key = z
    .string()
    .regex(/^[a-f0-9]{64}$/i, "Run npm run auth:setup to configure JWT_SECRET.")
    .parse(env.JWT_SECRET);
  const seconds = z.coerce
    .number()
    .int()
    .min(60)
    .max(86400)
    .default(3600)
    .parse(env.SESSION_TTL_SECONDS);
  const port = env.WEB_PORT || "5173";
  const origin = env.WEB_ORIGIN ?? "http://127.0.0.1:" + port;
  const allowedOrigins = new Set([origin]);
  if (env.NODE_ENV !== "production" && env.WEB_ORIGIN === undefined)
    allowedOrigins.add("http://localhost:" + port);
  return {
    key: Buffer.from(key, "hex"),
    seconds,
    secure: env.NODE_ENV === "production",
    origin,
    allowsOrigin: (value?: string) =>
      value !== undefined && allowedOrigins.has(value),
  };
}
const issuer = "iot-nexus-api";
const audience = "iot-nexus-web";
const unauthorized = () =>
  new ApiError(401, "UNAUTHENTICATED", "Please sign in to continue.");
const profileFields = {
  id: true,
  email: true,
  displayName: true,
  roles: { select: { role: { select: { name: true } } } },
} as const;
function profile(row: Prisma.UserGetPayload<{ select: typeof profileFields }>) {
  const names = row.roles.map((r) => r.role.name);
  const role = names.includes("ADMIN")
    ? "ADMIN"
    : names.includes("USER")
      ? "USER"
      : null;
  if (!role) throw unauthorized();
  return { id: row.id, email: row.email, displayName: row.displayName, role };
}
export type Principal = ReturnType<typeof profile>;

export function authService(
  db: PrismaClient,
  settings: ReturnType<typeof authSettings>,
) {
  async function issue(user: Principal, passwordHash: string | null) {
    const now = Math.floor(Date.now() / 1000);
    const expiry = now + settings.seconds;
    const expiresAt = new Date(expiry * 1000);
    const session = await db.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<
        { id: string }[]
      >`SELECT id FROM "User" WHERE id=${user.id}::uuid AND active AND "passwordHash"=${passwordHash} FOR UPDATE`;
      if (!locked.length) throw unauthorized();
      return tx.session.create({ data: { userId: user.id, expiresAt } });
    });
    const token = await new SignJWT({})
      .setProtectedHeader({ alg: "HS256", typ: "JWT" })
      .setSubject(user.id)
      .setJti(session.id)
      .setIssuer(issuer)
      .setAudience(audience)
      .setIssuedAt(now)
      .setExpirationTime(expiry)
      .sign(settings.key);
    return { token, user, expiresAt };
  }
  return {
    settings,
    async register(body: unknown) {
      const { email, password, displayName } = registration.parse(body);
      const passwordHash = await hashPassword(password);
      try {
        const user = await db.user.create({
          data: {
            email,
            displayName,
            passwordHash,
            roles: { create: { role: { connect: { name: "USER" } } } },
          },
          select: profileFields,
        });
        return issue(profile(user), passwordHash);
      } catch (err) {
        if (
          err instanceof Prisma.PrismaClientKnownRequestError &&
          err.code === "P2002"
        )
          throw new ApiError(
            409,
            "EMAIL_IN_USE",
            "This email is already registered.",
          );
        throw err;
      }
    },
    async login(body: unknown) {
      const { email, password } = credentials.parse(body);
      const user = await db.user.findUnique({
        where: { email },
        select: { ...profileFields, passwordHash: true, active: true },
      });
      if (!(await matches(user?.passwordHash, password)) || !user?.active)
        throw new ApiError(
          401,
          "INVALID_CREDENTIALS",
          "Email or password is incorrect.",
        );
      return issue(profile(user), user.passwordHash);
    },
    async authenticate(token?: string) {
      if (!token) throw unauthorized();
      const { payload } = await jwtVerify(token, settings.key, {
        algorithms: ["HS256"],
        issuer,
        audience,
        typ: "JWT",
        requiredClaims: ["exp", "iat", "sub", "jti"],
      }).catch(() => {
        throw unauthorized();
      });
      const claims = z
        .object({ sub: z.uuid(), jti: z.uuid() })
        .safeParse(payload);
      if (!claims.success) throw unauthorized();
      const session = await db.session.findFirst({
        where: {
          id: claims.data.jti,
          userId: claims.data.sub,
          revokedAt: null,
          expiresAt: { gt: new Date() },
          user: { active: true, passwordHash: { not: null } },
        },
        select: { id: true, expiresAt: true, user: { select: profileFields } },
      });
      if (!session) throw unauthorized();
      return {
        user: profile(session.user),
        sessionId: session.id,
        expiresAt: session.expiresAt,
      };
    },
    async revoke(userId: string, sessionId?: string) {
      await db.session.updateMany({
        where: { userId, id: sessionId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    },
    async summary() {
      const [accounts, devices] = await Promise.all([
        db.user.count({ where: { passwordHash: { not: null } } }),
        db.device.count({ where: { deletedAt: null } }),
      ]);
      return { accounts, devices };
    },
  };
}
