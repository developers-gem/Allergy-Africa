/**
 * Seeding of reference content from server/seed/data/*.json.
 *
 *  - The migrated prototype data (allergens, ingredients, synonyms, dishes, languages, phrases,
 *    translations) comes from scripts/extract-legacy-data.js and is kept verbatim.
 *  - expansion.json holds the Phase 4 additions (geography, cuisines, variations, preparation and
 *    cross-contact notes, allergen explanations, ingredient details, articles). It is merged on top.
 *
 * Records are inserted only when missing (matched by natural key), so editors' changes are never
 * overwritten by a re-run. `{ reset: true }` (npm run seed -- --reset) replaces seeded records with the
 * seed version instead. Derived data (allergen summaries, search terms) is always recomputed.
 * Never adds, removes or edits users, vendors or community content. Databases seeded before Phase 6
 * are upgraded to the language-hub shapes first (language.migrate.js), and vendor listings created
 * before Phase 7 are converted to the vendor-directory shape (vendor.migrate.js, which sends them to
 * the review queue). Community questions and answers from before Phase 8 get the new statuses and
 * screening flags (community.migrate.js).
 */
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { regionsFor } from "../src/config/africa.js";
import { normalizeText, slugify } from "../src/lib/text.js";
import { Allergen } from "../src/modules/allergens/allergen.model.js";
import { EducationalArticle } from "../src/modules/articles/article.model.js";
import { buildArticleSearchText } from "../src/modules/articles/article.service.js";
import { recomputeDishes, rebuildIngredientSearchTerms } from "../src/modules/content/recompute.js";
import { flag } from "../src/modules/content/verification.js";
import { RegionalCuisine } from "../src/modules/cuisines/cuisine.model.js";
import { Dish } from "../src/modules/dishes/dish.model.js";
import { RecipeVariation } from "../src/modules/dishes/variation.model.js";
import { Ingredient } from "../src/modules/ingredients/ingredient.model.js";
import { IngredientSynonym } from "../src/modules/ingredients/synonym.model.js";
import { Language } from "../src/modules/languages/language.model.js";
import { AllergyPhrase } from "../src/modules/languages/allergyPhrase.model.js";
import { Dialect } from "../src/modules/languages/dialect.model.js";
import { DishTranslation } from "../src/modules/languages/dishTranslation.model.js";
import { migrateLanguageHub } from "../src/modules/languages/language.migrate.js";
import { dialectSearchText, languageSearchText } from "../src/modules/languages/language.service.js";
import { Translation } from "../src/modules/languages/translation.model.js";
import { migrateCommunity } from "../src/modules/community/community.migrate.js";
import { migrateVendors } from "../src/modules/vendors/vendor.migrate.js";

const dataDir = path.join(path.dirname(fileURLToPath(import.meta.url)), "data");
const load = async (name) => JSON.parse(await readFile(path.join(dataDir, `${name}.json`), "utf8"));

const DRAFTED = (what) => flag("drafted_content", `${what} drafted during the Phase 4 migration from general knowledge, not from the original source. Needs expert verification.`);
const verification = (flags) => ({ status: flags.length ? "needs_review" : "unverified", flags });

function upsert(model, key, docs, { reset }) {
  if (!docs.length) return null;
  return model.bulkWrite(
    docs.map((doc) => ({
      updateOne: {
        filter: Object.fromEntries(key.map((k) => [k, doc[k]])),
        update: reset ? { $set: doc } : { $setOnInsert: doc },
        upsert: true,
      },
    })),
  );
}

function lookup(map, key, context) {
  const id = map.get(key);
  if (!id) throw new Error(`Seed data error: unknown ${context} "${key}"`);
  return id;
}
const idMap = async (model, field = "slug") => new Map((await model.find().select(field).lean()).map((d) => [d[field], d._id]));

export async function seedDatabase({ reset = false } = {}) {
  const opts = { reset };
  const [allergens, ingredients, synonyms, dishes, languages, phrases, translations, x] = await Promise.all(
    ["allergens", "ingredients", "synonyms", "dishes", "languages", "phrases", "translations", "expansion"].map(load),
  );

  const hub = x.languageHub;
  const vendorsMigrated = await migrateVendors();
  const communityMigrated = await migrateCommunity();
  const migrated = await migrateLanguageHub({ geography: hub.languages, dialectCountries: hub.dialects, phraseAllergens: hub.phraseAllergens });

  // ── Allergens ──
  const ALLERGEN_FLAGS = {
    sesame: [flag("source_check", "The original note says \"Benniseed (ìṣù / ridi)\": in Yoruba, ìṣu usually means yam. A native speaker should confirm the Yoruba name.", "whereItHides")],
    shellfish: [flag("classification", "The original groups crustaceans (crayfish) and molluscs (periwinkle, sea snail) as one allergen; many regulators list them separately. Splitting awaits a decision.")],
  };
  await upsert(
    Allergen,
    ["slug"],
    allergens.map((a) => {
      const extra = x.allergens[a.slug] ?? {};
      const flags = [...(ALLERGEN_FLAGS[a.slug] ?? []), ...(x.allergens[a.slug] ? [DRAFTED("Description, sources, label terms and cross-reactivity were")] : [])];
      return { ...a, ...extra, status: "published", verification: verification(flags) };
    }),
    opts,
  );
  const allergenIds = await idMap(Allergen);

  // ── Ingredients and synonyms ──
  await upsert(
    Ingredient,
    ["slug"],
    ingredients.map(({ sources: _sources, ...i }) => {
      const { extraAllergens = [], ...details } = x.ingredientDetails[i.slug] ?? {};
      return {
        ...i,
        ...details,
        normalizedName: normalizeText(i.name),
        category: x.ingredientCategories[i.slug] ?? "other",
        status: "published",
        allergens: [...i.allergens, ...extraAllergens].map((a) => ({ allergen: lookup(allergenIds, a.allergen, "allergen"), relation: a.relation, note: a.note ?? "" })),
        verification: verification(x.ingredientDetails[i.slug] ? [DRAFTED("Description, uses and warnings were")] : []),
      };
    }),
    opts,
  );
  const ingredientIds = await idMap(Ingredient);
  await upsert(
    IngredientSynonym,
    ["ingredient", "normalized", "language"],
    synonyms.map((s) => ({
      ...s,
      ingredient: lookup(ingredientIds, s.ingredient, "ingredient"),
      // Written during the Phase 4 migration with AI assistance: labelled AI-generated until a language reviewer approves it.
      origin: "ai_generated",
      aiModel: "Phase 4 migration (AI-assisted)",
      status: "published",
      verification: verification([
        s.language
          ? flag("native_speaker_review", "Added during migration for ingredient matching (not in the prototype). Needs native-speaker review.")
          : flag("migration_inference", "Added during migration for ingredient matching (not in the prototype). Needs review."),
      ]),
    })),
    opts,
  );

  // ── Cuisines ──
  await upsert(
    RegionalCuisine,
    ["slug"],
    x.cuisines.map((c) => ({
      ...c,
      regions: regionsFor(c.countries, c.regions),
      allergenNotes: c.allergenNotes.map((n) => ({ ...n, allergen: lookup(allergenIds, n.allergen, "allergen") })),
      status: "published",
      verification: verification([DRAFTED("This cuisine description was")]),
    })),
    opts,
  );
  const cuisineIds = await idMap(RegionalCuisine);

  // ── Dishes ──
  await upsert(
    Dish,
    ["slug"],
    dishes.map((d) => {
      const geo = x.dishGeography[d.slug] ?? {};
      const prep = x.preparationMethods[d.slug] ?? [];
      const cross = x.crossContamination[d.slug] ?? [];
      const flags = [];
      if (geo.inferred) flags.push(flag("inferred_geography", geo.inferred, "countries"));
      if (prep.length || cross.some((c) => c.source === "editorial_draft")) flags.push(DRAFTED("Preparation methods and cross-contact notes were"));
      return {
        ...d,
        countries: geo.countries ?? [],
        regions: regionsFor(geo.countries ?? [], geo.regions ?? []),
        cuisines: (x.dishCuisines[d.slug] ?? []).map((c) => lookup(cuisineIds, c, "cuisine")),
        ingredients: d.ingredients.map((l) => ({ ...l, ingredient: lookup(ingredientIds, l.ingredient, "ingredient") })),
        hiddenIngredients: d.hiddenIngredients.map((h) => ({ ...h, ingredient: h.ingredient ? lookup(ingredientIds, h.ingredient, "ingredient") : null })),
        declaredAllergens: d.declaredAllergens.map((a) => ({ ...a, allergen: lookup(allergenIds, a.allergen, "allergen") })),
        preparationMethods: prep,
        crossContamination: cross.map((c) => ({ ...c, allergens: c.allergens.map((a) => lookup(allergenIds, a, "allergen")) })),
        status: "published",
        verification: verification(flags),
      };
    }),
    opts,
  );
  const dishIds = await idMap(Dish);

  // ── Recipe variations ──
  await upsert(
    RecipeVariation,
    ["dish", "slug"],
    x.variations.map((v) => ({
      ...v,
      dish: lookup(dishIds, v.dish, "dish"),
      regions: regionsFor(v.countries, v.regions),
      addedIngredients: v.addedIngredients.map((l) => ({ ...l, ingredient: lookup(ingredientIds, l.ingredient, "ingredient") })),
      status: "published",
      verification: verification([flag("migration_inference", `Structured from the original listing during migration. ${v.sourceNote}`)]),
    })),
    opts,
  );

  // ── Articles ──
  await upsert(
    EducationalArticle,
    ["slug"],
    x.articles.map((a) => ({
      ...a,
      language: "en",
      allergens: a.allergens.map((s) => lookup(allergenIds, s, "allergen")),
      dishes: a.dishes.map((s) => lookup(dishIds, s, "dish")),
      ingredients: a.ingredients.map((s) => lookup(ingredientIds, s, "ingredient")),
      authorName: "Allergy Africa editorial team",
      publishedAt: new Date("2026-12-01T00:00:00Z"),
      searchText: buildArticleSearchText(a),
      status: "published",
      verification: verification([DRAFTED("This article was")]),
    })),
    opts,
  );

  // ── Languages ──
  // The prototype's languages, dialects and phrase translations are kept as they were (including Wolof
  // and Zulu); its region text becomes `areas`, and countries come from expansion.json.
  await upsert(
    Language,
    ["code"],
    languages.map(({ regions, dialects: _dialects, verified: _verified, ...l }) => {
      const geo = hub.languages[l.code] ?? {};
      const doc = { ...l, areas: regions, countries: geo.countries ?? [], regions: regionsFor(geo.countries ?? [], []), alternateNames: geo.alternateNames ?? [], isActive: true };
      return { ...doc, searchText: languageSearchText(doc) };
    }),
    opts,
  );
  await upsert(
    Dialect,
    ["language", "slug"],
    languages.flatMap((l) =>
      l.dialects.map((name, i) => {
        const countries = hub.dialects[l.code]?.[name] ?? [];
        const doc = { language: l.code, slug: slugify(name), name, countries, regions: regionsFor(countries, []), source: "original_listing", order: i, isActive: true };
        return { ...doc, searchText: dialectSearchText(doc) };
      }),
    ),
    opts,
  );
  await upsert(
    AllergyPhrase,
    ["key"],
    [...phrases.map((p) => ({ ...p, allergens: hub.phraseAllergens[p.key] ?? [], context: "" })), ...hub.phrases].map((p) => ({ ...p, isActive: true })),
    opts,
  );
  // Imported from the prototype, which recorded no translator or reviewer: unreviewed.
  await upsert(
    Translation,
    ["entityType", "key", "language", "dialect"],
    translations.map(({ status: _status, ...t }) => ({ ...t, dialect: null, origin: "imported" })),
    opts,
  );
  // Language-tagged dish names from the prototype become DishTranslation records.
  await upsert(
    DishTranslation,
    ["dish", "language", "field", "normalized"],
    dishes.flatMap((d) =>
      (d.localNames ?? [])
        .filter((l) => l.language)
        .map((l) => ({ dish: lookup(dishIds, d.slug, "dish"), language: l.language, field: "name", text: l.text, normalized: normalizeText(l.text), label: l.label ?? null, origin: "imported" })),
    ),
    opts,
  );

  // ── Derived data ──
  await rebuildIngredientSearchTerms({});
  await recomputeDishes({});
  // Disagreements between the original allergen listing and the ingredient data need an expert.
  await Dish.updateMany({ "allergenReview.0": { $exists: true }, "verification.status": "unverified" }, { $set: { "verification.status": "needs_review" } }, { timestamps: false });

  return {
    allergens: allergens.length,
    ingredients: ingredients.length,
    synonyms: synonyms.length,
    cuisines: x.cuisines.length,
    dishes: dishes.length,
    variations: x.variations.length,
    articles: x.articles.length,
    languages: languages.length,
    dialects: languages.reduce((n, l) => n + l.dialects.length, 0),
    phrases: phrases.length + hub.phrases.length,
    translations: translations.length,
    migrated: { ...migrated, vendors: vendorsMigrated, community: communityMigrated },
  };
}
