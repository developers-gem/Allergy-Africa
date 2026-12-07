/** Labels and helpers shared by the food-knowledge pages. */

export const VERIFICATION_LABELS = {
  verified: "Reviewed by our editors",
  needs_review: "Awaiting expert review",
  unverified: "Not yet reviewed",
  disputed: "Under dispute",
};

export const ALLERGEN_SOURCE_LABELS = {
  declared: "original listing / editor",
  ingredient: "ingredients",
  hidden_ingredient: "hidden ingredient",
  variation: "a common variation",
  cross_contact: "cross-contact",
};

export const ARTICLE_CATEGORY_LABELS = {
  allergen_basics: "Allergen basics",
  hidden_allergens: "Hidden allergens",
  eating_out: "Eating out",
  cross_contact: "Cross-contact",
  cooking: "Cooking",
  language: "Language",
  emergency: "Emergencies",
};

/** Where a dish is from: mapped countries, otherwise the original place text. */
export function placeLine(dish) {
  return dish.countries?.length ? dish.countries.map((c) => c.name).join(" · ") : dish.originLabel || dish.regions?.map((r) => r.name).join(" · ") || "";
}

/** Only site-relative and https links are allowed in editorial Markdown. */
export function safeHref(href) {
  if (/^\/(?!\/)/.test(href)) return { internal: true, href };
  try {
    const url = new URL(href);
    return url.protocol === "https:" ? { internal: false, href: url.href } : null;
  } catch {
    return null;
  }
}
