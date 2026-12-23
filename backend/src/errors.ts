import type { ErrorRequestHandler } from "express";
import { ZodError } from "zod";
import { Prisma } from "./generated/prisma/client.js";
import { log } from "./logger.js";

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}
export const handleError: ErrorRequestHandler = (err, _req, res, next) => {
  if (res.headersSent) return next(err);
  const requestId = res.locals.requestId;
  if (err instanceof ZodError) {
    res.status(400).json({
      error: {
        code: "INVALID_REQUEST",
        message: "Check the supplied fields.",
        issues: err.issues.map((i) => ({ path: i.path, message: i.message })),
      },
      requestId,
    });
    return;
  }
  let failure = new ApiError(500, "INTERNAL_ERROR", "Unexpected server error.");
  if (err instanceof ApiError) failure = err;
  else if (err?.type === "entity.parse.failed")
    failure = new ApiError(400, "INVALID_JSON", "Invalid JSON body.");
  else if (err?.type === "entity.too.large")
    failure = new ApiError(413, "PAYLOAD_TOO_LARGE", "Request too large.");
  else if (err instanceof URIError)
    failure = new ApiError(400, "INVALID_REQUEST", "Invalid URL encoding.");
  else if (
    err instanceof Prisma.PrismaClientInitializationError ||
    (err instanceof Prisma.PrismaClientKnownRequestError &&
      ["P1001", "P1002", "P1017", "P2024"].includes(err.code)) ||
    ["ECONNREFUSED", "ETIMEDOUT"].includes(err?.code)
  ) {
    failure = new ApiError(
      503,
      "DATABASE_UNAVAILABLE",
      "Database unavailable.",
    );
  }
  if (failure.status >= 500)
    log("error", "http.failure", {
      requestId,
      code: failure.code,
      type: err?.name,
    });
  res.status(failure.status).json({
    error: { code: failure.code, message: failure.message },
    requestId,
  });
};
