import { Prisma } from "../generated/prisma/client.js";
import { catalog } from "@nexus/shared";
import { z } from "zod";
const { sql, empty } = Prisma;
export const query = z
  .strictObject({
    start: z.iso.datetime(),
    end: z.iso.datetime(),
    device: z.uuid().optional(),
    location: z.uuid().optional(),
    type: z.enum(Object.keys(catalog)).optional(),
    sensor: z
      .enum(Object.keys(catalog).filter((k) => !catalog[k].states))
      .optional(),
    scenario: z.string().trim().min(1).max(128).optional(),
    severity: z.enum(["INFO", "WARNING", "CRITICAL"]).optional(),
    report: z
      .enum([
        "summary",
        "inventory",
        "uptime",
        "readings",
        "alerts",
        "automation",
      ])
      .default("summary"),
    page: z.coerce.number().int().min(1).max(10000000).default(1),
  })
  .refine(
    (q) =>
      Date.parse(q.start) < Date.parse(q.end) &&
      Date.parse(q.end) <= Date.now(),
    { message: "Choose an increasing range ending no later than now." },
  );
export type Filters = z.infer<typeof query>;
export type Row = Record<string, string | number | Date | null>;
type Tx = Prisma.TransactionClient;
const registry = sql`SELECT d.id,d.name,d.key,d.type,d.kind::text AS kind,l.name AS location,l.id AS "locationId",d."createdAt",
 coalesce(c.simulation#>>'{lab,key}',c.simulation->>'scenario','Default') AS scenario
 FROM "Device" d JOIN "Location" l ON l.id=d."locationId"
 LEFT JOIN "DeviceConfiguration" c ON c."deviceId"=d.id WHERE d."deletedAt" IS NULL`;
export function options(tx: Tx, owner: string) {
  return tx.$queryRaw<Row[]>(
    sql`${registry} AND d."ownerId"=${owner}::uuid ORDER BY d.name,d.key`,
  );
}
export function analysis(tx: Tx, owner: string, f: Filters) {
  const start = new Date(f.start),
    end = new Date(f.end);
  const bucket = Math.max(1, Math.ceil((+end - +start) / 96000));
  const fleet = sql`WITH fleet AS (SELECT * FROM (${registry} AND d."ownerId"=${owner}::uuid AND d."createdAt"<${end}) registry WHERE true
 ${f.device ? sql`AND id=${f.device}::uuid` : empty}
 ${f.location ? sql`AND "locationId"=${f.location}::uuid` : empty}
 ${f.type ? sql`AND type=${f.type}` : empty}
 ${f.sensor ? sql`AND type=${f.sensor} AND kind='SENSOR'` : empty}
 ${f.scenario ? sql`AND scenario=${f.scenario}` : empty})`;
  // MQTT ingestion enforces configured limits. Historical values must survive subsequent range edits.
  const valid = Prisma.join(
    Object.entries(catalog)
      .filter(([, s]) => s.limits || s.unit === "boolean")
      .map(
        ([metric, s]) =>
          sql`(s.metric=${metric} AND s.unit=${s.unit} AND ${s.limits ? sql`r.value BETWEEN ${s.limits[0]} AND ${s.limits[1]}` : sql`r.value IN (0,1)`})`,
      ),
    " OR ",
  );
  const readings = sql`${fleet}, samples AS (
 SELECT d.id,r."messageId",r."observedAt" AS at,s.unit,r.value AS n,NULL::text AS event,r.source,r."distanceCm",r."pumpOn"
 FROM fleet d JOIN "Sensor" s ON s."deviceId"=d.id AND s.metric=d.type JOIN "SensorReading" r ON r."sensorId"=s.id
 WHERE r."observedAt">=${start} AND r."observedAt"<${end} AND r."messageId" IS NOT NULL AND (${valid})
 UNION ALL
 SELECT d.id,e."messageId",e."observedAt",CASE WHEN d.type='motion' THEN 'boolean' ELSE 'UID' END,NULL::numeric,e.value,'Internal',NULL,NULL
 FROM fleet d JOIN "DeviceEvent" e ON e."deviceId"=d.id AND e.kind=d.type
 WHERE e."observedAt">=${start} AND e."observedAt"<${end}
 AND ((e.kind='motion' AND e.value IN ('1','0')) OR (e.kind='rfid' AND e.value ~ '^[A-Za-z0-9_-]{1,64}$'))
 AND NOT EXISTS (SELECT 1 FROM "SensorReading" r JOIN "Sensor" se ON se.id=r."sensorId" WHERE se."deviceId"=d.id AND r."messageId"=e."messageId")
 )`;
  const alerts = sql`${fleet}, incidents AS (SELECT a.id,d.id AS "deviceId",d.key,coalesce(a."deviceName",d.name) AS device,coalesce(a."locationName",d.location) AS location,d.scenario,a.type,a.severity::text AS severity,a.message,a.actual,a.threshold,a."createdAt",a."acknowledgedAt",a."resolvedAt",a."resolutionReason",
 CASE WHEN a."resolvedAt" IS NOT NULL THEN 'Resolved' WHEN a."acknowledgedAt" IS NOT NULL THEN 'Acknowledged' ELSE 'Active' END AS status
 FROM "Alert" a JOIN fleet d ON d.id=a."deviceId" WHERE a."createdAt">=${start} AND a."createdAt"<${end}
 ${f.severity ? sql`AND a.severity::text=${f.severity}` : empty})`;
  const runs = sql`${fleet}, runs AS (SELECT e.id,e."ruleId",coalesce(e.evidence#>>'{definition,name}',r.name) AS rule,e."executedAt",coalesce(e.outcome::text,CASE WHEN e.detail='Awaiting MQTT acknowledgements' THEN 'PENDING' WHEN e.detail LIKE 'Skipped%' THEN 'SKIPPED' ELSE 'UNKNOWN' END) AS outcome,e.detail,e."observedValue"::text AS observed,
 matches.devices,matches.locations
 FROM "RuleExecution" e JOIN "AutomationRule" r ON r.id=e."ruleId" JOIN "Sensor" s ON s.id=r."sensorId"
 CROSS JOIN LATERAL (SELECT string_agg(d.key||' ('||d.id::text||')',', ' ORDER BY d.key) AS devices,string_agg(DISTINCT d.location,', ') AS locations FROM fleet d
 WHERE s."deviceId"=d.id OR EXISTS (SELECT FROM jsonb_array_elements(coalesce(e.evidence#>'{definition,conditions}','[]') || coalesce(e.evidence#>'{definition,actions}','[]')) item WHERE item->>'deviceId'=d.id::text)
 OR EXISTS (SELECT FROM "Command" c WHERE c."executionId"=e.id AND c."deviceId"=d.id)) matches
 WHERE matches.devices IS NOT NULL AND r."authorId"=${owner}::uuid AND e."executedAt">=${start} AND e."executedAt"<${end})`;
  const performance = sql`${fleet}, spans AS (
 SELECT p."deviceId",p.status,p."startedAt",p."endedAt",p."evidenceAt",
 greatest(0,extract(epoch FROM least(${end},p."endedAt",CASE WHEN p.status IN ('Online','Offline','Malfunctioning') THEN p."evidenceAt"+interval '10 seconds' ELSE ${end} END)-greatest(${start},p."startedAt"))) AS seconds
 FROM "DevicePeriod" p JOIN fleet d ON p."deviceId"=d.id WHERE p."startedAt"<${end} AND (p."endedAt" IS NULL OR p."endedAt">=${start})
 ), totals AS (
 SELECT d.*,coalesce(max(CASE WHEN (s."endedAt" IS NULL OR s."endedAt">=${end}) AND (s.status IN ('Paused','Stopped','Unconnected') OR s."evidenceAt"+interval '10 seconds'>=${end}) THEN s.status END),'Unknown') AS status,
 extract(epoch FROM ${end}::timestamptz-greatest(${start},d."createdAt")) AS lifetime,
 coalesce(sum(seconds) FILTER(WHERE s.status='Online'),0) AS "onlineSec",
 coalesce(sum(seconds) FILTER(WHERE s.status IN ('Offline','Malfunctioning')),0) AS "downSec",
 coalesce(sum(seconds) FILTER(WHERE s.status='Paused'),0) AS "pausedSec",
 coalesce(sum(seconds) FILTER(WHERE s.status='Stopped'),0) AS "stoppedSec"
 FROM fleet d LEFT JOIN spans s ON s."deviceId"=d.id GROUP BY d.id,d.name,d.key,d.type,d.kind,d.location,d."locationId",d."createdAt",d.scenario)
 SELECT id,name,key,type,location,scenario,status,"onlineSec"::float8,"downSec"::float8,"pausedSec"::float8,"stoppedSec"::float8,
 greatest(0,lifetime-"onlineSec"-"downSec"-"pausedSec"-"stoppedSec")::float8 AS "unknownSec",
 (100*"onlineSec"/nullif("onlineSec"+"downSec",0))::float8 AS "uptimePct" FROM totals ORDER BY name,key`;
  const raw = {
    readings: sql`${readings} SELECT s."messageId",d.id,d.name,d.key,d.type,d.location,d.scenario,s.at,s.unit,s.n::float8 AS value,s.event,s.source,s."distanceCm"::float8 AS "distanceCm",s."pumpOn"::text AS "pumpOn" FROM samples s JOIN fleet d ON d.id=s.id ORDER BY s.at DESC,s."messageId"`,
    alerts: sql`${alerts} SELECT * FROM incidents ORDER BY "createdAt" DESC,id`,
    automation: sql`${runs} SELECT * FROM runs ORDER BY "executedAt" DESC,id`,
    inventory: sql`SELECT id,name,key,type,location,scenario,status FROM (${performance}) p ORDER BY name,key`,
    uptime: performance,
  };
  const read = (q: Prisma.Sql) => tx.$queryRaw<Row[]>(q);
  const bin = (column: Prisma.Sql) =>
    sql`date_bin(make_interval(secs=>${bucket}::float8),${column},${start}::timestamptz)`;
  async function summary() {
    const devices = await read(performance);
    const stats =
      await read(sql`${readings}, ranked AS (SELECT *,row_number() OVER (PARTITION BY id,unit ORDER BY at DESC,"messageId") AS seq FROM samples)
 SELECT d.id,d.name,d.key,d.location,d.type,d.scenario,r.unit,count(*)::int AS readings,count(n)::int AS samples,count(event)::int AS events,max(at) AS latest,
 max(coalesce(event,n::text)) FILTER (WHERE seq=1) AS "current",
 CASE WHEN d.type<>'motion' THEN min(n)::float8 END AS minimum,
 CASE WHEN d.type<>'motion' THEN max(n)::float8 END AS maximum,
 CASE WHEN d.type<>'motion' THEN avg(n)::float8 END AS average,
 CASE WHEN d.type='rfid' THEN count(DISTINCT event)::int WHEN d.type='motion' THEN count(*) FILTER(WHERE event='1')::int END AS "distinctTagsOrDetections"
 FROM ranked r JOIN fleet d ON d.id=r.id GROUP BY d.id,d.name,d.key,d.location,d.type,d.scenario,r.unit ORDER BY d.key`);
    const incidents = await read(
      sql`${alerts} SELECT severity,status,count(*)::int AS count FROM incidents GROUP BY severity,status ORDER BY severity,status`,
    );
    const executions = await read(
      sql`${runs} SELECT ${bin(sql`"executedAt"`)} AS at,count(*) FILTER(WHERE outcome='SUCCESS')::int AS success,count(*) FILTER(WHERE outcome='FAILURE')::int AS failure,count(*) FILTER(WHERE outcome='PENDING')::int AS pending,count(*) FILTER(WHERE outcome='SKIPPED')::int AS skipped FROM runs GROUP BY 1 ORDER BY 1`,
    );
    const trend =
      await read(sql`${readings}, activity AS (SELECT id,at,n,unit FROM samples UNION ALL SELECT d.id,a."receivedAt",NULL,NULL FROM fleet d JOIN "Command" c ON c."deviceId"=d.id JOIN "Acknowledgement" a ON a."commandId"=c.id WHERE a."messageId" IS NOT NULL AND a."receivedAt">=${start} AND a."receivedAt"<${end})
 SELECT ${bin(sql`at`)} AS at,a.id,unit,count(*)::int AS count,CASE WHEN d.type<>'motion' THEN avg(n)::float8 END AS average FROM activity a JOIN fleet d ON a.id=d.id GROUP BY 1,a.id,unit,d.type ORDER BY 1`);
    const sum = (rows: Row[], key: string) =>
      rows.reduce((v, r) => v + Number(r[key]), 0);
    const success = sum(executions, "success"),
      failure = sum(executions, "failure");
    const kpis: Row = {
      devices: devices.length,
      numericAndBooleanReadings: sum(stats, "samples"),
      events: sum(stats, "events"),
      ...Object.fromEntries(
        [
          "Online",
          "Offline",
          "Malfunctioning",
          "Paused",
          "Stopped",
          "Unconnected",
          "Unknown",
        ].map((k) => [k, devices.filter((d) => d.status === k).length]),
      ),
      readings: sum(stats, "readings"),
      success,
      failure,
      pending: sum(executions, "pending"),
      skipped: sum(executions, "skipped"),
      successPct:
        success + failure ? (100 * success) / (success + failure) : null,
    };
    for (const k of [
      "INFO",
      "WARNING",
      "CRITICAL",
      "Active",
      "Acknowledged",
      "Resolved",
    ])
      kpis[k] = sum(
        incidents.filter((i) => i.status === k || i.severity === k),
        "count",
      );
    return { devices, stats, incidents, executions, trend, kpis, bucket };
  }
  return {
    summary,
    detail: f.report === "summary" ? null : raw[f.report],
    read,
  };
}
export type Summary = Awaited<
  ReturnType<ReturnType<typeof analysis>["summary"]>
>;
