import { ApiError } from "../../lib/ApiError.js";
import { paginate } from "../../lib/pagination.js";
import { escapeRegex, normalizeText } from "../../lib/text.js";
import { resolveAllergenSlugs } from "../allergens/allergen.lookup.js";
import { countryDto, regionDto } from "../content/dto.js";
import { toVerificationDto } from "../content/verification.js";
import { Dish } from "../dishes/dish.model.js";
import { RecipeVariation } from "../dishes/variation.model.js";
import { Language } from "../languages/language.model.js";
import { IngredientSynonym, SYNONYM_KINDS } from "./synonym.model.js";
import { Ingredient } from "./ingredient.model.js";

const PUBLISHED = { status: "published" };
export const ALLERGENS = { path: "allergens.allergen", select: "slug name order" };

export function toIngredientDto(i) {
  return {
    id: String(i._id),
    slug: i.slug,
    name: i.name,
    description: i.description ?? "",
    category: i.category,
    allergens: (i.allergens ?? []).filter((a) => a.allergen?.slug).map((a) => ({ slug: a.allergen.slug, name: a.allergen.name, relation: a.relation, note: a.note ?? "" })),
    labelWarning: i.labelWarning ?? "",
    verification: toVerificationDto(i.verification),
  };
}

export async function listIngredients({ q, allergen = [], category, page, limit, sort }) {
  const and = [PUBLISHED];
  if (q) and.push({ searchTerms: { $regex: escapeRegex(normalizeText(q)) } });
  if (category) and.push({ category });
  if (allergen.length) {
    const ids = (await resolveAllergenSlugs(allergen, { location: "query", path: "allergen" })).map((a) => a._id);
    and.push({ "allergens.allergen": { $in: ids } });
  }
  const { items, meta } = await paginate(Ingredient, { $and: and }, { page, limit, sort: { ...sort, _id: 1 }, select: "-searchTerms", populate: ALLERGENS });
  return { items: items.map(toIngredientDto), meta };
}

const synonymDto = (s, languageNames) => ({
  term: s.term,
  kind: s.kind,
  language: s.language ? { code: s.language, name: languageNames.get(s.language) ?? s.language } : null,
  countries: (s.countries ?? []).map(countryDto),
  regions: (s.regions ?? []).map(regionDto),
  notes: s.notes ?? "",
  verification: toVerificationDto(s.verification),
});

export async function getIngredient(slug) {
  const ingredient = await Ingredient.findOne({ slug, ...PUBLISHED }).select("-searchTerms").populate(ALLERGENS).lean();
  if (!ingredient) throw ApiError.notFound("Ingredient");
  const [synonyms, languages, dishes, variations] = await Promise.all([
    IngredientSynonym.find({ ingredient: ingredient._id, ...PUBLISHED }).sort({ kind: 1, term: 1 }).lean(),
    Language.find().select("code name").lean(),
    Dish.find({ ...PUBLISHED, $or: [{ "ingredients.ingredient": ingredient._id }, { "hiddenIngredients.ingredient": ingredient._id }] })
      .select("slug name originLabel ingredients hiddenIngredients")
      .sort({ name: 1 })
      .limit(100)
      .lean(),
    RecipeVariation.find({ ...PUBLISHED, "addedIngredients.ingredient": ingredient._id }).select("slug name dish").populate({ path: "dish", select: "slug name status" }).lean(),
  ]);
  const languageNames = new Map(languages.map((l) => [l.code, l.name]));
  const grouped = Object.fromEntries(SYNONYM_KINDS.map((k) => [k, []]));
  for (const s of synonyms) grouped[s.kind].push(synonymDto(s, languageNames));
  const id = String(ingredient._id);
  return {
    ...toIngredientDto(ingredient),
    commonUses: ingredient.commonUses ?? [],
    crossContactWarnings: ingredient.crossContactWarnings ?? [],
    synonyms: grouped,
    // Translation references: names of this ingredient in specific languages (local names and translations).
    translations: synonyms.filter((s) => s.language && ["local_name", "translation"].includes(s.kind)).map((s) => ({ language: s.language, languageName: languageNames.get(s.language) ?? s.language, text: s.term, kind: s.kind, status: s.verification?.status ?? "unverified" })),
    dishes: dishes.map((d) => {
      const link = d.ingredients.find((l) => String(l.ingredient) === id);
      return {
        slug: d.slug,
        name: d.name,
        originLabel: d.originLabel ?? "",
        asListed: link?.displayName ?? d.hiddenIngredients.find((h) => String(h.ingredient) === id)?.name ?? "",
        prevalence: link ? link.prevalence : "hidden",
      };
    }),
    variations: variations.filter((v) => v.dish?.status === "published").map((v) => ({ slug: v.slug, name: v.name, dish: { slug: v.dish.slug, name: v.dish.name } })),
  };
}
