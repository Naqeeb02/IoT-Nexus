BEGIN;
-- Existing outcomes are historical. Only new work enters incident processing.
ALTER TABLE "Command" ADD COLUMN "alertChecked" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "Command" ALTER COLUMN "alertChecked" SET DEFAULT false;
ALTER TABLE "RuleExecution" ADD COLUMN "alertChecked" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "RuleExecution" ALTER COLUMN "alertChecked" SET DEFAULT false;
CREATE INDEX "Command_alertChecked_action_expiresAt_idx" ON "Command"("alertChecked","action","expiresAt");
CREATE INDEX "RuleExecution_alertChecked_outcome_executedAt_idx" ON "RuleExecution"("alertChecked","outcome","executedAt");

ALTER TABLE "Alert"
  ADD COLUMN "type" VARCHAR(40) NOT NULL DEFAULT 'LEGACY',
  ADD COLUMN "trackingKey" VARCHAR(128),
  ADD COLUMN "deviceName" VARCHAR(100),
  ADD COLUMN "locationName" VARCHAR(100),
  ADD COLUMN "actual" VARCHAR(128),
  ADD COLUMN "threshold" VARCHAR(128),
  ADD COLUMN "observedAt" TIMESTAMPTZ(3),
  ADD COLUMN "readAt" TIMESTAMPTZ(3),
  ADD COLUMN "acknowledgedAt" TIMESTAMPTZ(3),
  ADD COLUMN "resolutionReason" VARCHAR(500),
  ADD CONSTRAINT "alert_ack_time" CHECK ("acknowledgedAt" >= "createdAt"),
  ADD CONSTRAINT "alert_resolution_time" CHECK ("resolvedAt" >= "acknowledgedAt");

UPDATE "Alert" a SET "deviceName"=d.name, "locationName"=l.name,
  "type"=CASE a.message WHEN 'Lab · Low water level (<20%)' THEN 'WATER_LOW'
    WHEN 'Lab · Overflow risk (≥95%)' THEN 'WATER_OVERFLOW' ELSE 'LEGACY' END
FROM "Device" d JOIN "Location" l ON l.id=d."locationId" WHERE a."deviceId"=d.id;
-- Retain all legacy records even if there were multiple warnings for a tank.
UPDATE "Alert" SET "trackingKey"="deviceId"::text || ':' || "type"
WHERE id IN (SELECT DISTINCT ON ("deviceId","type") id FROM "Alert"
 WHERE "resolvedAt" IS NULL AND "type" IN ('WATER_LOW','WATER_OVERFLOW')
 ORDER BY "deviceId","type","createdAt" DESC,id DESC);
CREATE UNIQUE INDEX "Alert_trackingKey_key" ON "Alert"("trackingKey");
CREATE INDEX "Alert_deviceId_readAt_idx" ON "Alert"("deviceId","readAt");
COMMIT;
