BEGIN;
ALTER TABLE "SensorReading" ADD COLUMN "messageId" UUID;
CREATE UNIQUE INDEX "SensorReading_messageId_key" ON "SensorReading"("messageId");
ALTER TABLE "Acknowledgement" ADD COLUMN "messageId" UUID;
CREATE UNIQUE INDEX "Acknowledgement_messageId_key" ON "Acknowledgement"("messageId");
COMMIT;
