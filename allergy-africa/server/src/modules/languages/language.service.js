import { countryByCode, regionByCode } from "../../config/africa.js";
import { ApiError } from "../../lib/ApiError.js";
import { escapeRegex, normalizeText } from "../../lib/text.js";
import { Dish } from "../dishes/dish.model.js";
import { Ingredient } from "../ingredients/ingredient.model.js";
import { IngredientSynonym, TRANSLATION_SYNONYM_KINDS } from "../ingredients/synonym.model.js";
import { AllergyPhrase, PHRASE_CATEGORIES, toPhraseDto } from "./allergyPhrase.model.js";
import { Dialect, toDialectDto } from "./dialect.model.js";
import { DishTranslation } from "./dishTranslation.model.js";
import { Language, toLanguageDto } from "./language.model.js";
import { Translation } from "./translation.model.js";
import { toTranslationReviewDto } from "./translation.review.js";

export const NOT_REJECTED = { "review.status": { $ne: "rejected" } };
const PUBLISHED = { status: "published" };

/** Text the directory search matches: names, alternate names, family, places. */
export function languageSearchText(l) {
  const places = (l.countries ?? []).map((c) => countryByCode(c)?.name ?? c);
  const regions = (l.regions ?? []).map((r) => regionByCode(r)?.name ?? r);
  return normalizeText([l.code, l.name, l.nativeName, ...(l.alternateNames ?? []), l.family, l.areas, ...places, ...regions].join(" "));
}
export function dialectSearchText(d) {
  const places = (d.countries ?? []).map((c) => countryByCode(c)?.name ?? c);
  return normalizeText([d.name, d.nativeName, ...(d.alternateNames ?? []), d.areas, ...places].join(" "));
}

export async function getActiveLanguage(code, flag) {
  const filter = { code, isActive: true };
  if (flag) filter[`flags.${flag}`] = true;
  return Language.findOne(filter).lean();
}

async function dialectsByLanguage(codes) {
  const dialects = await Dialect.find({ language: { $in: codes }, isActive: true }).sort({ order: 1, name: 1 }).lean();
  const map = new Map();
  for (const d of dialects) map.set(d.language, [...(map.get(d.language) ?? []), d]);
  return map;
}

/** Phrase coverage per language: phrases with at least one non-rejected translation, and approved ones. */
async function phraseCoverage(codes) {
  const [total, rows] = await Promise.all([
    AllergyPhrase.countDocuments({ isActive: true }),
    Translation.aggregate([
      { $match: { entityType: "phrase", language: { $in: codes }, ...NOT_REJECTED } },
      { $group: { _id: { language: "$language", key: "$key" }, approved: { $max: { $cond: [{ $eq: ["$review.status", "approved"] }, 1, 0] } } } },
      { $group: { _id: "$_id.language", translated: { $sum: 1 }, approved: { $sum: "$approved" } } },
    ]),
  ]);
  const map = new Map(rows.map((r) => [r._id, r]));
  return (code) => ({ total, translated: map.get(code)?.translated ?? 0, approved: map.get(code)?.approved ?? 0 });
}

/**
 * Language directory. `q` matches language names, native names, places and dialect names; a language
 * found through a dialect lists it in `matchedDialects`.
 */
export async function listLanguages({ flag, q, region, country } = {}) {
  const filter = { isActive: true };
  if (flag) filter[`flags.${flag}`] = true;
  if (region) filter.regions = region;
  if (country) filter.countries = country.toUpperCase();
  let matchedDialects = new Map();
  if (q) {
    const pattern = { $regex: escapeRegex(normalizeText(q)) };
    const dialects = await Dialect.find({ isActive: true, searchText: pattern }).lean();
    matchedDialects = dialects.reduce((m, d) => m.set(d.language, [...(m.get(d.language) ?? []), d]), new Map());
    filter.$or = [{ searchText: pattern }, { code: { $in: [...matchedDialects.keys()] } }];
  }
  const items = await Language.find(filter).sort({ order: 1, name: 1 }).lean();
  const codes = items.map((l) => l.code);
  const [dialects, coverage] = await Promise.all([dialectsByLanguage(codes), phraseCoverage(codes)]);
  return items.map((l) => ({
    ...toLanguageDto(l, dialects.get(l.code) ?? []),
    matchedDialects: (matchedDialects.get(l.code) ?? []).map((d) => ({ slug: d.slug, name: d.name })),
    coverage: { phrases: coverage(l.code) },
  }));
}

/** Dialect search across languages ("Fante", "Kiunguja", "Kano"). */
export async function searchDialects({ q, language }) {
  const filter = { isActive: true };
  if (language) filter.language = language;
  if (q) filter.searchText = { $regex: escapeRegex(normalizeText(q)) };
  const dialects = await Dialect.find(filter).sort({ language: 1, order: 1, name: 1 }).limit(50).lean();
  const languages = await Language.find({ code: { $in: [...new Set(dialects.map((d) => d.language))] }, isActive: true }).select("code name nativeName").lean();
  const names = new Map(languages.map((l) => [l.code, l]));
  return dialects
    .filter((d) => names.has(d.language))
    .map((d) => ({ ...toDialectDto(d), languageName: names.get(d.language).name, languageNativeName: names.get(d.language).nativeName }));
}

export function publicTranslationDto(t, dialects) {
  const d = t.dialect ? dialects.get(String(t.dialect)) : null;
  return {
    id: String(t._id),
    text: t.text,
    backTranslation: t.backTranslation || null,
    dialect: d ? { slug: d.slug, name: d.name } : null,
    ...toTranslationReviewDto(t),
  };
}

const CATEGORY_ORDER = new Map(PHRASE_CATEGORIES.map((c, i) => [c, i]));
const dialectMap = (dialects) => new Map(dialects.map((d) => [String(d._id), d]));

async function loadLanguage(code) {
  const language = await getActiveLanguage(code);
  if (!language) throw ApiError.notFound("Language");
  return language;
}

async function resolveDialect(code, slug) {
  if (!slug) return null;
  const d = await Dialect.findOne({ language: code, slug, isActive: true }).lean();
  if (!d) throw ApiError.notFound("Dialect");
  return d;
}

/**
 * One language: settings, dialects and every active allergy phrase with its translations (general
 * first, then dialect versions). With `dialect`, only that dialect's versions and general ones.
 */
export async function getLanguageDetail(code, { dialect } = {}) {
  const language = await loadLanguage(code);
  const selected = await resolveDialect(code, dialect);
  const [dialects, phrases, translations, ingredientCount, dishCount] = await Promise.all([
    Dialect.find({ language: code, isActive: true }).sort({ order: 1, name: 1 }).lean(),
    AllergyPhrase.find({ isActive: true }).sort({ order: 1, key: 1 }).lean(),
    Translation.find({ entityType: "phrase", language: code, ...NOT_REJECTED, ...(selected ? { dialect: { $in: [null, selected._id] } } : {}) }).sort({ dialect: 1 }).lean(),
    IngredientSynonym.countDocuments({ language: code, kind: { $in: TRANSLATION_SYNONYM_KINDS }, ...PUBLISHED, ...NOT_REJECTED }),
    DishTranslation.countDocuments({ language: code, field: "name", ...NOT_REJECTED }),
  ]);
  const byDialect = dialectMap(dialects);
  const byKey = new Map();
  for (const t of translations) byKey.set(t.key, [...(byKey.get(t.key) ?? []), t]);
  const items = phrases
    .map((p) => ({ ...toPhraseDto(p), translations: (byKey.get(p.key) ?? []).map((t) => publicTranslationDto(t, byDialect)) }))
    .sort((a, b) => CATEGORY_ORDER.get(a.category) - CATEGORY_ORDER.get(b.category) || a.order - b.order);
  return {
    ...toLanguageDto(language, dialects),
    dialects: dialects.map(toDialectDto),
    selectedDialect: selected ? { slug: selected.slug, name: selected.name } : null,
    phrases: items,
    counts: {
      phrases: items.length,
      phrasesTranslated: items.filter((p) => p.translations.length).length,
      ingredients: ingredientCount,
      dishes: dishCount,
    },
  };
}

const pageMeta = (page, limit, total) => ({ page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) });

/** Ingredient names in one language, from the published ingredient synonyms (the same data the AI checker matches). */
export async function listLanguageIngredients(code, { q, dialect, page = 1, limit = 20 }) {
  await loadLanguage(code);
  const selected = await resolveDialect(code, dialect);
  const ingredients = await Ingredient.find(PUBLISHED).select("slug name").lean();
  const ingredientById = new Map(ingredients.map((i) => [String(i._id), i]));
  const filter = { language: code, kind: { $in: TRANSLATION_SYNONYM_KINDS }, ...PUBLISHED, ...NOT_REJECTED, ingredient: { $in: ingredients.map((i) => i._id) } };
  if (selected) filter.dialect = { $in: [null, selected._id] };
  if (q) {
    const n = normalizeText(q);
    const byName = ingredients.filter((i) => normalizeText(i.name).includes(n)).map((i) => i._id);
    filter.$or = [{ normalized: { $regex: escapeRegex(n) } }, { ingredient: { $in: byName } }];
  }
  const [total, rows, dialects] = await Promise.all([
    IngredientSynonym.countDocuments(filter),
    IngredientSynonym.find(filter).sort({ normalized: 1 }).skip((page - 1) * limit).limit(limit).lean(),
    Dialect.find({ language: code }).lean(),
  ]);
  const byDialect = dialectMap(dialects);
  return {
    items: rows.map((s) => {
      const i = ingredientById.get(String(s.ingredient));
      return { ...publicTranslationDto({ ...s, text: s.term }, byDialect), kind: s.kind, ingredient: { slug: i.slug, name: i.name } };
    }),
    meta: pageMeta(page, limit, total),
  };
}

/** Dish names and descriptions in one language, grouped by dish. */
export async function listLanguageDishes(code, { q, dialect, page = 1, limit = 20 }) {
  await loadLanguage(code);
  const selected = await resolveDialect(code, dialect);
  const filter = { language: code, ...NOT_REJECTED };
  if (selected) filter.dialect = { $in: [null, selected._id] };
  const dishIds = await DishTranslation.distinct("dish", filter);
  const dishFilter = { _id: { $in: dishIds }, ...PUBLISHED };
  if (q) {
    const n = escapeRegex(normalizeText(q));
    const byTranslation = await DishTranslation.distinct("dish", { ...filter, normalized: { $regex: n } });
    dishFilter.$or = [{ searchText: { $regex: n } }, { _id: { $in: byTranslation } }];
  }
  const [total, dishes, dialects] = await Promise.all([
    Dish.countDocuments(dishFilter),
    Dish.find(dishFilter).select("slug name originLabel").sort({ name: 1 }).skip((page - 1) * limit).limit(limit).lean(),
    Dialect.find({ language: code }).lean(),
  ]);
  const translations = await DishTranslation.find({ ...filter, dish: { $in: dishes.map((d) => d._id) } }).sort({ createdAt: 1 }).lean();
  const byDialect = dialectMap(dialects);
  return {
    items: dishes.map((d) => {
      const mine = translations.filter((t) => String(t.dish) === String(d._id));
      return {
        dish: { slug: d.slug, name: d.name, originLabel: d.originLabel ?? "" },
        names: mine.filter((t) => t.field === "name").map((t) => ({ ...publicTranslationDto(t, byDialect), label: t.label ?? null })),
        descriptions: mine.filter((t) => t.field === "description").map((t) => publicTranslationDto(t, byDialect)),
      };
    }),
    meta: pageMeta(page, limit, total),
  };
}

/** A phrase in every hub language that has a general (non-dialect) translation. */
export async function getPhraseAcrossLanguages(key) {
  const phrase = await AllergyPhrase.findOne({ key, isActive: true }).lean();
  if (!phrase) throw ApiError.notFound("Phrase");
  const [languages, translations] = await Promise.all([
    Language.find({ isActive: true, "flags.hub": true }).sort({ order: 1 }).lean(),
    Translation.find({ entityType: "phrase", key, dialect: null, ...NOT_REJECTED }).lean(),
  ]);
  const byLang = new Map(translations.map((t) => [t.language, t]));
  return {
    ...toPhraseDto(phrase),
    translations: languages
      .filter((l) => byLang.has(l.code))
      .map((l) => ({ language: { code: l.code, name: l.name, nativeName: l.nativeName, direction: l.direction }, ...publicTranslationDto(byLang.get(l.code), new Map()) })),
  };
}

/**
 * Hub phrases for the AI checker's answer: in `code`, for these allergens, plus the general questions
 * and (if a reaction was described) the emergency phrases. Rejected translations are never used.
 */
export async function phrasesForAnswer(code, { allergens = [], emergency = false } = {}) {
  if (!code || code === "en") return [];
  const phrases = await AllergyPhrase.find({
    isActive: true,
    $or: [{ category: "declare", allergens: { $in: allergens } }, { category: "request", allergens: { $in: allergens } }, { category: "ask" }, ...(emergency ? [{ category: "emergency" }] : [])],
  })
    .sort({ order: 1 })
    .lean();
  if (!phrases.length) return [];
  const translations = await Translation.find({ entityType: "phrase", language: code, dialect: null, key: { $in: phrases.map((p) => p.key) }, ...NOT_REJECTED }).lean();
  const byKey = new Map(translations.map((t) => [t.key, t]));
  return phrases
    .filter((p) => byKey.has(p.key))
    .sort((a, b) => CATEGORY_ORDER.get(a.category) - CATEGORY_ORDER.get(b.category) || a.order - b.order)
    .slice(0, 8)
    .map((p) => ({ key: p.key, english: p.english, category: p.category, ...publicTranslationDto(byKey.get(p.key), new Map()) }));
}

/** Approved hub terms in a language, given to the AI as a glossary for its answer. */
export async function approvedGlossary(code, limit = 40) {
  if (!code || code === "en") return [];
  const [phrases, synonyms] = await Promise.all([
    Translation.find({ entityType: "phrase", language: code, dialect: null, "review.status": "approved" }).limit(limit).lean(),
    IngredientSynonym.find({ language: code, kind: { $in: TRANSLATION_SYNONYM_KINDS }, ...PUBLISHED, "review.status": "approved" }).populate({ path: "ingredient", select: "name" }).limit(limit).lean(),
  ]);
  const english = new Map((await AllergyPhrase.find({ key: { $in: phrases.map((p) => p.key) } }).lean()).map((p) => [p.key, p.english]));
  return [
    ...phrases.filter((p) => english.has(p.key)).map((p) => ({ english: english.get(p.key), text: p.text })),
    ...synonyms.filter((s) => s.ingredient).map((s) => ({ english: s.ingredient.name, text: s.term })),
  ].slice(0, limit);
}
