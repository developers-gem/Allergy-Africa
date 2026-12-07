import { z } from "zod";
import { dateRangeQuery } from "../../lib/dateRange.js";
import { objectId } from "../../middleware/validate.js";

/** Input validation for the AI endpoints, and the contract the model's answer must satisfy. */

export const PROMPT_VERSION = "analyze.v3.0";
export const INPUT_MODES = ["dish_name", "meal_description", "ingredient_list", "local_language"];
export const LIKELIHOODS = ["high", "possible", "unknown"];
export const ALLERGEN_SOURCES = ["user_input", "database", "inference"];
export const INGREDIENT_BASIS = ["stated", "database", "assumed"];
export const FEEDBACK_ISSUES = ["missed_allergen", "wrong_allergen", "invented_ingredient", "wrong_translation", "unclear", "unsafe_advice", "other"];
export const MAX_INPUT_CHARS = 4000;

const lang = z.string().trim().toLowerCase().regex(/^[a-z]{2,3}(-[a-z0-9]{2,8})?$/, "Use a language code such as en, yo or sw");
const slug = z.string().trim().toLowerCase().max(60).regex(/^[a-z0-9-]+$/, "Unknown allergen");

export const analyzeBody = z
  .object({
    mode: z.enum(INPUT_MODES).default("meal_description"),
    text: z.string().trim().min(3, `Please enter between 3 and ${MAX_INPUT_CHARS} characters.`).max(MAX_INPUT_CHARS, `Please enter between 3 and ${MAX_INPUT_CHARS} characters.`),
    // `language` is the name used by the first version of this API; answerLanguage wins.
    answerLanguage: lang.optional(),
    language: lang.optional(),
    // The language the user typed in, if they know it ("auto" lets the AI work it out).
    inputLanguage: z.union([lang, z.literal("auto")]).default("auto"),
    avoid: z.array(slug).max(20).default([]),
    saveToHistory: z.boolean().default(true),
    // Signed-in members: compare the result with their saved allergy profile (never sent to the model).
    useProfile: z.boolean().default(true),
  })
  .strict()
  .transform(({ language, answerLanguage, ...rest }) => ({ ...rest, answerLanguage: answerLanguage ?? language ?? "en" }));

export const feedbackBody = z
  .object({
    rating: z.enum(["helpful", "not_helpful"]),
    issues: z.array(z.enum(FEEDBACK_ISSUES)).max(FEEDBACK_ISSUES.length).default([]),
    comment: z.string().trim().max(2000).default(""),
    // Guests prove the analysis is theirs with the token returned by POST /ai/analyze.
    feedbackToken: z.string().trim().max(100).optional(),
  })
  .strict();

export const idParams = { id: objectId };
export const historyQuery = { page: z.coerce.number().int().min(1).max(1000).default(1), limit: z.coerce.number().int().min(1).max(50).default(20) };
export const usageQuery = { days: z.coerce.number().int().min(1).max(365).default(30), ...dateRangeQuery() };
export const feedbackListQuery = {
  rating: z.enum(["helpful", "not_helpful"]).optional(),
  issue: z.enum(FEEDBACK_ISSUES).optional(),
  page: z.coerce.number().int().min(1).max(1000).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
};

// ─── Model output contract ──────────────────────────────────────────────────

const str = { type: "string" };
const arr = (items) => ({ type: "array", items });
const obj = (properties) => ({ type: "object", additionalProperties: false, required: Object.keys(properties), properties });

/** JSON Schema sent to the model (strict structured output). Allergen keys are the platform's slugs. */
export function analysisJsonSchema(allergenSlugs) {
  const allergenKey = { type: "string", enum: [...allergenSlugs, "other"] };
  return obj({
    summary: str,
    identifiedDish: str,
    detectedIngredients: arr(obj({ term: str, name: str, basis: { type: "string", enum: INGREDIENT_BASIS }, note: str })),
    allergens: arr(
      obj({
        allergen: allergenKey,
        name: str,
        likelihood: { type: "string", enum: LIKELIHOODS },
        reason: str,
        source: { type: "string", enum: ALLERGEN_SOURCES },
        confidence: { type: ["number", "null"] },
        relatedIngredients: arr(str),
      }),
    ),
    uncertainIngredients: arr(obj({ term: str, reason: str })),
    crossContaminationRisks: arr(obj({ risk: str, explanation: str })),
    ingredientExplanations: arr(obj({ term: str, language: str, meaning: str, allergenNote: str })),
    recipeVariations: arr(obj({ variation: str, allergenImpact: str })),
    possibleSubstitutions: arr(obj({ ingredient: str, substitute: str, allergenImpact: str })),
    questionsForVendor: arr(obj({ question: str, english: str })),
    safetyWarnings: arr(str),
    userReportsSymptoms: { type: "boolean" },
  });
}

/** Runtime validation of what the model actually returned. Limits keep a runaway answer out of the database. */
export function analysisZodSchema(allergenSlugs) {
  const s = (max = 2000) => z.string().max(max);
  const list = (item, max) => z.array(item).max(max);
  return z.object({
    summary: s(3000).min(1),
    identifiedDish: s(200),
    detectedIngredients: list(z.object({ term: s(200), name: s(200), basis: z.enum(INGREDIENT_BASIS), note: s(1000) }), 80),
    allergens: list(
      z.object({
        allergen: z.enum([...allergenSlugs, "other"]),
        name: s(200).min(1),
        likelihood: z.enum(LIKELIHOODS),
        reason: s(),
        source: z.enum(ALLERGEN_SOURCES),
        confidence: z.number().nullable(),
        relatedIngredients: list(s(200), 30),
      }),
      40,
    ),
    uncertainIngredients: list(z.object({ term: s(200), reason: s(1000) }), 40),
    crossContaminationRisks: list(z.object({ risk: s(300), explanation: s(1000) }), 20),
    ingredientExplanations: list(z.object({ term: s(200), language: s(60), meaning: s(1000), allergenNote: s(1000) }), 60),
    recipeVariations: list(z.object({ variation: s(300), allergenImpact: s(1000) }), 20),
    possibleSubstitutions: list(z.object({ ingredient: s(200), substitute: s(200), allergenImpact: s(1000) }), 20),
    questionsForVendor: list(z.object({ question: s(500), english: s(500) }), 12),
    safetyWarnings: list(s(1000), 12),
    userReportsSymptoms: z.boolean(),
  });
}
