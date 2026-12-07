import { AFRICAN_REGIONS, countryByCode } from "../../config/africa.js";
import { ApiError } from "../../lib/ApiError.js";
import { paginate } from "../../lib/pagination.js";
import { escapeRegex, normalizeText } from "../../lib/text.js";
import { resolveAllergenSlugs } from "../allergens/allergen.lookup.js";
import { compact, countryDto, regionDto } from "../content/dto.js";
import { toVerificationDto } from "../content/verification.js";
import { RegionalCuisine } from "../cuisines/cuisine.model.js";
import { Ingredient } from "../ingredients/ingredient.model.js";
import { Dish } from "./dish.model.js";
import { RecipeVariation } from "./variation.model.js";

const PUBLISHED = { status: "published" };
const ALLERGEN = { path: "allergens.allergen", select: "slug name" };
export const LIST_POPULATE = [
  { path: "allergenSummary.allergen", select: "slug name order" },
  { path: "ingredients.ingredient", select: "slug name labelWarning allergens status", populate: ALLERGEN },
  { path: "cuisines", select: "slug name status" },
];
const DETAIL_POPULATE = [
  ...LIST_POPULATE,
  { path: "hiddenIngredients.ingredient", select: "slug name status" },
  { path: "crossContamination.allergens", select: "slug name" },
  { path: "declaredAllergens.allergen", select: "slug name" },
  { path: "allergenReview.allergen", select: "slug name" },
];
export const LIST_FIELDS = "-searchText -originalRecord -allergenReview -crossContamination -preparationMethods -declaredAllergens -createdBy -updatedBy";

const published = (doc) => doc && doc.status === "published";
const ingredientLinkDto = (link) => {
  const ing = link.ingredient;
  return {
    name: link.displayName,
    slug: published(ing) ? ing.slug : null, // unpublished reference data is not linked publicly
    prevalence: link.prevalence,
    note: link.note ?? "",
    labelWarning: ing?.labelWarning ?? "",
    allergens: (ing?.allergens ?? [])
      .filter((a) => a.allergen?.slug)
      .map((a) => ({ slug: a.allergen.slug, name: a.allergen.name, relation: a.relation, note: a.note ?? "" })),
  };
};

/** Fields shown on dish cards and lists. */
export function toDishDto(d) {
  return {
    id: String(d._id),
    slug: d.slug,
    name: d.name,
    description: d.description,
    originLabel: d.originLabel ?? "",
    countries: (d.countries ?? []).map(countryDto),
    regions: (d.regions ?? []).map(regionDto),
    cuisines: compact((d.cuisines ?? []).filter(published)),
    localNames: d.localNames ?? [],
    hiddenIngredients: (d.hiddenIngredients ?? []).map((h) => ({
      name: h.name,
      note: h.note ?? "",
      ingredient: published(h.ingredient) ? { slug: h.ingredient.slug, name: h.ingredient.name } : null,
    })),
    allergens: (d.allergenSummary ?? [])
      .filter((s) => s.allergen?.slug)
      .sort((a, b) => (a.allergen.order ?? 0) - (b.allergen.order ?? 0))
      .map((s) => ({ slug: s.allergen.slug, name: s.allergen.name, level: s.level, sources: s.sources ?? [], via: s.via ?? [] })),
    ingredients: (d.ingredients ?? []).map(ingredientLinkDto),
    image: d.images?.[0] ? imageDto(d.images[0]) : null,
    verification: toVerificationDto(d.verification),
    updatedAt: d.updatedAt,
  };
}

const imageDto = (i) => ({ id: String(i._id), url: i.url, alt: i.alt, credit: i.credit ?? "", license: i.license ?? "", width: i.width ?? null, height: i.height ?? null });

function variationDto(v) {
  return {
    id: String(v._id),
    slug: v.slug,
    name: v.name,
    description: v.description,
    countries: (v.countries ?? []).map(countryDto),
    regions: (v.regions ?? []).map(regionDto),
    addedIngredients: (v.addedIngredients ?? []).map(ingredientLinkDto),
    removedIngredients: (v.removedIngredients ?? []).filter((i) => i?.name).map((i) => ({ slug: published(i) ? i.slug : null, name: i.name })),
    source: v.source,
    sourceNote: v.sourceNote ?? "",
    verification: toVerificationDto(v.verification),
  };
}

/** Full dish page: everything on the card plus variations, preparation, cross-contact, review notes and related dishes. */
export function toDishDetailDto(d, { variations = [], related = [] } = {}) {
  return {
    ...toDishDto(d),
    images: (d.images ?? []).map(imageDto),
    preparationMethods: (d.preparationMethods ?? []).map((p) => ({ method: p.method, description: p.description ?? "", source: p.source })),
    crossContamination: (d.crossContamination ?? []).map((c) => ({
      note: c.note,
      allergens: (c.allergens ?? []).filter((a) => a?.slug).map((a) => ({ slug: a.slug, name: a.name })),
      source: c.source,
    })),
    declaredAllergens: (d.declaredAllergens ?? [])
      .filter((x) => x.allergen?.slug)
      .map((x) => ({ slug: x.allergen.slug, name: x.allergen.name, level: x.level, source: x.source, note: x.note ?? "" })),
    allergenReview: (d.allergenReview ?? []).filter((r) => r.allergen?.slug).map((r) => ({ slug: r.allergen.slug, name: r.allergen.name, issue: r.issue, message: r.message })),
    originalListing: d.originalRecord
      ? { source: d.originalRecord.source, region: d.originalRecord.region, allergens: d.originalRecord.allergens ?? [], hidden: d.originalRecord.hidden ?? [] }
      : null,
    variations: variations.map(variationDto),
    related,
  };
}

async function idsForSlugs(model, slugs, path) {
  if (!slugs.length) return [];
  const found = await model.find({ slug: { $in: slugs }, status: "published" }).select("_id slug").lean();
  const missing = slugs.filter((s) => !found.some((f) => f.slug === s));
  if (missing.length) throw ApiError.validation(missing.map((s) => ({ location: "query", path, message: `Unknown ${path} "${s}"` })));
  return found.map((f) => f._id);
}

export async function listDishes({ q, country, region, cuisine, ingredient, exclude = [], contains = [], verification, page, limit, sort }) {
  const and = [PUBLISHED];
  if (q) and.push({ searchText: { $regex: escapeRegex(normalizeText(q)) } });
  if (country?.length) and.push({ countries: { $in: country } });
  if (region?.length) and.push({ regions: { $in: region } });
  if (cuisine?.length) and.push({ cuisines: { $in: await idsForSlugs(RegionalCuisine, cuisine, "cuisine") } });
  if (ingredient) {
    const [id] = await idsForSlugs(Ingredient, [ingredient], "ingredient");
    and.push({ $or: [{ "ingredients.ingredient": id }, { "hiddenIngredients.ingredient": id }] });
  }
  // Exclusion is deliberately broad: a dish is hidden if the allergen appears at ANY level from ANY source
  // (declared, ingredient, hidden ingredient, variation or cross-contact).
  if (exclude.length) and.push({ "allergenSummary.allergen": { $nin: (await resolveAllergenSlugs(exclude, { location: "query", path: "exclude" })).map((a) => a._id) } });
  if (contains.length) and.push({ "allergenSummary.allergen": { $in: (await resolveAllergenSlugs(contains, { location: "query", path: "contains" })).map((a) => a._id) } });
  if (verification) and.push({ "verification.status": verification });
  const { items, meta } = await paginate(Dish, { $and: and }, { page, limit, sort: { ...sort, _id: 1 }, select: LIST_FIELDS, populate: LIST_POPULATE });
  return { items: items.map(toDishDto), meta };
}

/**
 * Dishes most like this one: shared ingredients (2 points each), countries (3), cuisines (1).
 * Candidates come from indexed fields, so this stays cheap as the catalogue grows.
 */
export async function relatedDishes(dish, max = 6) {
  const ingredientIds = (dish.ingredients ?? []).map((l) => l.ingredient?._id ?? l.ingredient);
  const cuisineIds = (dish.cuisines ?? []).map((c) => c?._id ?? c);
  const or = [{ "ingredients.ingredient": { $in: ingredientIds } }, { countries: { $in: dish.countries ?? [] } }, { cuisines: { $in: cuisineIds } }];
  const candidates = await Dish.find({ ...PUBLISHED, _id: { $ne: dish._id }, $or: or })
    .select("slug name originLabel countries cuisines ingredients.ingredient allergenSummary images")
    .populate({ path: "allergenSummary.allergen", select: "slug name order" })
    .limit(200)
    .lean();
  const mine = { ing: new Set(ingredientIds.map(String)), countries: new Set(dish.countries ?? []), cuisines: new Set(cuisineIds.map(String)) };
  return candidates
    .map((c) => {
      const shared = {
        ingredients: (c.ingredients ?? []).filter((l) => mine.ing.has(String(l.ingredient))).length,
        countries: (c.countries ?? []).filter((x) => mine.countries.has(x)),
        cuisines: (c.cuisines ?? []).filter((x) => mine.cuisines.has(String(x))).length,
      };
      const score = shared.ingredients * 2 + shared.countries.length * 3 + shared.cuisines;
      const reasons = [];
      if (shared.countries.length) reasons.push(`Also from ${shared.countries.map((x) => countryByCode(x)?.name ?? x).join(", ")}`);
      if (shared.ingredients) reasons.push(`${shared.ingredients} shared ingredient${shared.ingredients > 1 ? "s" : ""}`);
      if (shared.cuisines && !reasons.length) reasons.push("Same cuisine");
      return { c, score, reasons };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score || a.c.name.localeCompare(b.c.name))
    .slice(0, max)
    .map(({ c, reasons }) => ({
      slug: c.slug,
      name: c.name,
      originLabel: c.originLabel ?? "",
      reason: reasons.join(" · "),
      image: c.images?.[0] ? imageDto(c.images[0]) : null,
      allergens: (c.allergenSummary ?? []).filter((s) => s.allergen?.slug).map((s) => ({ slug: s.allergen.slug, name: s.allergen.name, level: s.level })),
    }));
}

export async function getDish(slug) {
  const dish = await Dish.findOne({ slug, ...PUBLISHED }).select("-searchText").populate(DETAIL_POPULATE).lean();
  if (!dish) throw ApiError.notFound("Dish");
  const [variations, related] = await Promise.all([
    RecipeVariation.find({ dish: dish._id, ...PUBLISHED })
      .sort({ name: 1 })
      .populate([{ path: "addedIngredients.ingredient", select: "slug name labelWarning allergens status", populate: ALLERGEN }, { path: "removedIngredients", select: "slug name status" }])
      .lean(),
    relatedDishes(dish),
  ]);
  return toDishDetailDto(dish, { variations, related });
}

/** Countries, regions and cuisines that have published dishes, with counts (for filters). */
export async function dishFacets() {
  const [facet] = await Dish.aggregate([
    { $match: PUBLISHED },
    {
      $facet: {
        countries: [{ $unwind: "$countries" }, { $group: { _id: "$countries", count: { $sum: 1 } } }],
        regions: [{ $unwind: "$regions" }, { $group: { _id: "$regions", count: { $sum: 1 } } }],
        cuisines: [{ $unwind: "$cuisines" }, { $group: { _id: "$cuisines", count: { $sum: 1 } } }],
        total: [{ $count: "n" }],
      },
    },
  ]);
  const regionCounts = new Map(facet.regions.map((r) => [r._id, r.count]));
  const cuisines = await RegionalCuisine.find({ _id: { $in: facet.cuisines.map((c) => c._id) }, ...PUBLISHED }).select("slug name").lean();
  const cuisineCounts = new Map(facet.cuisines.map((c) => [String(c._id), c.count]));
  return {
    total: facet.total[0]?.n ?? 0,
    regions: AFRICAN_REGIONS.map((r) => ({ code: r.code, name: r.name, count: regionCounts.get(r.code) ?? 0 })),
    countries: facet.countries
      .map((c) => ({ ...countryDto(c._id), count: c.count }))
      .sort((a, b) => a.name.localeCompare(b.name)),
    cuisines: cuisines.map((c) => ({ slug: c.slug, name: c.name, count: cuisineCounts.get(String(c._id)) ?? 0 })).sort((a, b) => a.name.localeCompare(b.name)),
  };
}

