import { it, expect } from "vitest";
import {
  evaluate,
  conflicts,
  matches,
} from "../../backend/src/services/evaluate.js";
import type { Condition, RuleInput } from "@nexus/shared";
const c: Condition = {
  deviceId: "a",
  operator: ">",
  value: 35,
  hysteresis: 2,
  hold: 0,
};
const r: RuleInput = {
  name: "Fan",
  enabled: true,
  cooldown: 30,
  conditions: [c],
  logic: "AND",
  actions: [{ deviceId: "fan", state: "ON" }],
  window: null,
};
it.each([
  [">", false, false, true],
  ["<", true, false, false],
  [">=", false, true, true],
  ["<=", true, true, false],
  ["==", false, true, false],
  ["!=", true, false, true],
] as const)("checks %s at both sides and equality", (operator, ...results) => {
  expect(
    [34, 35, 36].map((v) => matches({ ...c, operator }, v, false)),
  ).toEqual(results);
});
const t = new Date(2026, 11, 21, 23, 0);
const sample = (value: number, at = t.getTime()) =>
  new Map([["a", { value, at, ttl: 10000 }]]);
it("rejects stale readings, latches until reset, enforces hysteresis and cooldown", () => {
  expect(evaluate(r, {}, sample(39, t.getTime() - 10001), t, null).fire).toBe(
    false,
  );
  const first = evaluate(r, {}, sample(36), t, null);
  expect(first.fire).toBe(true);
  const held = evaluate(r, first.memory, sample(34), t, null);
  expect(held.active).toBe(true);
  expect(held.fire).toBe(false);
  const reset = evaluate(r, held.memory, sample(33), t, null);
  expect(reset.active).toBe(false);
  expect(evaluate(r, reset.memory, sample(36), t, t).fire).toBe(false);
  expect(
    evaluate(r, reset.memory, sample(36), t, new Date(t.getTime() - 30000))
      .fire,
  ).toBe(true);
});
it("requires continuous fresh inactivity for five minutes", () => {
  const rule = {
    ...r,
    conditions: [{ ...c, operator: "==" as const, value: 0, hold: 300 }],
  };
  let result = evaluate(rule, {}, sample(0), t, null);
  for (let i = 1; i <= 300; i++) {
    const now = new Date(t.getTime() + 1000 * i);
    result = evaluate(rule, result.memory, sample(0, now.getTime()), now, null);
    expect(result.fire).toBe(i === 300);
  }
  expect(evaluate(rule, {}, sample(1), t, null).active).toBe(false);
});
it("handles midnight windows and AND/OR with unavailable inputs", () => {
  const rule = {
    ...r,
    conditions: [c, { ...c, deviceId: "b" }],
    window: { from: "22:00", to: "06:00" },
  };
  expect(evaluate(rule, {}, sample(36), t, null).fire).toBe(false);
  expect(evaluate({ ...rule, logic: "OR" }, {}, sample(36), t, null).fire).toBe(
    true,
  );
  expect(
    evaluate(
      { ...rule, logic: "OR", window: { from: "10:00", to: "23:00" } },
      {},
      sample(36),
      t,
      null,
    ).fire,
  ).toBe(false);
});
it("detects opposing actions and recognizes authorized tags", () => {
  expect(conflicts([...r.actions, ...r.actions]).size).toBe(0);
  expect(
    conflicts([...r.actions, { deviceId: "fan", state: "OFF" }]).has("fan"),
  ).toBe(true);
  const tag = { ...c, operator: "!=" as const, value: "A1,A2" };
  expect(matches(tag, "A1", false)).toBe(false);
  expect(matches(tag, "A3", false)).toBe(true);
});
