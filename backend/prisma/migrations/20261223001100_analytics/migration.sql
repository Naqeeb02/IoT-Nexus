BEGIN;
ALTER TABLE "User" ADD COLUMN active boolean NOT NULL DEFAULT true,
 ADD COLUMN preferences jsonb NOT NULL DEFAULT '{}';
CREATE TABLE "DevicePeriod" (
 id bigserial PRIMARY KEY,
 "deviceId" uuid NOT NULL REFERENCES "Device"(id) ON DELETE RESTRICT ON UPDATE CASCADE,
 status varchar(24) NOT NULL CHECK(status IN ('Online','Offline','Paused','Stopped','Malfunctioning','Unconnected')),
 "startedAt" timestamptz(3) NOT NULL, "evidenceAt" timestamptz(3) NOT NULL, "endedAt" timestamptz(3),
 CHECK ("startedAt"<="evidenceAt" AND ("endedAt" IS NULL OR "endedAt">="startedAt"))
);
CREATE UNIQUE INDEX one_open_period ON "DevicePeriod" ("deviceId") WHERE "endedAt" IS NULL;
CREATE INDEX "DevicePeriod_deviceId_startedAt_idx" ON "DevicePeriod" ("deviceId","startedAt");
CREATE INDEX activity_latest ON "ActivityLog" ("createdAt" DESC,id DESC);

-- Only explicit fields enter the activity stream. Never copy payloads or credentials.
CREATE FUNCTION nexus_log(who uuid, target uuid, verb text, resource uuid, result text DEFAULT 'SUCCESS')
RETURNS void LANGUAGE sql AS $$
 INSERT INTO "ActivityLog" ("actorId","deviceId",action,metadata)
 VALUES (who,target,verb,jsonb_build_object('resource',resource,'outcome',result))
$$;

CREATE FUNCTION nexus_observe(k uuid) RETURNS boolean LANGUAGE plpgsql AS $$
DECLARE
 prev "DevicePeriod"%ROWTYPE;
 c "DeviceConfiguration"%ROWTYPE;
 s "DeviceState"%ROWTYPE;
 stamp timestamptz(3);
 state_name text;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended(k::text,103));
 IF NOT EXISTS (SELECT FROM "Device" WHERE id=k AND "deletedAt" IS NULL) THEN RETURN false; END IF;
 SELECT * INTO c FROM "DeviceConfiguration" WHERE "deviceId"=k;
 SELECT * INTO s FROM "DeviceState" WHERE "deviceId"=k;
 SELECT * INTO prev FROM "DevicePeriod" WHERE "deviceId"=k AND "endedAt" IS NULL FOR UPDATE;
 stamp:=clock_timestamp();
 state_name:=CASE
 WHEN c.simulation#>>'{lab,paused}'='true' THEN 'Paused'
 WHEN NOT c.enabled THEN 'Stopped'
 WHEN s."lastSeenAt" IS NULL THEN 'Unconnected'
 WHEN (s.attributes->>'generation') IS DISTINCT FROM c.generation::text OR
 (s.attributes->>'room') IS DISTINCT FROM (SELECT "locationId"::text FROM "Device" WHERE id=k) THEN 'Unconnected'
 WHEN stamp>=s."lastSeenAt"+interval '10 seconds' THEN 'Offline'
 WHEN s.attributes->>'mode'='Device Failure' THEN 'Malfunctioning'
 WHEN s.connectivity='ONLINE' THEN 'Online' ELSE 'Offline' END;
 IF prev.status IN ('Online','Malfunctioning') AND state_name='Offline' AND stamp-s."lastSeenAt" BETWEEN interval '10 seconds' AND interval '12 seconds' THEN
   stamp:=greatest(prev."evidenceAt",s."lastSeenAt"+interval '10 seconds');
 END IF;
 IF prev.status=state_name AND (state_name IN ('Paused','Stopped','Unconnected') OR stamp-prev."evidenceAt"<=interval '10 seconds') THEN
   UPDATE "DevicePeriod" SET "evidenceAt"=stamp WHERE id=prev.id;
   RETURN false;
 END IF;
 UPDATE "DevicePeriod" SET "endedAt"=stamp WHERE id=prev.id;
 INSERT INTO "DevicePeriod" ("deviceId",status,"startedAt","evidenceAt") VALUES(k,state_name,stamp,stamp);
 IF state_name IS DISTINCT FROM prev.status THEN
   PERFORM nexus_log(NULL,k,'Device '||lower(state_name),k,'OBSERVED');
 END IF;
 RETURN true;
END $$;
CREATE FUNCTION nexus_period() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 PERFORM nexus_observe(NEW."deviceId");
 RETURN NEW;
END $$;
-- Capture only explicit administrative states at migration time. There is no pre-migration uptime estimate.
INSERT INTO "DevicePeriod" ("deviceId",status,"startedAt","evidenceAt")
 SELECT c."deviceId", CASE WHEN c.simulation#>>'{lab,paused}'='true' THEN 'Paused' ELSE 'Stopped' END,now(),now()
 FROM "DeviceConfiguration" c JOIN "Device" d ON d.id=c."deviceId"
 WHERE d."deletedAt" IS NULL AND (NOT c.enabled OR c.simulation#>>'{lab,paused}'='true');
CREATE TRIGGER state_history AFTER INSERT OR UPDATE ON "DeviceState" FOR EACH ROW EXECUTE FUNCTION nexus_period();
CREATE TRIGGER config_history AFTER INSERT OR UPDATE ON "DeviceConfiguration" FOR EACH ROW EXECUTE FUNCTION nexus_period();

CREATE FUNCTION nexus_activity() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
 actor uuid:=nullif(current_setting('nexus.actor',true),'')::uuid;
 target uuid;
 verb text;
BEGIN
 CASE TG_TABLE_NAME
 WHEN 'Session' THEN
   IF TG_OP='INSERT' THEN PERFORM nexus_log(NEW."userId",NULL,'Signed in',NEW."userId");
   ELSIF NEW."revokedAt" IS NOT NULL AND OLD."revokedAt" IS NULL THEN
     PERFORM nexus_log(NEW."userId",NULL,'Signed out or session revoked',NEW."userId");
   END IF;
 WHEN 'Device' THEN
   verb:=CASE WHEN TG_OP='INSERT' THEN 'Device registered' WHEN NEW."deletedAt" IS NOT NULL THEN 'Device archived' ELSE 'Device edited' END;
   PERFORM nexus_log(actor,NEW.id,verb,NEW.id);
   IF NEW."deletedAt" IS NOT NULL THEN UPDATE "DevicePeriod" SET "endedAt"=clock_timestamp() WHERE "deviceId"=NEW.id AND "endedAt" IS NULL; END IF;
 WHEN 'DeviceConfiguration' THEN
   verb:=CASE WHEN TG_OP='INSERT' THEN 'Configuration created'
    WHEN current_setting('nexus.lifecycle',true)='restart' THEN 'Simulation restarted'
    WHEN current_setting('nexus.lifecycle',true)='start' THEN 'Simulation started'
    WHEN current_setting('nexus.lifecycle',true)='stop' THEN 'Simulation stopped'
    WHEN NEW.simulation#>>'{lab,resetAt}' IS DISTINCT FROM OLD.simulation#>>'{lab,resetAt}' THEN 'Simulation reset'
    WHEN NEW.simulation#>>'{lab,paused}' IS DISTINCT FROM OLD.simulation#>>'{lab,paused}' THEN
      CASE WHEN NEW.simulation#>>'{lab,paused}'='true' THEN 'Simulation paused' ELSE 'Simulation resumed' END
    WHEN NEW.enabled IS DISTINCT FROM OLD.enabled THEN CASE WHEN NEW.enabled THEN 'Simulation started' ELSE 'Simulation stopped' END
    WHEN NEW.generation<>OLD.generation THEN 'Configuration changed'
    ELSE 'Configuration updated' END;
   PERFORM nexus_log(actor,NEW."deviceId",verb,NEW."deviceId");
 WHEN 'Command' THEN
   IF TG_OP='INSERT' THEN
     PERFORM nexus_log(NEW."issuedById",NEW."deviceId",CASE WHEN NEW."executionId" IS NULL THEN 'Manual ' ELSE 'Automation ' END||NEW.action,NEW.id,'REQUESTED');
   ELSIF NEW."alertChecked" AND NOT OLD."alertChecked" AND NEW."expiresAt"<=now() AND NOT EXISTS (SELECT FROM "Acknowledgement" WHERE "commandId"=NEW.id) THEN
     PERFORM nexus_log(NEW."issuedById",NEW."deviceId",'Command expired',NEW.id,'FAILURE');
   END IF;
 WHEN 'Acknowledgement' THEN
   SELECT "issuedById","deviceId" INTO actor,target FROM "Command" WHERE id=NEW."commandId";
   PERFORM nexus_log(actor,target,'Command acknowledgement',NEW."commandId",NEW.outcome::text);
 WHEN 'RuleExecution' THEN
   IF TG_OP='INSERT' OR OLD.outcome IS DISTINCT FROM NEW.outcome THEN
     SELECT r."authorId",s."deviceId" INTO actor,target FROM "AutomationRule" r JOIN "Sensor" s ON s.id=r."sensorId" WHERE r.id=NEW."ruleId";
     PERFORM nexus_log(actor,target,'Automation execution',NEW.id,coalesce(NEW.outcome::text,CASE WHEN NEW.detail LIKE 'Skipped%' THEN 'SKIPPED' ELSE 'REQUESTED' END));
   END IF;
 WHEN 'Alert' THEN
   IF NEW."resolvedAt" IS NOT NULL AND OLD."resolvedAt" IS NULL THEN PERFORM nexus_log(actor,NEW."deviceId",'Incident resolved',NEW.id);
   ELSIF NEW."acknowledgedAt" IS NOT NULL AND OLD."acknowledgedAt" IS NULL THEN PERFORM nexus_log(actor,NEW."deviceId",'Incident acknowledged',NEW.id); END IF;
 END CASE;
 RETURN NEW;
END $$;
DO $$ DECLARE tbl text; BEGIN
 FOREACH tbl IN ARRAY ARRAY['Device','DeviceConfiguration','Command','Acknowledgement','Session','RuleExecution','Alert'] LOOP
 EXECUTE format('CREATE TRIGGER record_activity AFTER %s ON %I FOR EACH ROW EXECUTE FUNCTION nexus_activity()',CASE WHEN tbl='Alert' THEN 'UPDATE' ELSE 'INSERT OR UPDATE' END,tbl);
 END LOOP;
END $$;
COMMIT;
