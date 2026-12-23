import type { DeviceKind, PrismaClient } from "../generated/prisma/client.js";
import { ApiError } from "../errors.js";
import type { Principal } from "./auth.js";
import { catalog, type DeviceInput } from "@nexus/shared";
import { createHash } from "node:crypto";
import { Prisma } from "../generated/prisma/client.js";
import { clearDevice } from "./incidents.js";
const missing = () =>
  new ApiError(404, "DEVICE_NOT_FOUND", "Device not found.");
function scope(user: Principal) {
  if (user.role === "ADMIN") return {};
  if (!user.id || user.role !== "USER")
    throw new ApiError(403, "FORBIDDEN", "Access denied.");
  return { ownerId: user.id };
}

const location = { select: { id: true, name: true, code: true } };
const labMembership = { scenario: { name: { startsWith: "lab:" } } };
export function deviceService(
  db: PrismaClient,
  changed?: (owner: string | null) => void,
) {
  return {
    async remove(id: string, user: Principal) {
      const result = await db.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT set_config('nexus.actor',${user.id},true)`;
        const rows = await tx.device.updateManyAndReturn({
          select: { ownerId: true },
          where: {
            id,
            ...scope(user),
            deletedAt: null,
            scenarios: { none: labMembership },
          },
          data: { deletedAt: new Date() },
        });
        if (rows.length && "trackingKey" in Prisma.AlertScalarFieldEnum)
          await clearDevice(tx, id, "Device archived.");
        return rows;
      });
      if (!result.length) throw missing();
      changed?.(result[0].ownerId);
    },
    async save(input: DeviceInput, user: Principal, id?: string) {
      const {
        type,
        key,
        name,
        groupName,
        intervalSeconds,
        enabled,
        desired,
        minimum,
        maximum,
      } = input;
      const spec = catalog[type];
      const config = { intervalSeconds, enabled, desired };
      const sensor = { metric: type, unit: spec.unit, minimum, maximum };
      try {
        const saved = await db.$transaction(async (tx) => {
          await tx.$queryRaw`SELECT set_config('nexus.actor',${user.id},true)`;
          const current = id
            ? await tx.device.findUnique({
                where: { id, ...scope(user), deletedAt: null },
                include: {
                  location: true,
                  scenarios: { where: labMembership },
                },
              })
            : null;
          if (id && !current) throw missing();
          if (current?.scenarios.length)
            throw new ApiError(
              409,
              "LAB_DEVICE",
              "Manage this device in the simulation lab.",
            );
          if (current && current.type !== type)
            throw new ApiError(
              400,
              "TYPE_FIXED",
              "Device type cannot change after registration.",
            );
          const owner = current ? current.ownerId : user.id;
          const code = createHash("sha256")
            .update(JSON.stringify([owner, input.location]))
            .digest("hex");
          const site =
            current?.location.name === input.location
              ? current.location
              : await tx.location.upsert({
                  where: { code },
                  update: {},
                  create: { code, name: input.location },
                });
          const fields = { key, name, groupName, locationId: site.id };
          if (
            current &&
            !enabled &&
            "trackingKey" in Prisma.AlertScalarFieldEnum
          ) {
            await tx.$queryRaw`SELECT id FROM "Device" WHERE id=${current.id}::uuid FOR NO KEY UPDATE`;
            await clearDevice(tx, current.id, "Device disabled.");
          }
          if (current)
            return tx.device.update({
              where: { id: current.id, ...scope(user), deletedAt: null },
              data: {
                ...fields,
                configuration: { upsert: { create: config, update: config } },
                sensors: spec.states
                  ? undefined
                  : {
                      upsert: {
                        where: {
                          deviceId_metric: {
                            deviceId: current.id,
                            metric: type,
                          },
                        },
                        create: sensor,
                        update: { minimum, maximum },
                      },
                    },
              },
            });
          return tx.device.create({
            data: {
              ...fields,
              ownerId: user.id,
              type,
              kind: spec.states ? "ACTUATOR" : "SENSOR",
              configuration: { create: config },
              sensors: spec.states ? undefined : { create: sensor },
            },
          });
        });
        changed?.(saved.ownerId);
        return saved;
      } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError) {
          if (error.code === "P2002")
            throw new ApiError(
              409,
              "KEY_CONFLICT",
              "This device key is already reserved.",
            );
          if (error.code === "P2025") throw missing();
        }
        throw error;
      }
    },
    list(
      {
        kind,
        locationId,
        limit,
        offset,
      }: {
        kind?: DeviceKind;
        locationId?: string;
        limit: number;
        offset: number;
      },
      user: Principal,
    ) {
      return db.device.findMany({
        where: { kind, locationId, ...scope(user), deletedAt: null },
        orderBy: { id: "asc" },
        skip: offset,
        take: limit,
        include: {
          location,
          scenarios: { where: labMembership, select: { scenarioId: true } },
        },
      });
    },
    async get(id: string, user: Principal) {
      const record = await db.device.findUnique({
        where: { id, ...scope(user), deletedAt: null },
        include: {
          location,
          configuration: true,
          state: true,
          sensors: { orderBy: { metric: "asc" } },
        },
      });
      if (!record)
        throw new ApiError(404, "DEVICE_NOT_FOUND", "Device not found.");
      return record;
    },
  };
}
