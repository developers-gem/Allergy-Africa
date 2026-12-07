/**
 * Listings may not describe food as allergen-safe or free-from: neither the vendor's statement nor
 * our review can guarantee it. Vendor-written text is screened for such claims when it is saved and
 * rejected with an explanation. Vendors are asked to say what a dish contains and how it is made
 * instead ("made without groundnut; the kitchen also uses groundnut").
 *
 * English only: claims in other languages are not detected (documented limitation).
 */
const ALLERGEN_WORDS =
  "allerg(?:en|y|ies)|nuts?|peanuts?|groundnuts?|tree[\\s-]?nuts?|gluten|wheat|dairy|milk|lactose|eggs?|soy|soya|sesame|fish|shellfish|crustaceans?|molluscs?|mustard|celery|lupin|sulph?ites?|sulfites?|crayfish";

const PATTERNS = [
  new RegExp(`\\b(?:${ALLERGEN_WORDS})[\\s-]*(?:free|safe|friendly)\\b`, "i"),
  new RegExp(`\\bfree\\s+(?:of|from)\\s+(?:all\\s+|any\\s+)?(?:${ALLERGEN_WORDS})\\b`, "i"),
  /\bsafe\s+for\s+(?:people\s+with\s+|those\s+with\s+|anyone\s+with\s+)?(?:allerg|coeliac|celiac|everyone|all\b|kids\s+with)/i,
  /\b(?:100\s*%|completely|totally|guaranteed|certified)\s+(?:safe|free\s+(?:of|from)|allergen)/i,
  /\b(?:no|zero)\s+(?:allergens|allergy\s+risk|risk\s+of\s+(?:an\s+)?(?:allergic|reaction))/i,
  /\ballergy[\s-]+proof\b/i,
];

export const SAFETY_CLAIM_MESSAGE =
  "Listings can't describe food as allergen-free, free-from or safe for people with allergies, because nobody can guarantee it. Say what the food contains and how it is prepared instead (for example: \"made without groundnut; our kitchen also uses groundnut\").";

/** Returns the first matched claim in the text, or null. */
export function findSafetyClaim(text) {
  const value = String(text ?? "");
  for (const pattern of PATTERNS) {
    const match = value.match(pattern);
    if (match) return match[0];
  }
  return null;
}

/** zod refinement for vendor-written free text. */
export const noSafetyClaims = (value, ctx) => {
  const claim = findSafetyClaim(value);
  if (claim) ctx.addIssue({ code: "custom", message: `"${claim}": ${SAFETY_CLAIM_MESSAGE}` });
};
