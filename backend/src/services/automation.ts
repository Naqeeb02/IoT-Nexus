import {
  ruleInput,
  offlineMs,
  report,
  settings,
  type RuleInput,
} from "@nexus/shared";
import { Prisma, type PrismaClient } from "../generated/prisma/client.js";
import { log } from "../logger.js";
import { evaluate, conflicts, type Sample, type Memory } from "./evaluate.js";

type Dispatch = (
  deviceId: string,
  ownerId: string,
  state: string,
  executionId: string,
) => Promise<unknown>;
const pending = "Awaiting MQTT acknowledgements";
export function automation(db: PrismaClient, dispatch: Dispatch) {
  let running: Promise<void> | undefined,
    dirty = false,
    stopped = false;
  async function reconcile(now: Date) {
    const executions = await db.ruleExecution.findMany({
      where: { outcome: null, detail: pending },
      include: { commands: { include: { acknowledgement: true } } },
    });
    for (const e of executions) {
      const expected = (e.evidence as { expected: number }).expected;
      const failed = e.commands.find(
        (c) => c.acknowledgement?.outcome === "FAILURE",
      );
      const expired = e.commands.some(
        (c) => !c.acknowledgement && c.expiresAt && c.expiresAt <= now,
      );
      const incomplete =
        e.commands.length !== expected &&
        now.getTime() - e.executedAt.getTime() > 20000;
      const complete =
        e.commands.length === expected &&
        e.commands.every((c) => c.acknowledgement?.outcome === "SUCCESS");
      if (failed || expired || incomplete || complete)
        await db.ruleExecution.update({
          where: { id: e.id },
          data: {
            outcome: complete ? "SUCCESS" : "FAILURE",
            detail: complete
              ? "All commands acknowledged"
              : failed
                ? "Actuator rejected command"
                : expired
                  ? "Acknowledgement timed out"
                  : "Dispatch interrupted",
          },
        });
    }
  }
  async function cycle() {
    const now = new Date();
    await reconcile(now);
    const rules = await db.automationRule.findMany({
      where: {
        enabled: true,
        author: { active: true },
        archivedAt: null,
        definition: { not: Prisma.DbNull },
      },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    });
    if (!rules.length) return;
    const entries = rules.map((row) => ({
      row,
      input: ruleInput.parse(row.definition),
    }));
    const ids = [
      ...new Set(
        entries.flatMap(({ input }) =>
          [...input.conditions, ...input.actions].map((a) => a.deviceId),
        ),
      ),
    ];
    const devices = await db.device.findMany({
      where: { id: { in: ids }, deletedAt: null },
      include: { state: true, configuration: true, sensors: true },
    });
    const inventory = new Map(devices.map((d) => [d.id, d]));
    const online = (id: string) => {
      const d = inventory.get(id);
      const checkpoint = report.safeParse(d?.state?.attributes).data;
      return (
        d?.configuration?.enabled &&
        checkpoint?.generation === d.configuration.generation &&
        checkpoint.room === d.locationId &&
        !settings.parse(d.configuration.simulation).lab?.paused &&
        d.state?.connectivity === "ONLINE" &&
        d.state.lastSeenAt &&
        now.getTime() - d.state.lastSeenAt.getTime() < offlineMs
      );
    };
    const samples = new Map<string, Sample>();
    await Promise.all(
      devices
        .filter((d) => d.kind === "SENSOR" && online(d.id))
        .map(async (d) => {
          const sensor = d.sensors.find((s) => s.metric === d.type);
          const resetAt = settings.parse(d.configuration!.simulation).lab
            ?.resetAt;
          const observedAt = resetAt ? { gte: new Date(resetAt) } : undefined;
          if (!sensor) return;
          const ttl = Math.max(
            10000,
            d.configuration!.intervalSeconds * 2000 + 5000,
          );
          const event =
            d.type === "motion" || d.type === "rfid"
              ? await db.deviceEvent.findFirst({
                  where: { deviceId: d.id, kind: d.type, observedAt },
                  orderBy: { observedAt: "desc" },
                })
              : null;
          const reading =
            d.type === "rfid"
              ? null
              : await db.sensorReading.findFirst({
                  where: {
                    sensorId: sensor.id,
                    messageId: { not: null },
                    observedAt,
                  },
                  orderBy: { observedAt: "desc" },
                });
          if (event && (!reading || event.observedAt > reading.observedAt))
            samples.set(d.id, {
              value: d.type === "rfid" ? event.value : Number(event.value),
              at: event.observedAt.getTime(),
              ttl,
            });
          else if (reading)
            samples.set(d.id, {
              value: reading.value.toNumber(),
              at: reading.observedAt.getTime(),
              ttl,
            });
        }),
    );
    const decisions = entries
      .filter(
        ({ input }) =>
          ![...input.conditions, ...input.actions].some(({ deviceId }) => {
            const config = inventory.get(deviceId)?.configuration;
            const lab = config && settings.parse(config.simulation).lab;
            return (
              lab?.paused ||
              (lab?.external &&
                input.actions.some((a) => a.deviceId === deviceId))
            );
          }),
      )
      .map(({ row, input }) => {
        const scoped = new Map(
          input.conditions.flatMap((c) => {
            const s = samples.get(c.deviceId);
            return s && inventory.get(c.deviceId)?.ownerId === row.authorId
              ? [[c.deviceId, s] as const]
              : [];
          }),
        );
        const result = evaluate(
          input,
          row.memory as Memory,
          scoped,
          now,
          row.lastRunAt,
        );
        return { row, input, result, scoped };
      });
    const blocked = conflicts(
      decisions.filter((d) => d.result.active).flatMap((d) => d.input.actions),
    );
    const reserved = new Set<string>();
    for (const { row, input, result, scoped } of decisions) {
      const memory = result.memory;
      const previous = row.memory as Memory;
      if (
        !result.fire &&
        previous.latched === memory.latched &&
        JSON.stringify(previous.since) === JSON.stringify(memory.since) &&
        (!memory.since.some((x) => x !== null) ||
          now.getTime() - (previous.checked ?? 0) < 4000)
      )
        continue;
      const claim = await db.automationRule.updateMany({
        where: {
          id: row.id,
          enabled: true,
          archivedAt: null,
          updatedAt: row.updatedAt,
        },
        data: { memory, ...(result.fire ? { lastRunAt: now } : {}) },
      });
      if (!claim.count || !result.fire) continue;
      const targets: RuleInput["actions"] = [];
      const skipped: string[] = [];
      let failure = "";
      for (const action of input.actions) {
        const id = action.deviceId,
          d = inventory.get(id);
        if (!d || d.ownerId !== row.authorId || !online(id)) {
          failure = "Actuator offline or unavailable";
          break;
        }
        if (blocked.has(id)) {
          failure = "Conflict with another active rule";
          break;
        }
        const inflight = await db.command.findFirst({
          where: {
            deviceId: id,
            action: "SET_STATE",
            acknowledgement: null,
            expiresAt: { gt: now },
          },
          select: { parameters: true },
          orderBy: { createdAt: "desc" },
        });
        if (
          inflight &&
          (inflight.parameters as { state: string }).state !== action.state
        ) {
          failure = "Conflicting command in progress";
          break;
        }
        if (
          reserved.has(id) ||
          inflight ||
          report.safeParse(d.state?.attributes).data?.value === action.state
        ) {
          skipped.push(d.name);
          continue;
        }
        const automated = await db.command.count({
          where: {
            deviceId: id,
            action: "SET_STATE",
            executionId: { not: null },
            createdAt: { gte: new Date(now.getTime() - 60000) },
          },
        });
        if (automated >= 6) {
          failure = "Loop guard: six automated commands in one minute";
          break;
        }
        targets.push(action);
      }
      const observed = input.conditions.map(
        (c) => scoped.get(c.deviceId) ?? null,
      );
      const first = observed[0]?.value;
      const execution = await db.ruleExecution.create({
        data: {
          ruleId: row.id,
          executedAt: now,
          observedValue: typeof first === "number" ? first : null,
          evidence: {
            definition: input,
            observed,
            skipped,
            expected: targets.length,
          },
          outcome: failure ? "FAILURE" : null,
          detail:
            failure ||
            (!targets.length
              ? "Skipped duplicate or already reported state"
              : pending),
        },
      });
      if (failure) continue;
      for (const a of targets) {
        reserved.add(a.deviceId);
        try {
          await dispatch(a.deviceId, row.authorId, a.state, execution.id);
        } catch {
          await db.ruleExecution.update({
            where: { id: execution.id },
            data: {
              outcome: "FAILURE",
              detail: "Command dispatch failed or actuator offline",
            },
          });
          break;
        }
      }
    }
  }
  function wake() {
    if (stopped) return;
    dirty = true;
    if (!running)
      running = (async () => {
        while (dirty && !stopped) {
          dirty = false;
          await cycle();
        }
      })()
        .catch((err) =>
          log("error", "automation.cycle", {
            type: err instanceof Error ? err.name : "unknown",
          }),
        )
        .finally(() => {
          running = undefined;
        });
    return running;
  }
  const timer = setInterval(wake, 1000);
  return {
    wake,
    stop() {
      stopped = true;
      clearInterval(timer);
      return running;
    },
  };
}
