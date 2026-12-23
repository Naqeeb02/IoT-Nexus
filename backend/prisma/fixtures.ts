import type { PrismaClient } from "../src/generated/prisma/client.js";

// Reference records only. Do not fabricate readings, connectivity or historical activity.
export async function seedDevelopment(db: PrismaClient) {
  return db.$transaction(async (tx) => {
    const role = await tx.role.upsert({
      where: { name: "DEV_OPERATOR" },
      update: {},
      create: { name: "DEV_OPERATOR" },
    });
    const email = "operator@dev.example.invalid";
    const user = await tx.user.upsert({
      where: { email },
      update: {},
      create: { email, displayName: "[DEV] Operator" },
    });
    const membership = { roleId: role.id, userId: user.id };
    await tx.userRole.upsert({
      where: { userId_roleId: membership },
      update: {},
      create: membership,
    });
    const location = await tx.location.upsert({
      where: { code: "dev-lab" },
      update: {},
      create: { code: "dev-lab", name: "[DEV] Lab" },
    });
    const device = await tx.device.upsert({
      where: { key: "dev-probe" },
      update: {},
      create: {
        key: "dev-probe",
        type: "temperature",
        kind: "SENSOR",
        name: "[DEV] Temperature probe",
        locationId: location.id,
        configuration: { create: { enabled: false } },
        sensors: { create: { metric: "temperature", unit: "°C" } },
      },
    });
    const scenario = await tx.simulationScenario.upsert({
      where: { name: "[DEV] Lab baseline" },
      update: {},
      create: { name: "[DEV] Lab baseline", durationSeconds: 600 },
    });
    const link = { deviceId: device.id, scenarioId: scenario.id };
    await tx.scenarioDevice.upsert({
      where: { scenarioId_deviceId: link },
      update: {},
      create: link,
    });
    return { user, role, location, device, scenario };
  });
}
