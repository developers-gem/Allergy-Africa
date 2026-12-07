/** Site feedback categories (server: feedback.model.js). */
export const FEEDBACK_CATEGORIES = {
  bug: "Something isn't working",
  content_error: "A mistake in a dish, ingredient or article",
  allergen_information: "Allergen information looks wrong",
  translation: "A translation problem",
  suggestion: "An idea or suggestion",
  accessibility: "Accessibility",
  account: "My account",
  other: "Something else",
};

export const FEEDBACK_STATUS = { new: ["New", "warn"], in_review: ["In review", "info"], resolved: ["Resolved", "good"], dismissed: ["Dismissed", "muted"] };
