import { hash, verify, Algorithm } from "@node-rs/argon2";
import { randomBytes } from "node:crypto";
import { z } from "zod";

export const email = z.string().trim().toLowerCase().max(254).pipe(z.email());
export const password = z
  .string()
  .min(12, "Use at least 12 characters.")
  .max(128, "Use at most 128 characters.")
  .refine((v) => v.trim().length > 0, "Enter a password.");
export const credentials = z.strictObject({
  email,
  password: z.string().min(1).max(128),
});
export const registration = credentials.extend({
  displayName: z
    .string()
    .trim()
    .min(1, "Enter your name.")
    .max(100)
    .regex(/^[^\p{Cc}]+$/u, "Enter a valid name."),
  email: email.refine(
    (v) => !v.endsWith(".invalid"),
    "This domain is reserved for development.",
  ),
  password,
});
export function hashPassword(value: string) {
  return hash(value, {
    algorithm: Algorithm.Argon2id,
    memoryCost: 19456,
    timeCost: 2,
    parallelism: 1,
  });
}
let placeholder: Promise<string> | undefined;
export async function matches(
  stored: string | null | undefined,
  value: string,
) {
  // Do the same verification work for unknown and disabled identities.
  const digest =
    stored ??
    (await (placeholder ??= hashPassword(randomBytes(32).toString("hex"))));
  return (await verify(digest, value)) && !!stored;
}
