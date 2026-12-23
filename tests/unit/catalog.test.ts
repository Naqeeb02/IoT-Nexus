import { expect, it } from "vitest";
import { catalog, deviceInput } from "@nexus/shared";
it.each(Object.entries(catalog))(
  "validates the %s configuration",
  (type, spec) => {
    const data = {
      key: "device",
      name: "Example",
      location: "Lab",
      type,
      groupName: null,
      enabled: false,
      intervalSeconds: 60,
      desired: spec.states?.[0] ?? null,
      minimum: spec.limits?.[0] ?? null,
      maximum: spec.limits?.[1] ?? null,
    };
    expect(deviceInput.safeParse(data).success).toBe(true);
    expect(
      deviceInput.safeParse({ ...data, minimum: 1, maximum: 0 }).success,
    ).toBe(false);
    expect(deviceInput.safeParse({ ...data, desired: "INVALID" }).success).toBe(
      false,
    );
  },
);
