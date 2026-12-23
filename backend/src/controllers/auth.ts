import express, { Router, type RequestHandler } from "express";
import { parse } from "cookie";
import { rateLimit } from "express-rate-limit";
import { ApiError } from "../errors.js";
import type { authService } from "../services/auth.js";

type Auth = ReturnType<typeof authService>;
export function authController(auth: Auth) {
  const router = Router();
  const name = "nexus_session";
  const options = {
    httpOnly: true,
    secure: auth.settings.secure,
    sameSite: "strict" as const,
    path: "/api",
  };
  const limit = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 30,
    standardHeaders: true,
    legacyHeaders: false,
    handler: (_req, _res, next) =>
      next(
        new ApiError(
          429,
          "RATE_LIMIT",
          "Too many attempts. Try again in 15 minutes.",
        ),
      ),
  });
  router.use("/api/v1", (req, _res, next) => {
    if (
      !["GET", "HEAD", "OPTIONS"].includes(req.method) &&
      (req.get("X-Nexus-Request") !== "1" ||
        (req.get("Origin") !== undefined &&
          !auth.settings.allowsOrigin(req.get("Origin"))))
    )
      throw new ApiError(
        403,
        "INVALID_ORIGIN",
        "Open IoT Nexus at " + auth.settings.origin + " and try again.",
      );
    next();
  });
  for (const action of ["register", "login"] as const) {
    router.post(
      "/api/v1/auth/" + action,
      limit,
      express.json({ limit: "8kb" }),
      async (req, res) => {
        const { token, user, expiresAt } = await auth[action](req.body);
        res
          .cookie(name, token, { ...options, expires: expiresAt })
          .status(action === "register" ? 201 : 200)
          .json({ data: { user, expiresAt }, requestId: res.locals.requestId });
      },
    );
  }
  const guard: RequestHandler = async (req, res, next) => {
    res.locals.identity = await auth.authenticate(
      parse(req.headers.cookie ?? "")[name],
    );
    next();
  };
  router.use("/api", guard);
  router.get("/api/v1/auth/me", (_req, res) => {
    const { user, expiresAt } = res.locals.identity;
    res.json({ data: { user, expiresAt }, requestId: res.locals.requestId });
  });
  for (const action of ["logout", "logout-all"]) {
    router.post("/api/v1/auth/" + action, async (_req, res) => {
      const { user, sessionId } = res.locals.identity;
      await auth.revoke(user.id, action === "logout" ? sessionId : undefined);
      res.clearCookie(name, options).status(204).end();
    });
  }
  router.get("/api/v1/admin/summary", async (_req, res) => {
    if (res.locals.identity.user.role !== "ADMIN")
      throw new ApiError(403, "FORBIDDEN", "Administrator access required.");
    res.json({ data: await auth.summary(), requestId: res.locals.requestId });
  });
  return router;
}
