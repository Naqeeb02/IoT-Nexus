import type { Filters, Row, Summary } from "./analytics.js";
import { ApiError } from "../errors.js";

const value = (v: unknown) =>
  v instanceof Date ? v.toISOString() : String(v ?? "N/A");
export function csv(row: unknown[]) {
  return (
    row
      .map((v) => {
        const text = value(v);
        const prefix =
          typeof v === "string" &&
          /^(?:[\t\r\n]|[\s\uFEFF]*[=+@\-＝＋＠－])/.test(text)
            ? "'"
            : "";
        return '"' + prefix + text.replaceAll('"', '""') + '"';
      })
      .join(",") + "\r\n"
  );
}
export const headers = {
  inventory: "id name key type location scenario status",
  uptime:
    "id name key type location scenario status onlineSec downSec pausedSec stoppedSec unknownSec uptimePct",
  alerts:
    "id deviceId key device location scenario type severity message actual threshold createdAt acknowledgedAt resolvedAt resolutionReason status",
  automation:
    "id ruleId rule executedAt outcome detail observed devices locations",
  readings:
    "messageId id name key type location scenario at unit value event source distanceCm pumpOn",
};
export function context(f: Filters) {
  return [
    "start",
    "end",
    "device",
    "type",
    "location",
    "sensor",
    "severity",
    "scenario",
  ].map((k) => [k, f[k as keyof Filters] ?? "All"] as const);
}
export function summaryRows(s: Summary): Row[] {
  return [
    { section: "KPI", ...s.kpis },
    ...s.stats.map((r) => ({
      section: "Sensor",
      ...r,
      current:
        r.type === "rfid" || r.current == null ? r.current : Number(r.current),
    })),
  ];
}
const esc = (v: unknown) =>
  value(v)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
const fmt = (v: unknown) =>
  typeof v === "number" ? Number(v.toFixed(4)) : esc(v);
function table(title: string, rows: Row[], keys: string) {
  const cols = keys.split(" ");
  return (
    "<h2>" +
    esc(title) +
    "</h2>" +
    (rows.length
      ? "<table><thead><tr>" +
        cols.map((k) => "<th>" + esc(k) + "</th>").join("") +
        "</tr></thead><tbody>" +
        rows
          .map(
            (r) =>
              "<tr>" +
              cols.map((k) => "<td>" + fmt(r[k]) + "</td>").join("") +
              "</tr>",
          )
          .join("") +
        "</tbody></table>"
      : "<p>No matching records</p>")
  );
}
function bars(title: string, rows: Row[], keys: string[], maximum?: number) {
  const max =
    maximum ?? keys.reduce((n, k) => Math.max(n, Number(rows[0][k])), 1);
  return (
    "<h2>" +
    esc(title) +
    "</h2>" +
    rows
      .flatMap((row) =>
        keys.map(
          (k) =>
            '<div class="bar">' +
            esc(row.key ?? k) +
            '<span><i style="width:' +
            (100 * Number(row[k])) / max +
            '%"></i></span>' +
            fmt(row[k]) +
            "</div>",
        ),
      )
      .join("")
  );
}
let rendering = false;
export async function pdf(
  f: Filters,
  s: Summary,
  preview: Row[],
  generated: Date,
) {
  if (rendering)
    throw new ApiError(429, "BUSY", "Another PDF is rendering. Please retry.");
  rendering = true;
  try {
    const { chromium } = await import("playwright");
    const browser = await chromium.launch({
      channel: "msedge",
      headless: true,
    });
    try {
      const page = await browser.newPage({ javaScriptEnabled: false });
      const k = s.kpis;
      const content = `<!doctype html><meta charset="UTF-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none';style-src 'unsafe-inline'">
 <style>*{box-sizing:border-box;print-color-adjust:exact}body{color:#152d49;font:11px/1.45 'Segoe UI',sans-serif;overflow-wrap:anywhere}h1{font-size:26px;color:#1459ab;margin:0}h2{font-size:15px;margin:17px 0 6px;break-after:avoid}header{border-left:5px solid #009789;padding:12px;background:#eef6ff}table{border-collapse:collapse;width:100%;table-layout:fixed;font-size:10px}td,th{padding:5px;text-align:left;border-bottom:1px solid #def}th{background:#15375b;color:white}thead{display:table-header-group}tr,.bar,header,article{break-inside:avoid}tr:nth-child(even){background:#f3f8fb}.bar{display:grid;grid-template-columns:25% 60% 15%;align-items:center;padding:3px}.bar span{background:#e5eff8;margin-right:12px}.bar i{display:block;height:9px;background:#008a85}article{padding:7px;border-bottom:1px solid #bcd}article b{color:#13589a}</style>
 <header><b>IoT Nexus / Operations</b><h1>${esc(f.report.toUpperCase())} report</h1>Generated ${esc(generated)} · UTC<br>${context(
   f,
 )
   .map(([key, v]) => key + " = " + esc(v))
   .join(" · ")}</header>
 <h2>Executive summary</h2><p>Matching devices in the current registry = ${k.devices}. Online at period end = ${k.Online}. Observations = ${k.readings}. Active incidents opened in this range = ${k.Active}. Automation success (%) = ${fmt(k.successPct)}.</p>
 <p>UTC range excludes the end instant. Incident status and execution outcomes reflect generation time. Severity applies to incidents only. Unknown and unmonitored intervals are excluded from uptime. Missing historical coverage cannot be reconstructed.</p>
 ${bars("Device status", [k], ["Online", "Offline", "Malfunctioning", "Unconnected", "Unknown", "Paused", "Stopped"])}
 ${bars("Incident severity", [k], ["INFO", "WARNING", "CRITICAL"])}
 ${bars("Automation outcomes", [k], ["success", "failure", "pending", "skipped"])}
 ${table("Incident summary", s.incidents, "severity status count")}
 ${table("Sensor statistics", s.stats, "key type location unit readings latest current minimum maximum average")}
 ${table(
   "Event statistics",
   s.stats.filter((r) => r.distinctTagsOrDetections != null),
   "key type events distinctTagsOrDetections",
 )}
 ${bars("Monitored uptime (%)", s.devices, ["uptimePct"], 100)}
 ${table("Device performance in seconds", s.devices, "key location status onlineSec downSec pausedSec stoppedSec unknownSec uptimePct")}
 ${table("Inventory", s.devices, "id name key type location scenario")}
 ${table("Automation by " + s.bucket + " second interval", s.executions, "at success failure pending skipped")}
 ${
   f.report === "summary"
     ? ""
     : "<h2>Selected details · first 25 rows · full history available in CSV</h2>" +
       (preview.length
         ? preview
             .map(
               (row) =>
                 "<article>" +
                 Object.entries(row)
                   .map(([key, v]) => "<b>" + esc(key) + "</b> " + esc(v))
                   .join(" · ") +
                 "</article>",
             )
             .join("")
         : "No records")
 }`;
      await page.setContent(content);
      return await page.pdf({
        format: "A4",
        printBackground: true,
        displayHeaderFooter: true,
        margin: { top: "19mm", bottom: "19mm", left: "14mm", right: "14mm" },
        headerTemplate:
          '<div style="font:10px Arial;margin-left:14mm;color:#1459ab">IoT Nexus · Analytics</div>',
        footerTemplate:
          '<div style="font:10px Arial;margin-left:14mm;color:#365">IoT Nexus · Page <span class="pageNumber"></span> / <span class="totalPages"></span></div>',
      });
    } finally {
      await browser.close();
    }
  } catch {
    throw new ApiError(
      503,
      "PDF_UNAVAILABLE",
      "PDF rendering failed. Check local Microsoft Edge and Playwright availability.",
    );
  } finally {
    rendering = false;
  }
}
