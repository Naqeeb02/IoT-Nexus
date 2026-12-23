ALTER TABLE "SensorReading" ADD COLUMN "source" VARCHAR(16) NOT NULL DEFAULT 'Internal',
 ADD COLUMN "distanceCm" DECIMAL(5,1),
 ADD COLUMN "pumpOn" BOOLEAN,
 ADD CONSTRAINT "tank_sample" CHECK (
 ("source"='Internal' AND "distanceCm" IS NULL AND "pumpOn" IS NULL)
 OR ("source"='Tinkercad' AND "distanceCm" IS NOT NULL AND "distanceCm" BETWEEN 2 AND 400 AND "pumpOn" IS NOT NULL));
