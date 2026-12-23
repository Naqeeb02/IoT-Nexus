BEGIN;
ALTER TABLE "Device" ADD COLUMN "type" VARCHAR(32), ADD COLUMN "groupName" VARCHAR(80), ADD COLUMN "deletedAt" TIMESTAMPTZ(3),
 ADD CONSTRAINT type_category CHECK ("type" IS NULL OR
 (kind='SENSOR' AND "type" IN ('temperature','humidity','motion','light','distance','water','rfid')) OR
 (kind='ACTUATOR' AND "type" IN ('fan','lamp','lock','pump','buzzer')));
CREATE INDEX "Device_ownerId_deletedAt_type_idx" ON "Device"("ownerId","deletedAt","type");
ALTER TABLE "DeviceConfiguration" ADD COLUMN desired VARCHAR(16),
 ADD CONSTRAINT desired_choice CHECK (desired IN ('ON','OFF','LOCKED','UNLOCKED'));
ALTER TABLE "Sensor" ADD COLUMN minimum DECIMAL(20,6), ADD COLUMN maximum DECIMAL(20,6),
 ADD CONSTRAINT valid_range CHECK ((minimum IS NULL AND maximum IS NULL) OR
 (minimum IS NOT NULL AND maximum IS NOT NULL AND minimum < maximum AND maximum <> 'NaN'::numeric));
UPDATE "Device" SET type='temperature' WHERE key='dev-probe' AND kind='SENSOR'
 AND EXISTS(SELECT 1 FROM "Sensor" WHERE "deviceId"="Device".id AND metric='temperature');
COMMIT;
