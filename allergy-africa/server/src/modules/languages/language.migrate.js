import mongoose from "mongoose";
import { regionsFor } from "../../config/africa.js";
import { slugify } from "../../lib/text.js";
import { Dish } from "../dishes/dish.model.js";
import { AllergyPhrase } from "./allergyPhrase.model.js";
import { Dialect } from "./dialect.model.js";
import { DishTranslation } from "./dishTranslation.model.js";
import { dialectSearchText, languageSearchText } from "./language.service.js";
import { syncTranslationsFromDish } from "./language.sync.js";

/**
 * Upgrades a database seeded before Phase 6 to the language-hub shapes. Idempotent; run by the seed
 * before it inserts anything, so `npm run seed` is all an existing deployment needs.
 *
 *  - languages: `regions` text → `areas`; dialect names → Dialect records; geography from the seed
 *  - phrases collection → allergyphrases (then the old collection is dropped)
 *  - translations: legacy `status` → origin + review; the old unique index (without dialect) is dropped
 *  - ingredient synonyms: origin and review fields
 *  - dishes: language-tagged local names → DishTranslation
 */
export async function migrateLanguageHub({ geography = {}, dialectCountries = {}, phraseAllergens = {} } = {}) {
  const db = mongoose.connection.db;
  const report = { languages: 0, dialects: 0, phrases: 0, translations: 0, synonyms: 0, dishes: 0 };

  // Languages.
  const languages = db.collection("languages");
  for (const l of await languages.find({ $or: [{ $expr: { $eq: [{ $type: "$regions" }, "string"] } }, { dialects: { $exists: true } }, { verified: { $exists: true } }] }).toArray()) {
    const geo = geography[l.code] ?? {};
    const countries = l.countries ?? geo.countries ?? [];
    const next = {
      areas: typeof l.regions === "string" ? l.regions : (l.areas ?? ""),
      countries,
      regions: regionsFor(countries, []),
      alternateNames: l.alternateNames ?? geo.alternateNames ?? [],
    };
    next.searchText = languageSearchText({ ...l, ...next });
    for (const [i, name] of (l.dialects ?? []).entries()) {
      const dc = dialectCountries[l.code]?.[name] ?? [];
      const d = { language: l.code, slug: slugify(name) || `dialect-${i + 1}`, name, countries: dc, regions: regionsFor(dc, []), source: "original_listing", order: i };
      const res = await Dialect.updateOne({ language: l.code, slug: d.slug }, { $setOnInsert: { ...d, searchText: dialectSearchText(d) } }, { upsert: true });
      report.dialects += res.upsertedCount;
    }
    await languages.updateOne({ _id: l._id }, { $set: next, $unset: { dialects: "", verified: "" } });
    report.languages += 1;
  }

  // Phrases → AllergyPhrase.
  const collections = new Set((await db.listCollections({}, { nameOnly: true }).toArray()).map((c) => c.name));
  if (collections.has("phrases")) {
    for (const p of await db.collection("phrases").find().toArray()) {
      const res = await AllergyPhrase.updateOne(
        { key: p.key },
        { $setOnInsert: { key: p.key, english: p.english, category: p.category, order: p.order ?? 0, isActive: p.isActive !== false, allergens: phraseAllergens[p.key] ?? [] } },
        { upsert: true },
      );
      report.phrases += res.upsertedCount;
    }
    await db.collection("phrases").drop();
  }

  // Translations.
  if (collections.has("translations")) {
    const translations = db.collection("translations");
    const indexes = await translations.indexes();
    if (indexes.some((i) => i.name === "entityType_1_key_1_language_1")) await translations.dropIndex("entityType_1_key_1_language_1");
    for (const t of await translations.find({ $expr: { $eq: [{ $type: "$status" }, "string"] } }).toArray()) {
      // The prototype never recorded who translated or checked anything, so nothing becomes "approved".
      const origin = t.status === "machine" ? "ai_generated" : "imported";
      const notes = ["reviewed", "verified"].includes(t.status) ? `Marked "${t.status}" in the original data, with no record of who checked it. Needs review.` : "";
      await translations.updateOne(
        { _id: t._id },
        { $set: { origin, dialect: null, review: { status: "unreviewed", reviewedBy: null, reviewedAt: null, notes, nativeSpeaker: { verified: false, by: null, at: null } }, textBy: null, audio: null }, $unset: { status: "", verifiedAt: "" } },
      );
      report.translations += 1;
    }
  }

  // Ingredient synonyms: names added during the Phase 4 migration were drafted with AI assistance.
  const synonyms = db.collection("ingredientsynonyms");
  const res = await synonyms.updateMany(
    { origin: { $exists: false } },
    [{ $set: { origin: { $cond: [{ $ifNull: ["$createdBy", false] }, "human", "ai_generated"] }, aiModel: { $cond: [{ $ifNull: ["$createdBy", false] }, null, "Phase 4 migration (AI-assisted)"] }, review: { status: "unreviewed", reviewedBy: null, reviewedAt: null, notes: "", nativeSpeaker: { verified: false, by: null, at: null } }, dialect: null, textBy: null, audio: null } }],
  );
  report.synonyms = res.modifiedCount;

  // Dish local names → DishTranslation (dishes that have tagged names but no translation records yet).
  const withTranslations = new Set((await DishTranslation.distinct("dish")).map(String));
  for (const dish of await Dish.find({ localNames: { $elemMatch: { language: { $type: "string" } } } }).select("localNames").lean()) {
    if (withTranslations.has(String(dish._id))) continue;
    await syncTranslationsFromDish(dish, null, null);
    report.dishes += 1;
  }
  return report;
}

