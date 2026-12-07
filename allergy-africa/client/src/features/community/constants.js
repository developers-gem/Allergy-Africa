/** Labels for the community Q&A vocabularies (server: community.constants.js). */

export const CATEGORIES = {
  dish: "Dishes",
  ingredient: "Ingredients",
  allergen: "Allergens",
  eating_out: "Eating out",
  cooking: "Cooking and substitutes",
  general: "General",
};
export const categoryLabel = (c) => CATEGORIES[c] ?? "General";

export const SORTS = [
  { key: "latest", label: "Latest" },
  { key: "trending", label: "Trending" },
  { key: "active", label: "Recently active" },
  { key: "unanswered", label: "Unanswered" },
  { key: "top", label: "Most helpful" },
];

export const REPORT_REASONS = {
  dangerous_misinformation: "Dangerous allergy misinformation",
  inaccurate: "Inaccurate information",
  harmful: "Harmful or unsafe advice",
  harassment: "Harassment or bullying",
  hate: "Hateful content",
  spam: "Spam or advertising",
  off_topic: "Off topic",
  privacy: "Shares someone's private information",
  other: "Something else",
};

export const HOLD_REASONS = {
  safety_claim: "it says a food is safe or allergen-free",
  dangerous_myth: "it repeats an allergy myth that can be dangerous",
  links: "it contains a link",
  premoderated: "a moderator reviews all your posts for now",
  reports: "several readers reported it",
  resubmitted: "you edited it after a moderator asked for changes",
};

export const STATUS_LABELS = {
  pending: "Waiting for moderator approval",
  rejected: "Not approved",
  hidden: "Removed by a moderator",
  published: "Published",
};

export const SCREEN_LABELS = {
  safety_claim: "Safety claim",
  dangerous_myth: "Possible dangerous myth",
  uncertain: "Unverified claim",
  links: "Link",
};

export const REPORT_STATUS = { open: "Open", in_review: "In review", resolved: "Resolved", dismissed: "Dismissed" };

export const NOTIFICATION_PREFS = {
  question_answered: "Someone answers my question",
  answer_commented: "Someone comments on my answer",
  answer_liked: "Someone finds my answer helpful",
  saved_question_answered: "A discussion I saved gets a new answer",
  announcement: "Announcements from the Allergy Africa team",
};

const MOD_ACTIONS = {
  held: "is waiting for moderator approval",
  approve: "was approved and is now public",
  reject: "was not approved",
  hide: "was removed by a moderator",
  restore: "was restored by a moderator",
  edit: "was edited by a moderator",
  lock: "was locked by a moderator",
  unlock: "was reopened by a moderator",
  safety_flag: "was flagged as possible allergy misinformation",
};
const TARGET = { question: "Your question", answer: "Your answer", comment: "Your comment" };

/** One line describing a notification. */
export function describeNotification(n) {
  const who = n.actor?.displayName ?? "Someone";
  switch (n.type) {
    case "question_answered":
      return n.data?.ai ? `${who} shared an AI-generated answer to your question` : `${who} answered your question`;
    case "answer_commented":
      return `${who} commented on your answer`;
    case "answer_liked":
      return n.data?.count > 1 ? `${n.data.count} people found your answer helpful` : `${who} found your answer helpful`;
    case "saved_question_answered":
      return `${who} answered a discussion you saved`;
    case "moderation":
      return `${TARGET[n.data?.targetType] ?? "Your post"} ${MOD_ACTIONS[n.data?.action] ?? "was reviewed by a moderator"}`;
    case "report_update":
      return n.data?.status === "resolved" ? "A moderator acted on your report" : "A moderator reviewed your report";
    case "announcement":
      return `Announcement: ${n.text}`;
    case "community_standing":
      return n.data?.status === "active" ? "Your community restrictions were lifted" : n.data?.status === "suspended" ? "You have been suspended from posting in the community" : "A moderator will review your posts before they appear";
    default:
      return "Community update";
  }
}

export const discussionPath = (id, answerId) => `/community/questions/${id}${answerId ? `#answer-${answerId}` : ""}`;

/** Where a notification leads: the discussion (at the answer when there is one). */
export function notificationLink(n) {
  if (n.questionId) return discussionPath(n.questionId, n.answerId);
  if (n.type === "community_standing") return "/community";
  if (n.type === "announcement") return n.data?.link ?? null;
  return null;
}
