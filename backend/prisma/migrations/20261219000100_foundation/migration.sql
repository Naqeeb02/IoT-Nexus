BEGIN;
-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "DeviceKind" AS ENUM ('SENSOR', 'ACTUATOR', 'HYBRID');

-- CreateEnum
CREATE TYPE "Connectivity" AS ENUM ('ONLINE', 'OFFLINE', 'UNKNOWN');

-- CreateEnum
CREATE TYPE "Comparison" AS ENUM ('GT', 'GTE', 'LT', 'LTE', 'EQ');

-- CreateEnum
CREATE TYPE "Outcome" AS ENUM ('SUCCESS', 'FAILURE');

-- CreateEnum
CREATE TYPE "Severity" AS ENUM ('INFO', 'WARNING', 'CRITICAL');

-- CreateTable
CREATE TABLE "User" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "email" VARCHAR(254) NOT NULL,
    "displayName" VARCHAR(100) NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Role" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "name" VARCHAR(100) NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Role_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "UserRole" (
    "userId" UUID NOT NULL,
    "roleId" UUID NOT NULL,
    "assignedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "UserRole_pkey" PRIMARY KEY ("userId","roleId")
);

-- CreateTable
CREATE TABLE "Location" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "code" VARCHAR(64) NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Location_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Device" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "key" VARCHAR(64) NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "kind" "DeviceKind" NOT NULL,
    "locationId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Device_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DeviceConfiguration" (
    "deviceId" UUID NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "intervalSeconds" INTEGER NOT NULL DEFAULT 60,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DeviceConfiguration_pkey" PRIMARY KEY ("deviceId")
);

-- CreateTable
CREATE TABLE "DeviceState" (
    "deviceId" UUID NOT NULL,
    "connectivity" "Connectivity" NOT NULL DEFAULT 'UNKNOWN',
    "lastSeenAt" TIMESTAMPTZ(3),
    "attributes" JSONB NOT NULL DEFAULT '{}',
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DeviceState_pkey" PRIMARY KEY ("deviceId")
);

-- CreateTable
CREATE TABLE "Sensor" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "deviceId" UUID NOT NULL,
    "metric" VARCHAR(64) NOT NULL,
    "unit" VARCHAR(24) NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Sensor_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SensorReading" (
    "id" BIGSERIAL NOT NULL,
    "sensorId" UUID NOT NULL,
    "value" DECIMAL(20,6) NOT NULL,
    "observedAt" TIMESTAMPTZ(3) NOT NULL,
    "receivedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SensorReading_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Command" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "deviceId" UUID NOT NULL,
    "issuedById" UUID,
    "executionId" UUID,
    "action" VARCHAR(80) NOT NULL,
    "parameters" JSONB NOT NULL DEFAULT '{}',
    "sentAt" TIMESTAMPTZ(3),
    "expiresAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Command_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Acknowledgement" (
    "commandId" UUID NOT NULL,
    "outcome" "Outcome" NOT NULL,
    "detail" VARCHAR(500),
    "receivedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Acknowledgement_pkey" PRIMARY KEY ("commandId")
);

-- CreateTable
CREATE TABLE "AutomationRule" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "name" VARCHAR(100) NOT NULL,
    "sensorId" UUID NOT NULL,
    "authorId" UUID NOT NULL,
    "comparison" "Comparison" NOT NULL,
    "threshold" DECIMAL(20,6) NOT NULL,
    "action" VARCHAR(80) NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AutomationRule_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RuleExecution" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "ruleId" UUID NOT NULL,
    "observedValue" DECIMAL(20,6) NOT NULL,
    "outcome" "Outcome" NOT NULL,
    "detail" VARCHAR(500),
    "executedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RuleExecution_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Alert" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "deviceId" UUID NOT NULL,
    "executionId" UUID,
    "severity" "Severity" NOT NULL,
    "message" VARCHAR(500) NOT NULL,
    "resolvedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Alert_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ActivityLog" (
    "id" BIGSERIAL NOT NULL,
    "actorId" UUID,
    "deviceId" UUID,
    "action" VARCHAR(100) NOT NULL,
    "metadata" JSONB NOT NULL DEFAULT '{}',
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ActivityLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SimulationScenario" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "name" VARCHAR(100) NOT NULL,
    "durationSeconds" INTEGER NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SimulationScenario_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ScenarioDevice" (
    "scenarioId" UUID NOT NULL,
    "deviceId" UUID NOT NULL,
    "parameters" JSONB NOT NULL DEFAULT '{}',
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ScenarioDevice_pkey" PRIMARY KEY ("scenarioId","deviceId")
);

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- CreateIndex
CREATE UNIQUE INDEX "Role_name_key" ON "Role"("name");

-- CreateIndex
CREATE INDEX "UserRole_roleId_idx" ON "UserRole"("roleId");

-- CreateIndex
CREATE UNIQUE INDEX "Location_code_key" ON "Location"("code");

-- CreateIndex
CREATE UNIQUE INDEX "Device_key_key" ON "Device"("key");

-- CreateIndex
CREATE INDEX "Device_locationId_kind_idx" ON "Device"("locationId", "kind");

-- CreateIndex
CREATE INDEX "Device_kind_id_idx" ON "Device"("kind", "id");

-- CreateIndex
CREATE INDEX "DeviceState_connectivity_lastSeenAt_idx" ON "DeviceState"("connectivity", "lastSeenAt");

-- CreateIndex
CREATE UNIQUE INDEX "Sensor_deviceId_metric_key" ON "Sensor"("deviceId", "metric");

-- CreateIndex
CREATE INDEX "SensorReading_receivedAt_idx" ON "SensorReading"("receivedAt");

-- CreateIndex
CREATE UNIQUE INDEX "SensorReading_sensorId_observedAt_key" ON "SensorReading"("sensorId", "observedAt");

-- CreateIndex
CREATE INDEX "Command_deviceId_createdAt_idx" ON "Command"("deviceId", "createdAt");

-- CreateIndex
CREATE INDEX "Command_issuedById_idx" ON "Command"("issuedById");

-- CreateIndex
CREATE INDEX "Command_executionId_idx" ON "Command"("executionId");

-- CreateIndex
CREATE INDEX "AutomationRule_sensorId_enabled_idx" ON "AutomationRule"("sensorId", "enabled");

-- CreateIndex
CREATE INDEX "AutomationRule_authorId_idx" ON "AutomationRule"("authorId");

-- CreateIndex
CREATE INDEX "RuleExecution_ruleId_executedAt_idx" ON "RuleExecution"("ruleId", "executedAt");

-- CreateIndex
CREATE INDEX "Alert_deviceId_createdAt_idx" ON "Alert"("deviceId", "createdAt");

-- CreateIndex
CREATE INDEX "Alert_executionId_idx" ON "Alert"("executionId");

-- CreateIndex
CREATE INDEX "Alert_resolvedAt_severity_idx" ON "Alert"("resolvedAt", "severity");

-- CreateIndex
CREATE INDEX "ActivityLog_actorId_createdAt_idx" ON "ActivityLog"("actorId", "createdAt");

-- CreateIndex
CREATE INDEX "ActivityLog_deviceId_createdAt_idx" ON "ActivityLog"("deviceId", "createdAt");

-- CreateIndex
CREATE INDEX "ActivityLog_createdAt_idx" ON "ActivityLog"("createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "SimulationScenario_name_key" ON "SimulationScenario"("name");

-- CreateIndex
CREATE INDEX "ScenarioDevice_deviceId_idx" ON "ScenarioDevice"("deviceId");

-- AddForeignKey
ALTER TABLE "UserRole" ADD CONSTRAINT "UserRole_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UserRole" ADD CONSTRAINT "UserRole_roleId_fkey" FOREIGN KEY ("roleId") REFERENCES "Role"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Device" ADD CONSTRAINT "Device_locationId_fkey" FOREIGN KEY ("locationId") REFERENCES "Location"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DeviceConfiguration" ADD CONSTRAINT "DeviceConfiguration_deviceId_fkey" FOREIGN KEY ("deviceId") REFERENCES "Device"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DeviceState" ADD CONSTRAINT "DeviceState_deviceId_fkey" FOREIGN KEY ("deviceId") REFERENCES "Device"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Sensor" ADD CONSTRAINT "Sensor_deviceId_fkey" FOREIGN KEY ("deviceId") REFERENCES "Device"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SensorReading" ADD CONSTRAINT "SensorReading_sensorId_fkey" FOREIGN KEY ("sensorId") REFERENCES "Sensor"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Command" ADD CONSTRAINT "Command_deviceId_fkey" FOREIGN KEY ("deviceId") REFERENCES "Device"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Command" ADD CONSTRAINT "Command_issuedById_fkey" FOREIGN KEY ("issuedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Command" ADD CONSTRAINT "Command_executionId_fkey" FOREIGN KEY ("executionId") REFERENCES "RuleExecution"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Acknowledgement" ADD CONSTRAINT "Acknowledgement_commandId_fkey" FOREIGN KEY ("commandId") REFERENCES "Command"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AutomationRule" ADD CONSTRAINT "AutomationRule_sensorId_fkey" FOREIGN KEY ("sensorId") REFERENCES "Sensor"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AutomationRule" ADD CONSTRAINT "AutomationRule_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RuleExecution" ADD CONSTRAINT "RuleExecution_ruleId_fkey" FOREIGN KEY ("ruleId") REFERENCES "AutomationRule"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Alert" ADD CONSTRAINT "Alert_deviceId_fkey" FOREIGN KEY ("deviceId") REFERENCES "Device"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Alert" ADD CONSTRAINT "Alert_executionId_fkey" FOREIGN KEY ("executionId") REFERENCES "RuleExecution"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ActivityLog" ADD CONSTRAINT "ActivityLog_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ActivityLog" ADD CONSTRAINT "ActivityLog_deviceId_fkey" FOREIGN KEY ("deviceId") REFERENCES "Device"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ScenarioDevice" ADD CONSTRAINT "ScenarioDevice_scenarioId_fkey" FOREIGN KEY ("scenarioId") REFERENCES "SimulationScenario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ScenarioDevice" ADD CONSTRAINT "ScenarioDevice_deviceId_fkey" FOREIGN KEY ("deviceId") REFERENCES "Device"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Checks maintained in SQL because Prisma does not represent CHECK clauses.
ALTER TABLE "User" ADD CONSTRAINT canonical_email CHECK (email = lower(email) AND email ~ '^[^@[:space:]]+@[^@[:space:]]+$');
ALTER TABLE "Device" ADD CONSTRAINT device_key_format CHECK (key ~ '^[a-z0-9][a-z0-9_-]{0,63}$');
ALTER TABLE "DeviceConfiguration" ADD CONSTRAINT valid_interval CHECK ("intervalSeconds" BETWEEN 1 AND 86400);
ALTER TABLE "SimulationScenario" ADD CONSTRAINT positive_duration CHECK ("durationSeconds" > 0);
ALTER TABLE "Command" ADD CONSTRAINT one_origin CHECK (num_nonnulls("issuedById","executionId") = 1),
 ADD CONSTRAINT valid_expiry CHECK ("expiresAt" > "createdAt"),
 ADD CONSTRAINT valid_dispatch CHECK ("sentAt" >= "createdAt" AND ("expiresAt" IS NULL OR "sentAt" < "expiresAt"));
ALTER TABLE "Alert" ADD CONSTRAINT valid_resolution CHECK ("resolvedAt" >= "createdAt");
ALTER TABLE "User" ADD CONSTRAINT required_text CHECK ("displayName" ~ '[^[:space:]]');
ALTER TABLE "Role" ADD CONSTRAINT required_text CHECK ("name" ~ '[^[:space:]]');
ALTER TABLE "Location" ADD CONSTRAINT required_text CHECK ("name" ~ '[^[:space:]]' AND "code" ~ '[^[:space:]]');
ALTER TABLE "Device" ADD CONSTRAINT required_text CHECK ("name" ~ '[^[:space:]]');
ALTER TABLE "Sensor" ADD CONSTRAINT required_text CHECK ("metric" ~ '[^[:space:]]' AND "unit" ~ '[^[:space:]]');
ALTER TABLE "Command" ADD CONSTRAINT required_text CHECK ("action" ~ '[^[:space:]]');
ALTER TABLE "AutomationRule" ADD CONSTRAINT required_text CHECK ("name" ~ '[^[:space:]]' AND "action" ~ '[^[:space:]]');
ALTER TABLE "Alert" ADD CONSTRAINT required_text CHECK ("message" ~ '[^[:space:]]');
ALTER TABLE "ActivityLog" ADD CONSTRAINT required_text CHECK ("action" ~ '[^[:space:]]');
ALTER TABLE "SimulationScenario" ADD CONSTRAINT required_text CHECK ("name" ~ '[^[:space:]]');
ALTER TABLE "DeviceState" ADD CONSTRAINT object_payload CHECK (jsonb_typeof("attributes") = 'object');
ALTER TABLE "Command" ADD CONSTRAINT object_payload CHECK (jsonb_typeof("parameters") = 'object');
ALTER TABLE "ScenarioDevice" ADD CONSTRAINT object_payload CHECK (jsonb_typeof("parameters") = 'object');
ALTER TABLE "ActivityLog" ADD CONSTRAINT object_payload CHECK (jsonb_typeof("metadata") = 'object');
ALTER TABLE "SensorReading" ADD CONSTRAINT finite_value CHECK ("value" <> 'NaN'::numeric);
ALTER TABLE "AutomationRule" ADD CONSTRAINT finite_value CHECK ("threshold" <> 'NaN'::numeric);
ALTER TABLE "RuleExecution" ADD CONSTRAINT finite_value CHECK ("observedValue" <> 'NaN'::numeric);
COMMIT;
