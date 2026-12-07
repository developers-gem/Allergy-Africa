import { normalizeText } from "../../lib/text.js";
import { Allergen } from "../allergens/allergen.model.js";
import { RegionalCuisine } from "../cuisines/cuisine.model.js";
import { buildDishSearchText, computeDishAllergens } from "../dishes/dish.allergens.js";
import { Dish } from "../dishes/dish.model.js";
import { RecipeVariation } from "../dishes/variation.model.js";
import { IngredientSynonym } from "../ingredients/synonym.model.js";
import { Ingredient } from "../ingredients/ingredient.model.js";

const coreName = (name) => normalizeText(String(name).replace(/\(.*?\)/g, " "));
const BATCH = 500;

/**
 * Rebuilds Ingredient.searchTerms from the ingredient's name and its published synonyms.
 * @returns the ingredient ids processed
 */
export async function rebuildIngredientSearchTerms(filter = {}) {
  const ingredients = await Ingredient.find(filter).select("name").lean();
  if (!ingredients.length) return [];
  const ids = ingredients.map((i) => i._id);
  const synonyms = await IngredientSynonym.find({ ingredient: { $in: ids }, status: "published", "review.status": { $ne: "rejected" } }).select("ingredient normalized").lean();
  const byIngredient = new Map();
  for (const s of synonyms) {
    const key = String(s.ingredient);
    byIngredient.set(key, [...(byIngredient.get(key) ?? []), s.normalized]);
  }
  await Ingredient.bulkWrite(
    ingredients.map((i) => ({
      updateOne: {
        filter: { _id: i._id },
        update: { $set: { searchTerms: [...new Set([normalizeText(i.name), coreName(i.name), ...(byIngredient.get(String(i._id)) ?? [])])].filter(Boolean) } },
        timestamps: false,
      },
    })),
  );
  return ids;
}

/** Dishes affected by a change to these ingredients (directly, as hidden ingredients or via variations). */
export async function dishFilterForIngredients(ingredientIds) {
  const variationDishes = await RecipeVariation.find({ "addedIngredients.ingredient": { $in: ingredientIds } }).distinct("dish");
  return { $or: [{ "ingredients.ingredient": { $in: ingredientIds } }, { "hiddenIngredients.ingredient": { $in: ingredientIds } }, { _id: { $in: variationDishes } }] };
}

/**
 * Recomputes allergenSummary, allergenReview and searchText for the matching dishes. Called after any
 * change to a dish, its variations, its ingredients, their synonyms or a cuisine name.
 * Every non-archived variation counts (including drafts): an unpublished variation can only add
 * "may contain" warnings, never remove one.
 * @returns number of dishes updated
 */
export async function recomputeDishes(filter = {}) {
  let updated = 0;
  let lastId = null;
  const allergenNames = new Map((await Allergen.find().select("name").lean()).map((a) => [String(a._id), a.name]));
  for (;;) {
    const page = await Dish.find(lastId ? { $and: [filter, { _id: { $gt: lastId } }] } : filter)
      .sort({ _id: 1 })
      .limit(BATCH)
      .select("name originLabel description localNames ingredients hiddenIngredients crossContamination declaredAllergens allergenDeclarationRecorded cuisines")
      .lean();
    if (!page.length) break;
    lastId = page.at(-1)._id;

    const dishIds = page.map((d) => d._id);
    const variations = await RecipeVariation.find({ dish: { $in: dishIds }, status: { $ne: "archived" } }).select("dish name addedIngredients").lean();
    const ingredientIds = new Set();
    for (const d of page) {
      for (const l of d.ingredients ?? []) ingredientIds.add(String(l.ingredient));
      for (const h of d.hiddenIngredients ?? []) if (h.ingredient) ingredientIds.add(String(h.ingredient));
    }
    for (const v of variations) for (const l of v.addedIngredients ?? []) ingredientIds.add(String(l.ingredient));
    const ingredients = await Ingredient.find({ _id: { $in: [...ingredientIds] } }).select("allergens searchTerms").lean();
    const ingredientsById = new Map(ingredients.map((i) => [String(i._id), i]));
    const cuisineIds = [...new Set(page.flatMap((d) => (d.cuisines ?? []).map(String)))];
    const cuisineNames = new Map((await RegionalCuisine.find({ _id: { $in: cuisineIds } }).select("name").lean()).map((c) => [String(c._id), c.name]));

    const ops = page.map((d) => {
      const own = variations.filter((v) => String(v.dish) === String(d._id));
      const { summary, review } = computeDishAllergens(d, own, ingredientsById, allergenNames);
      const ingredientTerms = (d.ingredients ?? []).flatMap((l) => ingredientsById.get(String(l.ingredient))?.searchTerms ?? []);
      const searchText = buildDishSearchText(d, {
        ingredientTerms,
        cuisineNames: (d.cuisines ?? []).map((c) => cuisineNames.get(String(c))).filter(Boolean),
        variationNames: own.map((v) => v.name),
      });
      return { updateOne: { filter: { _id: d._id }, update: { $set: { allergenSummary: summary, allergenReview: review, searchText } }, timestamps: false } };
    });
    await Dish.bulkWrite(ops);
    updated += ops.length;
  }
  return updated;
}

/** After ingredients (or their synonyms) change: refresh their search terms and every affected dish. */
export async function refreshIngredients(ingredientIds) {
  if (!ingredientIds.length) return 0;
  await rebuildIngredientSearchTerms({ _id: { $in: ingredientIds } });
  return recomputeDishes(await dishFilterForIngredients(ingredientIds));
}
