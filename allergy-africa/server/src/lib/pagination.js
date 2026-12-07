import { z } from "zod";

export const paginationQuery = {
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
};

/**
 * Builds a Mongo sort object from "-createdAt,name" restricted to an allowlist.
 * Unknown fields are rejected by the zod schema produced by sortQuery().
 */
export function sortQuery(allowed, fallback) {
  return z
    .string()
    .optional()
    .transform((value, ctx) => {
      const raw = value?.trim() ? value : fallback;
      const sort = {};
      for (const part of raw.split(",").map((s) => s.trim()).filter(Boolean)) {
        const desc = part.startsWith("-");
        const field = desc ? part.slice(1) : part;
        if (!allowed.includes(field)) {
          ctx.addIssue({ code: "custom", message: `Cannot sort by "${field}". Allowed: ${allowed.join(", ")}` });
          return z.NEVER;
        }
        sort[field] = desc ? -1 : 1;
      }
      return sort;
    });
}

export async function paginate(model, filter, { page, limit, sort, select, populate, lean = true }) {
  let query = model.find(filter).sort(sort).skip((page - 1) * limit).limit(limit);
  if (select) query = query.select(select);
  if (populate) query = query.populate(populate);
  if (lean) query = query.lean({ virtuals: true });
  const [items, total] = await Promise.all([query, model.countDocuments(filter)]);
  return { items, meta: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) } };
}
