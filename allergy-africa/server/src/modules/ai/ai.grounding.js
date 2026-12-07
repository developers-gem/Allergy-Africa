import { escapeRegex, normalizeText } from "../../lib/text.js";
import { Allergen } from "../allergens/allergen.model.js";
import { Dish } from "../dishes/dish.model.js";
import { RecipeVariation } from "../dishes/variation.model.js";
import { Ingredient } from "../ingredients/ingredient.model.js";
import { IngredientSynonym } from "../ingredients/synonym.model.js";

/**
 * Cross-references the user's text with the curated MongoDB food knowledge base before the model
 * is called. Only published records are used. The result is sent to the model as reference data
 * and is also used by the server to check and complete the model's answer (ai.postprocess.js).
 */

const MIN_TERM_LENGTH = 3;
const INDEX_TTL_MS = 60_000;
const MAX_DISHES = 6;
const MAX_CANDIDATES = 3;
const MAX_INGREDIENTS = 25;

let index = null; // { at, ingredients: [{ id, terms }], dishes: [{ id, terms }], allergens: [...] }
let loading = null;

/** Drops the cached term index (called after content changes, and by tests). */
export function clearGroundingCache() {
  index = null;
}

/** Normalises the user's text for term matching: case, diacritics and punctuation, keeping everything (brackets included). */
const matchText = (text) => normalizeText(text).replace(/[^\p{L}\p{N}' -]+/gu, " ").replace(/\s+/g, " ").trim();
/** Core of a database name, without qualifiers: "Ground crayfish (some homes)" -> "ground crayfish". */
const coreName = (name) => matchText(String(name).replace(/\(.*?\)/g, " "));
const nameVariants = (name) => {
  const out = new Set([coreName(name)]);
  // Dish local names list alternatives ("Maafe / Tigadèguèna", "Bofrot or puff-puff"): match each part.
  for (const part of String(name).split(/\s*(?:\/|,|\bor\b)\s*/i)) if (part.trim()) out.add(coreName(part));
  return [...out].filter((t) => t.length >= MIN_TERM_LENGTH);
};

function containsTerm(haystack, term) {
  if (!term || term.length < MIN_TERM_LENGTH) return false;
  return new RegExp(`(^|[^\\p{L}\\p{N}])${escapeRegex(term)}s?($|[^\\p{L}\\p{N}])`, "u").test(haystack);
}

async function loadIndex() {
  if (index && Date.now() - index.at < INDEX_TTL_MS) return index;
  if (!loading) {
    loading = (async () => {
      const [ingredients, dishes, allergens] = await Promise.all([
        Ingredient.find({ status: "published" }).select("name searchTerms").lean(),
        Dish.find({ status: "published" }).select("name localNames").lean(),
        Allergen.find({ status: "published" }).sort({ order: 1 }).select("slug name labelTerms aliases").lean(),
      ]);
      index = {
        at: Date.now(),
        // Ingredients match on their full name and curated synonyms only. Splitting "Vegetable or groundnut oil"
        // into parts would make "vegetable" or "oil" alone imply peanut.
        ingredients: ingredients.map((i) => ({ id: i._id, terms: [...new Set([coreName(i.name), ...(i.searchTerms ?? []).map(coreName)])].filter((t) => t.length >= MIN_TERM_LENGTH) })),
        dishes: dishes.map((d) => ({ id: d._id, terms: [...new Set([...nameVariants(d.name), ...(d.localNames ?? []).flatMap((l) => nameVariants(l.text))])] })),
        allergens: allergens.map((a) => ({
          slug: a.slug,
          name: a.name,
          terms: [...new Set([...nameVariants(a.name), ...(a.labelTerms ?? []).map(coreName), ...(a.aliases ?? []).map((x) => coreName(x.text))])].filter((t) => t.length >= MIN_TERM_LENGTH),
        })),
      };
      return index;
    })().finally(() => {
      loading = null;
    });
  }
  return loading;
}

/** Longest matching term (so "palm kernel oil" beats "palm oil" when both match). */
const bestMatch = (haystack, terms) => terms.filter((t) => containsTerm(haystack, t)).sort((a, b) => b.length - a.length)[0] ?? null;

const relationLevel = (relation) => (relation === "contains" || relation === "derived_from" ? "contains" : relation === "may_contain" ? "may_contain" : null);

/**
 * @returns {Promise<{ dishes, ingredients, mentionedAllergens, allergenIndex }>}
 *   dishes       matched (or, in dish-name mode, candidate) dishes with their curated allergen data
 *   ingredients  matched ingredients with the term that matched and its language
 *   mentionedAllergens  allergen slugs the text names directly ("contains milk", "arachis oil")
 */
export async function findReferenceMatches(text, { mode } = {}) {
  const haystack = matchText(text);
  const idx = await loadIndex();

  const ingredientHits = idx.ingredients
    .map((i) => ({ id: i.id, term: bestMatch(haystack, i.terms) }))
    .filter((h) => h.term)
    .sort((a, b) => b.term.length - a.term.length)
    .slice(0, MAX_INGREDIENTS);
  let dishHits = idx.dishes
    .map((d) => ({ id: d.id, term: bestMatch(haystack, d.terms), candidate: false }))
    .filter((h) => h.term)
    .slice(0, MAX_DISHES);

  // A dish name that isn't an exact match ("egusi", "jollof"): offer close candidates, clearly marked.
  if (!dishHits.length && (mode === "dish_name" || haystack.split(" ").length <= 4)) {
    const words = haystack.split(" ").filter((w) => w.length >= 4);
    if (words.length) {
      const candidates = await Dish.find({ status: "published", $or: words.map((w) => ({ searchText: { $regex: escapeRegex(w) } })) })
        .select("_id")
        .limit(MAX_CANDIDATES)
        .lean();
      dishHits = candidates.map((c) => ({ id: c._id, term: null, candidate: true }));
    }
  }

  const mentionedAllergens = idx.allergens.filter((a) => a.terms.some((t) => containsTerm(haystack, t))).map((a) => a.slug);

  const [ingredientDocs, synonymDocs, dishDocs, variationDocs] = await Promise.all([
    Ingredient.find({ _id: { $in: ingredientHits.map((h) => h.id) } })
      .select("slug name category allergens labelWarning crossContactWarnings verification.status")
      .populate("allergens.allergen", "slug name")
      .lean(),
    IngredientSynonym.find({ ingredient: { $in: ingredientHits.map((h) => h.id) }, normalized: { $in: ingredientHits.map((h) => h.term) }, status: "published", "review.status": { $ne: "rejected" } })
      .select("ingredient term normalized kind language")
      .lean(),
    Dish.find({ _id: { $in: dishHits.map((h) => h.id) } })
      .select("slug name localNames countries regions ingredients hiddenIngredients crossContamination allergenSummary verification")
      .populate("allergenSummary.allergen", "slug name")
      .populate("crossContamination.allergens", "slug name")
      .lean(),
    RecipeVariation.find({ dish: { $in: dishHits.map((h) => h.id) }, status: "published" })
      .select("dish name addedIngredients")
      .populate({ path: "addedIngredients.ingredient", select: "allergens", populate: { path: "allergens.allergen", select: "slug" } })
      .lean(),
  ]);

  const ingredientById = new Map(ingredientDocs.map((d) => [String(d._id), d]));
  const ingredients = ingredientHits
    .map((h) => {
      const doc = ingredientById.get(String(h.id));
      if (!doc) return null;
      const synonym = synonymDocs.find((s) => String(s.ingredient) === String(h.id) && coreName(s.normalized) === h.term);
      return {
        slug: doc.slug,
        name: doc.name,
        matchedTerm: h.term,
        termKind: synonym?.kind ?? "name",
        termLanguage: synonym?.language ?? null,
        reviewStatus: doc.verification?.status ?? "unverified",
        allergens: doc.allergens.filter((a) => a.allergen?.slug).map((a) => ({ slug: a.allergen.slug, relation: a.relation, note: a.note || undefined })),
        labelWarning: doc.labelWarning || undefined,
        crossContactWarnings: doc.crossContactWarnings?.length ? doc.crossContactWarnings : undefined,
      };
    })
    .filter(Boolean);

  const dishById = new Map(dishDocs.map((d) => [String(d._id), d]));
  const dishes = dishHits
    .map((h) => {
      const d = dishById.get(String(h.id));
      if (!d) return null;
      return {
        slug: d.slug,
        name: d.name,
        candidate: h.candidate,
        localNames: d.localNames.map((l) => ({ text: l.text, language: l.language ?? null })),
        countries: d.countries,
        reviewStatus: d.verification?.status ?? "unverified",
        allergens: d.allergenSummary.filter((s) => s.allergen?.slug).map((s) => ({ slug: s.allergen.slug, name: s.allergen.name, level: s.level, via: s.via })),
        ingredients: d.ingredients.map((i) => ({ name: i.displayName, prevalence: i.prevalence })),
        hiddenIngredients: (d.hiddenIngredients ?? []).map((x) => x.name),
        crossContact: (d.crossContamination ?? []).map((c) => ({ note: c.note, allergens: (c.allergens ?? []).map((a) => a.slug).filter(Boolean) })),
        variations: variationDocs
          .filter((v) => String(v.dish) === String(d._id))
          .map((v) => ({
            name: v.name,
            adds: v.addedIngredients.map((a) => a.displayName),
            allergens: [...new Set(v.addedIngredients.flatMap((a) => (a.ingredient?.allergens ?? []).filter((x) => relationLevel(x.relation)).map((x) => x.allergen?.slug)).filter(Boolean))],
          })),
      };
    })
    .filter(Boolean);

  return { dishes, ingredients, mentionedAllergens };
}

/**
 * What the curated data says about the allergens in the user's text: slug → { level, reasons[] }.
 * Candidate dishes (guesses from a partial name) are excluded; cross-reactive relations never count.
 */
export function referenceAllergens(reference) {
  const out = new Map();
  const add = (slug, level, reason) => {
    const prev = out.get(slug);
    if (!prev) out.set(slug, { level, reasons: [reason] });
    else {
      if (level === "contains") prev.level = "contains";
      if (prev.reasons.length < 4) prev.reasons.push(reason);
    }
  };
  for (const i of reference.ingredients) {
    for (const a of i.allergens) {
      const level = relationLevel(a.relation);
      if (level) add(a.slug, level, `${i.name}${i.matchedTerm && coreName(i.name) !== i.matchedTerm ? ` (you wrote "${i.matchedTerm}")` : ""}`);
    }
  }
  for (const d of reference.dishes) {
    if (d.candidate) continue;
    for (const a of d.allergens) add(a.slug, a.level, `${d.name}: ${a.via.slice(0, 2).join("; ") || "listed for this dish"}`);
  }
  return out;
}

export const normaliseForMatch = coreName;
export { matchText };
export { containsTerm };
