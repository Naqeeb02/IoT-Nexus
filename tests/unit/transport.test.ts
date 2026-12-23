import { expect, it } from "vitest";
import { command, stamp } from "@nexus/shared";
it("validates command arguments and bounded positive lifetimes", () => {
  const base = {
    ...stamp(),
    generation: 1,
    expiresAt: new Date(Date.now() + 15000).toISOString(),
  };
  for (const args of [
    { action: "PING" },
    { action: "SCAN", tag: "ABC" },
    { action: "SET_STATE", state: "ON" },
  ]) {
    expect(command.safeParse({ ...base, ...args }).success).toBe(true);
    expect(
      command.safeParse({ ...base, ...args, expiresAt: base.timestamp })
        .success,
    ).toBe(false);
  }
  for (const args of [
    { action: "SCAN" },
    { action: "SET_STATE" },
    { action: "PING", state: "ON" },
    { action: "SCAN", tag: "A", state: "OFF" },
    { action: "PING", expiresAt: new Date(Date.now() + 60000).toISOString() },
  ])
    expect(command.safeParse({ ...base, ...args }).success).toBe(false);
});
