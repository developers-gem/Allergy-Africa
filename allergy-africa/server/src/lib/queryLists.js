import { z } from "zod";

/** "a,b , c" → ["a","b","c"] (lowercased, deduplicated, capped). */
export const slugList = (max = 20) =>
  z
    .string()
    .max(600)
    .optional()
    .transform((v) => [...new Set((v ?? "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean))])
    .refine((list) => list.length <= max, `At most ${max} values`)
    .refine((list) => list.every((s) => /^[a-z0-9-]{1,80}$/.test(s)), "Use comma-separated slugs");

/** Comma-separated values restricted to an allowlist (country codes, region codes). */
export const enumList = (allowed, { upper = false } = {}) =>
  z
    .string()
    .max(600)
    .optional()
    .transform((v) => [...new Set((v ?? "").split(",").map((s) => (upper ? s.trim().toUpperCase() : s.trim().toLowerCase())).filter(Boolean))])
    .refine((list) => list.every((s) => allowed.includes(s)), `Allowed values: ${allowed.join(", ")}`);
