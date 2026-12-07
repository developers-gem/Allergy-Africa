import { z } from "zod";
import { ApiError } from "./ApiError.js";

const DAY_MS = 86_400_000;
const isoDay = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD").refine((s) => !Number.isNaN(Date.parse(`${s}T00:00:00Z`)), "Not a valid date");

/**
 * Optional ?from=YYYY-MM-DD&to=YYYY-MM-DD (UTC days, both inclusive). Produces { from: Date, to: Date }
 * where `to` is the start of the day after the last day, ready for { $gte: from, $lt: to }.
 * Omitted values: no bound (or, with `defaultDays` in resolveRange, the last N days).
 */
export function dateRangeQuery() {
  return {
    from: isoDay.optional(),
    to: isoDay.optional(),
  };
}

export function resolveRange({ from, to } = {}, { defaultDays = null, maxDays = 731 } = {}) {
  const end = to ? new Date(Date.parse(`${to}T00:00:00Z`) + DAY_MS) : defaultDays ? startOfUtcDay(new Date(Date.now() + DAY_MS)) : null;
  let start = from ? new Date(`${from}T00:00:00Z`) : defaultDays && end ? new Date(end.getTime() - defaultDays * DAY_MS) : null;
  if (start && end && start >= end) throw ApiError.validation([{ location: "query", path: "from", message: "The start date must be on or before the end date" }]);
  if (start && end && (end - start) / DAY_MS > maxDays) start = new Date(end.getTime() - maxDays * DAY_MS);
  return { from: start, to: end };
}

export function startOfUtcDay(d) {
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
}

/** Mongo condition for a date field, or undefined when the range is open on both ends. */
export function rangeCondition({ from, to }) {
  if (!from && !to) return undefined;
  return { ...(from ? { $gte: from } : {}), ...(to ? { $lt: to } : {}) };
}

/** Every UTC day (YYYY-MM-DD) in [from, to). */
export function daysBetween(from, to) {
  const out = [];
  for (let t = startOfUtcDay(from).getTime(); t < to.getTime(); t += DAY_MS) out.push(new Date(t).toISOString().slice(0, 10));
  return out;
}

export { DAY_MS };
