import { ApiError } from "../../lib/ApiError.js";
import { EducationalArticle } from "../articles/article.model.js";
import { Dish } from "../dishes/dish.model.js";
import { Ingredient } from "../ingredients/ingredient.model.js";
import { Allergen, toAllergenDto } from "./allergen.model.js";

export { resolveAllergenSlugs } from "./allergen.lookup.js";

export async function listAllergens() {
  const items = await Allergen.find({ status: "published" }).sort({ order: 1, name: 1 }).lean();
  return items.map(toAllergenDto);
}

/** Allergen explanation with the reference data that links to it. */
export async function getAllergen(slug) {
  const a = await Allergen.findOne({ slug, status: "published" }).lean();
  if (!a) throw ApiError.notFound("Allergen");
  const dishFilter = { status: "published", "allergenSummary.allergen": a._id };
  const [ingredients, dishes, dishCount, articles] = await Promise.all([
    Ingredient.find({ status: "published", "allergens.allergen": a._id }).select("slug name allergens").sort({ name: 1 }).limit(200).lean(),
    Dish.find(dishFilter).select("slug name originLabel allergenSummary").sort({ name: 1 }).limit(24).lean(),
    Dish.countDocuments(dishFilter),
    EducationalArticle.find({ status: "published", allergens: a._id }).select("slug title summary").sort({ publishedAt: -1 }).limit(10).lean(),
  ]);
  const id = String(a._id);
  return {
    ...toAllergenDto(a),
    ingredients: ingredients.map((i) => {
      const link = i.allergens.find((x) => String(x.allergen) === id);
      return { slug: i.slug, name: i.name, relation: link?.relation, note: link?.note ?? "" };
    }),
    dishes: dishes.map((d) => {
      const s = d.allergenSummary.find((x) => String(x.allergen) === id);
      return { slug: d.slug, name: d.name, originLabel: d.originLabel ?? "", level: s?.level, via: s?.via ?? [] };
    }),
    dishCount,
    articles: articles.map((x) => ({ slug: x.slug, title: x.title, summary: x.summary })),
  };
}
