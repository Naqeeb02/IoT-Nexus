import { describe, expect, it } from "vitest";
import { parseTank, tankDistance, tankLevel } from "@nexus/shared";
describe("Tinkercad target", () => {
  it.each([
    [0, 100],
    [10, 91],
    [30, 73],
    [50, 55],
    [90, 19],
    [95, 14.5],
    [100, 10],
  ])("maps %d percent to %d cm", (level, distance) => {
    expect(tankDistance(tankLevel.parse(level))).toBe(distance);
  });
  it.each([-1, 101, 0.5, "55", null])("rejects invalid level %s", (level) => {
    expect(tankLevel.safeParse(level).success).toBe(false);
  });
});
describe("Tinkercad Serial Monitor", () => {
  it.each([
    [100, 0],
    [91, 10],
    [82, 20],
    [73, 30],
    [55, 50],
    [37, 70],
    [19, 90],
    [10, 100],
  ])("accepts %d cm at %d percent", (distance, level) => {
    const condition = level < 30 ? "LOW" : level >= 90 ? "FULL" : "MEDIUM",
      pump = level >= 90 ? "OFF" : "ON";
    expect(
      parseTank(
        "Distance: " +
          distance +
          ".0 cm | Level: " +
          level +
          ".0% | Condition: " +
          condition +
          " | Pump: " +
          pump,
      ),
    ).toEqual({ distance, level, pump, condition });
  });
  it("permits both hysteresis states in the middle", () => {
    for (const pump of ["ON", "OFF"])
      expect(
        parseTank(
          "Distance: 55.0 cm | Level: 50.0% | Condition: MEDIUM | Pump: " +
            pump,
        )?.pump,
      ).toBe(pump);
  });
  it("keeps timeout distinct from empty", () => {
    expect(
      parseTank(
        "Error. Distance (cm): unavailable | Level: unavailable | Condition: ERROR | Pump: OFF",
      ),
    ).toEqual({ distance: null, level: null, condition: "ERROR", pump: "OFF" });
  });
  it.each([
    "",
    "Distance: 55.0 cm | Level: 0.0% | Condition: LOW | Pump: ON",
    "Distance: 10.0 cm | Level: 100.0% | Condition: FULL | Pump: ON",
    "Distance: 401.0 cm | Level: 0.0% | Condition: LOW | Pump: ON",
    "Distance: 0.0 cm | Level: 100.0% | Condition: FULL | Pump: OFF",
  ])("rejects invalid line %s", (line) =>
    expect(parseTank(line)).toBeUndefined(),
  );
});
