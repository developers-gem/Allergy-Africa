import { z } from "zod";
import { dateRangeQuery } from "../../lib/dateRange.js";
import { paginationQuery } from "../../lib/pagination.js";
import { objectId } from "../../middleware/validate.js";
import { FEEDBACK_CATEGORIES, FEEDBACK_STATUSES } from "./feedback.model.js";

export const submitBody = {
  category: z.enum(FEEDBACK_CATEGORIES),
  message: z.string().trim().min(10, "Tell us a little more (at least 10 characters)").max(2000),
  // A path on this site, e.g. /dishes/egusi-soup: never a full URL.
  page: z
    .string()
    .trim()
    .max(300)
    .regex(/^\/[^\s]*$/, "Must be a path on this site")
    .optional()
    .or(z.literal("")),
  email: z.union([z.literal(""), z.email("Enter a valid email address").max(254)]).optional(),
};

export const listQuery = {
  ...paginationQuery,
  ...dateRangeQuery(),
  q: z.string().trim().max(100).optional(),
  status: z.enum(FEEDBACK_STATUSES).optional(),
  category: z.enum(FEEDBACK_CATEGORIES).optional(),
};
export const exportQuery = Object.fromEntries(Object.entries(listQuery).filter(([k]) => k !== "page" && k !== "limit"));

export const idParams = { id: objectId };
export const updateBody = z
  .object({ status: z.enum(FEEDBACK_STATUSES).optional(), staffNotes: z.string().trim().max(2000).optional() })
  .strict()
  .refine((b) => b.status || b.staffNotes !== undefined, "Nothing to change");
export const bulkBody = { ids: z.array(objectId).min(1).max(100), status: z.enum(FEEDBACK_STATUSES) };
