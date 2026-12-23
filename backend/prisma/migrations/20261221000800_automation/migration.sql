BEGIN;
ALTER TYPE "Comparison" ADD VALUE 'NE';
ALTER TABLE "AutomationRule"
 ADD COLUMN definition JSONB,
 ADD COLUMN memory JSONB NOT NULL DEFAULT '{}',
 ADD COLUMN "lastRunAt" TIMESTAMPTZ(3),
 ADD COLUMN "archivedAt" TIMESTAMPTZ(3),
 ALTER COLUMN threshold DROP NOT NULL,
 ADD CONSTRAINT definition_shape CHECK (jsonb_typeof(definition)='object' AND jsonb_typeof(memory)='object');
ALTER TABLE "RuleExecution"
 ALTER COLUMN outcome DROP NOT NULL,
 ALTER COLUMN "observedValue" DROP NOT NULL,
 ADD COLUMN evidence JSONB;
CREATE INDEX "RuleExecution_outcome_executedAt_idx" ON "RuleExecution"(outcome,"executedAt");
COMMIT;
