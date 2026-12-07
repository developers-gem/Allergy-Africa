/** Labels for the personal dashboard (server: personal.constants.js). */

export const SEVERITY_LABELS = {
  not_specified: "Not specified",
  mild: "Mild reactions",
  moderate: "Moderate reactions",
  severe: "Severe reactions (for example anaphylaxis)",
};

export const SAVED_TYPES = {
  dish: { label: "Dishes", noun: "dish", path: (item) => `/dishes/${item.slug}` },
  ingredient: { label: "Ingredients", noun: "ingredient", path: (item) => `/ingredients/${item.slug}` },
  vendor: { label: "Favourite vendors", noun: "vendor", path: (item) => `/vendors/${item.slug}` },
};

export const LEVEL_LABELS = { contains: "contains", may_contain: "may contain", cross_contact: "cross-contact risk", possible: "may contain" };

export const savedKey = (type) => ["saved", type];
