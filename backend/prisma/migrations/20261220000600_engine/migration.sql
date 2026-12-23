BEGIN;
ALTER TABLE "DeviceConfiguration" ADD COLUMN simulation JSONB NOT NULL DEFAULT '{}', ADD COLUMN generation INTEGER NOT NULL DEFAULT 0,
 ADD CONSTRAINT simulation_object CHECK(jsonb_typeof(simulation)='object' AND generation>=0);
CREATE TABLE "DeviceEvent" (
 "messageId" UUID PRIMARY KEY,
 "deviceId" UUID NOT NULL REFERENCES "Device"(id) ON DELETE RESTRICT ON UPDATE CASCADE,
 kind VARCHAR(16) NOT NULL CHECK(kind IN ('motion','rfid')),
 value VARCHAR(64) NOT NULL,
 "observedAt" TIMESTAMPTZ(3) NOT NULL
);
CREATE INDEX "DeviceEvent_deviceId_observedAt_idx" ON "DeviceEvent"("deviceId","observedAt");
COMMIT;
