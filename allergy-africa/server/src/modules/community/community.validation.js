import { z } from "zod";
import { dateRangeQuery } from "../../lib/dateRange.js";
import { objectId } from "../../middleware/validate.js";
import { CATEGORIES, LIMITS, MODERATION_ACTIONS, POST_STATUSES, REPORT_ACTIONS, REPORT_REASONS, REPORT_STATUSES, REPORT_TARGETS, STANDING_STATUSES, TARGET_TYPES } from "./community.constants.js";

const languageCode = z.string().trim().toLowerCase().regex(/^[a-z]{2,3}(-[a-z0-9]{2,8})*$/, "Invalid language code");
const slug = z.string().trim().toLowerCase().regex(/^[a-z0-9-]{1,80}$/, "Invalid reference");
const bool = z.enum(["true", "false"]).optional().transform((v) => v === "true");
const pageQuery = {
  page: z.coerce.number().int().min(1).max(1000).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
};

const title = z.string().trim().min(5, "Please write a question of at least 5 characters.").max(LIMITS.title);
const questionBodyText = z.string().trim().max(LIMITS.questionBody, `Keep the details under ${LIMITS.questionBody} characters`);
const links = {
  dish: slug.nullable().optional(),
  ingredient: slug.nullable().optional(),
  allergens: z.array(slug).max(LIMITS.allergenLinks, `Link at most ${LIMITS.allergenLinks} allergens`).optional(),
};

export const questionBody = z
  .object({
    title,
    body: questionBodyText.optional().default(""),
    language: languageCode,
    category: z.enum(CATEGORIES).default("general"),
    ...links,
  })
  .strict();

export const questionPatchBody = z
  .object({ title: title.optional(), body: questionBodyText.optional(), language: languageCode.optional(), category: z.enum(CATEGORIES).optional(), ...links })
  .strict()
  .refine((v) => Object.keys(v).length > 0, "Provide at least one field to update");

export const answerBody = { body: z.string().trim().min(2, "Answer must be at least 2 characters").max(LIMITS.answerBody) };
export const commentBody = { body: z.string().trim().min(2, "Comment must be at least 2 characters").max(LIMITS.commentBody) };

export const listQuestionsQuery = {
  q: z.string().trim().max(100).optional(),
  language: languageCode.optional(),
  category: z.enum(CATEGORIES).optional(),
  dish: slug.optional(),
  ingredient: slug.optional(),
  allergen: slug.optional(),
  author: objectId.optional(),
  sort: z.enum(["latest", "trending", "active", "unanswered", "top"]).default("latest"),
  saved: bool,
  mine: bool,
  ...pageQuery,
};

export const questionQuery = {
  answerSort: z.enum(["helpful", "oldest", "newest"]).default("helpful"),
  ...pageQuery,
};

export const idParams = { id: objectId };
export const suggestionParams = { id: objectId, suggestionId: objectId };

export const reportBody = {
  targetType: z.enum(REPORT_TARGETS),
  targetId: objectId,
  reason: z.enum(REPORT_REASONS),
  details: z.string().trim().max(LIMITS.reportDetails).optional().default(""),
};
export const pageOnlyQuery = pageQuery;

export const activityQuery = { type: z.enum(["questions", "answers"]).default("questions"), ...pageQuery };

export const screenBody = { text: z.string().trim().min(1).max(LIMITS.questionBody + LIMITS.title) };
export const explainBody = { term: z.string().trim().min(2, "Enter a word or phrase").max(100), language: languageCode.optional() };
export const translateBody = { targetType: z.enum(TARGET_TYPES), id: objectId, language: languageCode };
export const reviewBody = { text: z.string().trim().min(5, "Write a little more first").max(LIMITS.answerBody) };

// ─── moderation ─────────────────────────────────────────────────────────────

const reason = z.string().trim().max(LIMITS.reason);
export const postParams = { type: z.enum(TARGET_TYPES), id: objectId };
export const queueQuery = {
  type: z.enum(TARGET_TYPES).default("question"),
  view: z.enum(["pending", "safety", "hidden", "rejected"]).default("pending"),
  q: z.string().trim().max(100).optional(),
  ...pageQuery,
};
export const moderateBody = { action: z.enum(MODERATION_ACTIONS), reason: reason.optional().default("") };
export const moderatorEditBody = z
  .object({ title: title.optional(), body: z.string().trim().min(2).max(LIMITS.questionBody).optional(), reason: z.string().trim().min(3, "Explain the edit. The author will see it.").max(LIMITS.reason) })
  .strict()
  .refine((v) => v.title !== undefined || v.body !== undefined, "Change the title or the text");
export const safetyBody = { flag: z.enum(["flagged", "cleared"]), note: reason.optional().default("") };
export const reportsQuery = {
  status: z.enum(["active", ...REPORT_STATUSES]).optional(),
  priority: z.enum(["normal", "high"]).optional(),
  reason: z.enum(REPORT_REASONS).optional(),
  targetType: z.enum(REPORT_TARGETS).optional(),
  ...pageQuery,
};
export const reportUpdateBody = {
  status: z.enum(REPORT_STATUSES),
  action: z.enum(REPORT_ACTIONS).optional().default("none"),
  notes: z.string().trim().max(2000).optional().default(""),
};
export const membersQuery = { q: z.string().trim().max(60).optional(), standing: z.enum(["restricted", "all"]).default("restricted"), ...pageQuery };
export const standingBody = z
  .object({
    status: z.enum(STANDING_STATUSES),
    until: z.coerce.date().nullable().optional(),
    reason: reason.optional().default(""),
  })
  .strict();
export const logQuery = { action: z.string().trim().regex(/^[a-z_]{2,40}$/).optional(), user: objectId.optional(), ...pageQuery };


export const bulkModerateBody = {
  type: z.enum(TARGET_TYPES),
  ids: z.array(objectId).min(1).max(50),
  action: z.enum(["approve", "reject", "hide", "restore"]),
  reason: reason.optional().default(""),
};
export const questionsExportQuery = {
  ...dateRangeQuery(),
  status: z.enum(POST_STATUSES).optional(),
  q: z.string().trim().max(100).optional(),
};
