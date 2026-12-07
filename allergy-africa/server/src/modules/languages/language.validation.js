import { z } from "zod";
import { COUNTRY_CODES, REGION_CODES } from "../../config/africa.js";
import { paginationQuery } from "../../lib/pagination.js";
import { objectId } from "../../middleware/validate.js";
import { PHRASE_CATEGORIES } from "./allergyPhrase.model.js";
import { DISH_TRANSLATION_FIELDS } from "./dishTranslation.model.js";

export const languageCode = z.string().trim().toLowerCase().regex(/^[a-z]{2,3}(-[a-z0-9]{2,8})*$/, "Use a BCP-47 language code, e.g. yo or sw-cd");
const slug = z.string().trim().toLowerCase().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "Lower-case letters, digits and hyphens").max(80);
const text = (max, min = 0) => z.string().trim().min(min).max(max);
const country = z.string().trim().toUpperCase().refine((c) => COUNTRY_CODES.includes(c), "Unknown African country code");
const names = z.array(text(80, 1)).max(20).default([]);
export const TRANSLATION_KINDS = Object.freeze(["phrase", "ingredient", "dish"]);
export const TRANSLATION_STATES = Object.freeze(["all", "missing", "unreviewed", "ai_unreviewed", "needs_revision", "approved", "native_verified", "rejected"]);

// ── public ──
export const listLanguagesQuery = {
  flag: z.enum(["hub", "aiAnswers"]).optional(),
  q: text(80).optional(),
  region: z.enum(REGION_CODES).optional(),
  country: country.optional(),
};
export const codeParams = { code: languageCode };
export const dialectQuery = { dialect: slug.optional() };
export const languageListQuery = { q: text(80).optional(), dialect: slug.optional(), ...paginationQuery };
export const dialectSearchQuery = { q: text(80).optional(), language: languageCode.optional() };
export const phraseKeyParams = { key: z.string().max(60) };

// ── admin ──
const languageFields = {
  name: text(60, 2),
  nativeName: text(60).default(""),
  alternateNames: names,
  family: text(120).default(""),
  script: z.string().trim().regex(/^[A-Z][a-z]{3}$/, "Use an ISO 15924 script code, e.g. Latn or Ethi").default("Latn"),
  direction: z.enum(["ltr", "rtl"]).default("ltr"),
  countries: z.array(country).max(60).default([]),
  areas: text(200).default(""),
  flags: z.object({ hub: z.boolean().default(true), aiAnswers: z.boolean().default(false) }).strict().default({ hub: true, aiAnswers: false }),
  aiPromptHint: text(300).default(""),
  notes: text(2000).default(""),
  order: z.number().int().min(0).max(10000).default(100),
  isActive: z.boolean().default(true),
};
export const createLanguageBody = z.object({ code: languageCode, ...languageFields }).strict();
export const updateLanguageBody = z.object({ version: z.number().int().min(0), ...languageFields }).strict();

const dialectFields = {
  name: text(80, 2),
  nativeName: text(80).default(""),
  alternateNames: names,
  countries: z.array(country).max(60).default([]),
  areas: text(200).default(""),
  notes: text(1000).default(""),
  order: z.number().int().min(0).max(10000).default(100),
  isActive: z.boolean().default(true),
};
export const createDialectBody = z.object({ slug: slug.optional(), ...dialectFields }).strict();
export const updateDialectBody = z.object(dialectFields).strict();

export const reviewerBody = z
  .object({ nativeSpeaker: z.boolean().default(false), dialects: z.array(objectId).max(30).default([]), notes: text(300).default("") })
  .strict();
export const reviewerParams = { code: languageCode, userId: objectId };

const phraseFields = {
  english: text(300, 3),
  category: z.enum(PHRASE_CATEGORIES),
  allergens: z.array(z.string().trim().toLowerCase().regex(/^[a-z0-9-]{2,40}$/)).max(20).default([]),
  context: text(500).default(""),
  order: z.number().int().min(0).max(10000).default(100),
  isActive: z.boolean().default(true),
};
export const createPhraseBody = z.object({ key: z.string().trim().regex(/^[a-zA-Z][a-zA-Z0-9_]{1,59}$/, "Letters, digits and underscores, starting with a letter"), ...phraseFields }).strict();
export const updatePhraseBody = z.object({ version: z.number().int().min(0), ...phraseFields }).strict();

export const translationRowsQuery = {
  kind: z.enum(TRANSLATION_KINDS).default("phrase"),
  state: z.enum(TRANSLATION_STATES).default("all"),
  q: text(100).optional(),
  ...paginationQuery,
};

export const createTranslationBody = z
  .object({
    kind: z.enum(TRANSLATION_KINDS),
    target: z.string().trim().min(1).max(60), // phrase key, ingredient id or dish id
    language: languageCode,
    dialect: objectId.nullable().default(null),
    text: text(1000, 1),
    backTranslation: text(1000).default(""),
    field: z.enum(DISH_TRANSLATION_FIELDS).default("name"), // dishes
    synonymKind: z.enum(["local_name", "translation", "alternative_spelling"]).default("local_name"), // ingredients
    label: text(60).nullable().default(null),
  })
  .strict()
  .superRefine((b, ctx) => {
    if (b.kind !== "phrase" && !/^[a-f0-9]{24}$/i.test(b.target)) ctx.addIssue({ code: "custom", path: ["target"], message: "Must be an id" });
    if (b.kind === "ingredient" && b.text.length > 120) ctx.addIssue({ code: "custom", path: ["text"], message: "Ingredient names are at most 120 characters" });
    if (b.kind === "dish" && b.field === "name" && b.text.length > 160) ctx.addIssue({ code: "custom", path: ["text"], message: "Dish names are at most 160 characters" });
  });
export const updateTranslationBody = z
  .object({
    version: z.number().int().min(0),
    text: text(1000, 1),
    backTranslation: text(1000).default(""),
    dialect: objectId.nullable().default(null),
    label: text(60).nullable().optional(),
  })
  .strict();
export const translationParams = { kind: z.enum(TRANSLATION_KINDS), id: objectId };
export const reviewBody = z
  .object({
    action: z.enum(["approve", "request_changes", "reject", "reopen"]),
    nativeSpeakerVerified: z.boolean().optional(),
    notes: text(1000).default(""),
  })
  .strict()
  .superRefine((b, ctx) => {
    if (["request_changes", "reject"].includes(b.action) && b.notes.length < 3) ctx.addIssue({ code: "custom", path: ["notes"], message: "Say what is wrong so the translator can fix it" });
    if (b.nativeSpeakerVerified && b.action !== "approve") ctx.addIssue({ code: "custom", path: ["nativeSpeakerVerified"], message: "Native-speaker verification is recorded when approving" });
  });
export const aiDraftBody = z.object({ keys: z.array(z.string().max(60)).max(20).optional() }).strict();
