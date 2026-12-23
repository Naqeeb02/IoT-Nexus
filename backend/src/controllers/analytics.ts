import { Router } from "express";
import { once } from "node:events";
import { Prisma, type PrismaClient } from "../generated/prisma/client.js";
import { analysis, options, query, type Row } from "../services/analytics.js";
import {
  context,
  csv,
  headers,
  pdf,
  summaryRows,
} from "../services/reports.js";

export function analytics(db: PrismaClient) {
  const router = Router();
  router.use((_req, res, next) => {
    res.set("Cache-Control", "private, no-store");
    next();
  });
  router.get("/options", async (_req, res) => {
    res.json({
      data: await options(db, res.locals.identity.user.id),
      requestId: res.locals.requestId,
    });
  });
  for (const mode of ["dashboard", "preview", "csv", "pdf"]) {
    router.get("/" + mode, async (req, res, next) => {
      const owner: string = res.locals.identity.user.id;
      const f = query.parse(req.query);
      const generated = new Date();
      try {
        const result = await db.$transaction(
          async (tx) => {
            const a = analysis(tx, owner, f);
            if (mode === "dashboard") return { data: await a.summary() };
            if (mode === "preview") {
              const rows = a.detail
                ? await a.read(
                    Prisma.sql`${a.detail} LIMIT 26 OFFSET ${(f.page - 1) * 25}`,
                  )
                : summaryRows(await a.summary()).slice(
                    (f.page - 1) * 25,
                    f.page * 25 + 1,
                  );
              return {
                data: { rows: rows.slice(0, 25), more: rows.length > 25 },
              };
            }
            if (mode === "pdf")
              return {
                summary: await a.summary(),
                rows: a.detail
                  ? await a.read(Prisma.sql`${a.detail} LIMIT 25`)
                  : [],
              };
            const pairs = context(f);
            const write = async (chunk: string) => {
              if (res.destroyed) throw Error("Download closed");
              if (!res.write(chunk))
                await once(res, "drain", {
                  signal: AbortSignal.timeout(15000),
                });
            };
            res
              .attachment("nexus-" + f.report + ".csv")
              .type("text/csv; charset=utf-8");
            let first = true;
            async function batch(keys: string[], rows: Row[]) {
              let chunk = first
                ? "\uFEFF" +
                  csv([
                    ...keys,
                    "generatedUTC",
                    ...pairs.map(([k]) => "filter_" + k),
                  ])
                : "";
              first = false;
              for (const row of rows)
                chunk += csv([
                  ...keys.map((k) => row[k]),
                  generated,
                  ...pairs.map(([, v]) => v),
                ]);
              await write(chunk);
            }
            if (f.report === "summary") {
              const s = await a.summary();
              const rows = summaryRows(s);
              await batch(
                [...new Set(rows.flatMap((r) => Object.keys(r)))],
                rows,
              );
            } else if (a.detail) {
              await tx.$executeRaw(
                Prisma.sql`DECLARE nexus_report NO SCROLL CURSOR FOR ${a.detail}`,
              );
              for (;;) {
                const rows = await a.read(
                  Prisma.sql`FETCH FORWARD 500 FROM nexus_report`,
                );
                await batch(headers[f.report].split(" "), rows);
                if (rows.length < 500) break;
              }
            }
            return null;
          },
          { isolationLevel: "RepeatableRead", timeout: 120000 },
        );
        if (!result) res.end();
        else if ("summary" in result && result.summary)
          res
            .attachment("nexus-" + f.report + ".pdf")
            .send(await pdf(f, result.summary, result.rows, generated));
        else res.json({ data: result.data, requestId: res.locals.requestId });
      } catch (error) {
        if (res.headersSent) res.destroy();
        else {
          res.removeHeader("Content-Disposition");
          res.removeHeader("Content-Type");
          next(error);
        }
      }
    });
  }
  return router;
}
