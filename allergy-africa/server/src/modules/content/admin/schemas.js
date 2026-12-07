import { z } from "zod";
import { COUNTRY_CODES, REGION_CODES } from "../../../config/africa.js";
import { objectId } from "../../../middleware/validate.js";
import { ARTICLE_CATEGORIES } from "../../articles/article.model.js";
import { PREPARATION_METHODS } from "../../dishes/dish.model.js";
import { ALLERGEN_RELATIONS, INGREDIENT_CATEGORIES } from "../../ingredients/ingredient.model.js";
import { SYNONYM_KINDS } from "../../ingredients/synonym.model.js";
import { CONTENT_SOURCES } from "../verification.js";

/** zod input schemas for the admin food-knowledge API. Refs are ids; every string is trimmed and capped. */
const text = (max, min = 0) => z.string().trim().min(min).max(max);
const optText = (max) => text(max).default("");
const slug = z
  .string()
  .trim()
  .toLowerCase()
  .max(100)
  .refine((v) => v === "" || /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(v), "Use lowercase letters, numbers and single hyphens")
  .optional(); // empty: generated from the name
const list = (item, max = 100) => z.array(item).max(max).default([]);
const strings = (max, n = 50) => list(text(max, 1), n);
const language = z.string().trim().toLowerCase().regex(/^[a-z]{2,3}(-[a-z0-9]{2,8})*$/, "Use a BCP-47 language code such as yo or ha").nullable().default(null);
const countries = list(z.string().trim().toUpperCase().refine((c) => COUNTRY_CODES.includes(c), "Unknown African country code"), 60);
const regions = list(z.enum(REGION_CODES), 5);
const source = z.enum(CONTENT_SOURCES).default("editor");
const ingredientLink = z.object({
  ingredient: objectId,
  displayName: text(160, 1),
  prevalence: z.enum(["always", "sometimes"]).default("always"),
  note: optText(500),
});
const version = { version: z.number().int().min(0) };

export const inputs = {
  dishes: {
    slug,
    name: text(120, 2),
    localNames: list(z.object({ text: text(160, 1), language, label: text(60).nullable().default(null) }), 40),
    originLabel: optText(120),
    countries,
    regions,
    cuisines: list(objectId, 10),
    description: optText(4000),
    ingredients: list(ingredientLink, 80),
    hiddenIngredients: list(z.object({ name: text(300, 1), ingredient: objectId.nullable().default(null), note: optText(500), source }), 40),
    crossContamination: list(z.object({ note: text(1000, 3), allergens: list(objectId, 20), source }), 30),
    preparationMethods: list(z.object({ method: z.enum(PREPARATION_METHODS), description: optText(1000), source }), 20),
    declaredAllergens: list(z.object({ allergen: objectId, level: z.enum(["contains", "may_contain"]).default("contains"), source, note: optText(500) }), 20),
    allergenDeclarationRecorded: z.boolean().default(false),
  },
  ingredients: {
    slug,
    name: text(120, 2),
    description: optText(4000),
    category: z.enum(INGREDIENT_CATEGORIES).default("other"),
    allergens: list(z.object({ allergen: objectId, relation: z.enum(ALLERGEN_RELATIONS).default("contains"), note: optText(500) }), 20),
    commonUses: strings(300),
    crossContactWarnings: strings(500),
    labelWarning: optText(300),
  },
  synonyms: {
    ingredient: objectId,
    term: text(120, 1),
    kind: z.enum(SYNONYM_KINDS),
    language,
    countries,
    regions,
    notes: optText(1000),
  },
  allergens: {
    slug,
    name: text(60, 2),
    description: optText(4000),
    whereItHides: optText(1000),
    commonSources: strings(300),
    labelTerms: strings(120),
    crossReactivity: optText(2000),
    aliases: list(z.object({ text: text(120, 1), language }), 40),
    order: z.number().int().min(0).max(1000).default(0),
  },
  variations: {
    dish: objectId,
    slug,
    name: text(160, 2),
    description: optText(4000),
    countries,
    regions,
    addedIngredients: list(ingredientLink, 40),
    removedIngredients: list(objectId, 40),
    source,
    sourceNote: optText(500),
  },
  cuisines: {
    slug,
    name: text(120, 2),
    description: optText(4000),
    regions,
    countries,
    staples: strings(160),
    allergenNotes: list(z.object({ allergen: objectId, note: text(1000, 3) }), 20),
  },
  articles: {
    slug,
    title: text(200, 3),
    summary: optText(600),
    body: z.string().max(50_000).default(""),
    category: z.enum(ARTICLE_CATEGORIES).default("allergen_basics"),
    language: language.transform((v) => v ?? "en"),
    allergens: list(objectId, 20),
    dishes: list(objectId, 50),
    ingredients: list(objectId, 50),
    authorName: optText(120),
  },
};

export const createSchema = (entity) => z.object(inputs[entity]).strict();
export const updateSchema = (entity) => z.object({ ...inputs[entity], ...version }).strict();
