import { randomUUID } from "node:crypto";
import type { RequestHandler } from "express";

export function log(
  level: "info" | "error",
  event: string,
  fields: Record<string, unknown> = {},
) {
  const line = JSON.stringify({
    timestamp: new Date().toISOString(),
    level,
    event,
    ...fields,
  });
  if (level === "error") console.error(line);
  else console.log(line);
}

export const requestLog: RequestHandler = (req, res, next) => {
  const requestId = randomUUID();
  const start = performance.now();
  res.locals.requestId = requestId;
  res.set({ "X-Request-Id": requestId, "Cache-Control": "no-store" });
  res.once("finish", () =>
    log("info", "http.request", {
      requestId,
      method: req.method,
      route: req.route?.path ?? "unmatched",
      status: res.statusCode,
      durationMs: Math.round(performance.now() - start),
    }),
  );
  next();
};
