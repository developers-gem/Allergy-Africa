/** Vocabularies and limits of the community Q&A module. */

/** What a question is about. Questions can also link to a dish, an ingredient and allergens in the knowledge base. */
export const CATEGORIES = Object.freeze(["dish", "ingredient", "allergen", "eating_out", "cooking", "general"]);

/**
 * Lifecycle of questions, answers and comments.
 *  pending   held for moderator approval (screening, links, reports or a premoderated author); author and staff only
 *  published public
 *  rejected  a moderator declined a held post; the author sees the reason and can edit to resubmit
 *  hidden    a moderator removed a published post; the author sees the reason; reversible
 *  deleted   deleted by its author
 */
export const POST_STATUSES = Object.freeze(["pending", "published", "rejected", "hidden", "deleted"]);
export const TARGET_TYPES = Object.freeze(["question", "answer", "comment"]);

/** Why a post was held for approval. */
export const HOLD_REASONS = Object.freeze(["safety_claim", "dangerous_myth", "links", "premoderated", "reports", "resubmitted"]);

/**
 * Allergy-misinformation flag shown publicly.
 *  none      nothing reported
 *  reported  a reader reported it as dangerous misinformation; moderators are reviewing it
 *  flagged   a moderator confirmed it may be dangerous misinformation (shown with a warning, or hidden)
 *  cleared   a moderator reviewed it and removed the warning
 */
export const SAFETY_FLAGS = Object.freeze(["none", "reported", "flagged", "cleared"]);

export const REPORT_REASONS = Object.freeze([
  "dangerous_misinformation",
  "inaccurate",
  "harmful",
  "harassment",
  "hate",
  "spam",
  "off_topic",
  "privacy",
  "other",
]);
export const HIGH_PRIORITY_REASONS = Object.freeze(["dangerous_misinformation", "harmful", "harassment", "hate"]);
export const REPORT_TARGETS = Object.freeze([...TARGET_TYPES, "user"]);
export const REPORT_STATUSES = Object.freeze(["open", "in_review", "resolved", "dismissed"]);
export const REPORT_ACTIONS = Object.freeze(["none", "content_edited", "content_hidden", "safety_flagged", "user_warned", "user_premoderated", "user_suspended"]);

/** Moderator-imposed community standing. Account suspension (sign-in blocked) is separate and admin-only. */
export const STANDING_STATUSES = Object.freeze(["active", "premoderated", "suspended"]);

export const MODERATION_ACTIONS = Object.freeze(["approve", "reject", "hide", "restore", "lock", "unlock"]);

export const NOTIFICATION_TYPES = Object.freeze([
  "question_answered",
  "answer_commented",
  "answer_liked",
  "saved_question_answered",
  "moderation",
  "report_update",
  "community_standing",
  "announcement",
]);
/** Types a user can switch off. Moderation, report and standing notices are always sent; staff announcements can be muted. */
export const OPTIONAL_NOTIFICATIONS = Object.freeze(["question_answered", "answer_commented", "answer_liked", "saved_question_answered", "announcement"]);

/** Distinct open reports that take a published post out of public view until a moderator reviews it. */
export const AUTO_HOLD_REPORTS = 3;

export const LIMITS = Object.freeze({
  title: 200,
  questionBody: 5000,
  answerBody: 5000,
  commentBody: 1000,
  reportDetails: 1000,
  reason: 500,
  bio: 300,
  commentsPerAnswer: 50,
  allergenLinks: 5,
});

export const AI_LABEL = "AI-generated";
export const AI_ANSWER_NOTICE =
  "This answer was written by AI. It is general information for education only, it is not medical advice and it has not been checked by a doctor, allergist or our team. Recipes vary by cook: always confirm ingredients with the cook and follow your own allergy plan.";
export const AI_TRANSLATION_NOTICE = "Machine translation by AI. It may contain mistakes, especially in food names. Ask a native speaker or the cook to confirm.";
export const COMMUNITY_NOTICE = "Community answers are shared experience, not medical advice. Nothing here confirms that a food is safe for you: always confirm ingredients with the cook.";
