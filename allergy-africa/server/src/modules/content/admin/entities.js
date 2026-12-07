import { regionsFor } from "../../../config/africa.js";
import { ApiError } from "../../../lib/ApiError.js";
import { normalizeText, slugify } from "../../../lib/text.js";
import { Allergen } from "../../allergens/allergen.model.js";
import { EducationalArticle } from "../../articles/article.model.js";
import { buildArticleSearchText } from "../../articles/article.service.js";
import { RegionalCuisine } from "../../cuisines/cuisine.model.js";
import { Dish } from "../../dishes/dish.model.js";
import { RecipeVariation } from "../../dishes/variation.model.js";
import { Ingredient } from "../../ingredients/ingredient.model.js";
import { IngredientSynonym } from "../../ingredients/synonym.model.js";
import { DishTranslation } from "../../languages/dishTranslation.model.js";
import { syncTranslationsFromDish } from "../../languages/language.sync.js";
import { User } from "../../users/user.model.js";
import { VendorDish } from "../../vendors/vendor.model.js";
import { recomputeDishes, refreshIngredients } from "../recompute.js";

/**
 * Admin definition of each food-knowledge collection:
 *  refs        id paths in the input and the model they must exist in (checked before writing)
 *  populate    paths shown to editors as { id, label }
 *  prepare     derives stored fields (slug, normalised names, regions …) from validated input
 *  afterWrite  keeps computed data consistent (allergen summaries, search terms)
 *  blockers    references that prevent permanent deletion (archive instead)
 */
const label = "name title term slug";
const withRegions = (data) => ({ ...data, regions: regionsFor(data.countries, data.regions) });
const slugFrom = (data, field) => ({ ...data, slug: data.slug || slugify(data[field]) });

export const ENTITIES = {
  dishes: {
    label: "Dish",
    model: Dish,
    titleField: "name",
    search: ["name", "slug", "originLabel", "localNames.text"],
    listSelect: "slug name originLabel countries status verification allergenReview updatedAt images",
    refs: [
      ["cuisines", RegionalCuisine],
      ["ingredients.ingredient", Ingredient],
      ["hiddenIngredients.ingredient", Ingredient],
      ["crossContamination.allergens", Allergen],
      ["declaredAllergens.allergen", Allergen],
    ],
    populate: ["cuisines", "ingredients.ingredient", "hiddenIngredients.ingredient", "crossContamination.allergens", "declaredAllergens.allergen", "allergenSummary.allergen", "allergenReview.allergen"],
    prepare: (data) => withRegions(slugFrom(data, "name")),
    afterWrite: async (doc, previous, actor) => {
      // Language-tagged local names are DishTranslation records (reviewed in the language hub).
      await syncTranslationsFromDish(doc, previous, actor);
      await recomputeDishes({ _id: doc._id });
      // New disagreements between declared allergens and ingredient data always need an expert.
      await Dish.updateOne(
        { _id: doc._id, "allergenReview.0": { $exists: true }, "verification.status": { $in: ["unverified", "verified"] } },
        { $set: { "verification.status": "needs_review" } },
        { timestamps: false },
      );
    },
    afterDelete: async (doc, ctx) => {
      await RecipeVariation.deleteMany({ dish: doc._id });
      await DishTranslation.deleteMany({ dish: doc._id });
      await EducationalArticle.updateMany({ dishes: doc._id }, { $pull: { dishes: doc._id } });
      for (const image of doc.images ?? []) if (image.key) await ctx.storage?.remove(image.key).catch((err) => ctx.logger?.warn({ err }, "Could not delete dish image"));
    },
  },
  ingredients: {
    label: "Ingredient",
    model: Ingredient,
    titleField: "name",
    search: ["name", "slug", "searchTerms"],
    listSelect: "slug name category allergens status verification updatedAt",
    refs: [["allergens.allergen", Allergen]],
    populate: ["allergens.allergen"],
    prepare: (data) => ({ ...slugFrom(data, "name"), normalizedName: normalizeText(data.name) }),
    afterWrite: (doc) => refreshIngredients([doc._id]),
    blockers: (doc) => [
      ["dishes", Dish, { $or: [{ "ingredients.ingredient": doc._id }, { "hiddenIngredients.ingredient": doc._id }] }],
      ["recipe variations", RecipeVariation, { $or: [{ "addedIngredients.ingredient": doc._id }, { removedIngredients: doc._id }] }],
    ],
    afterDelete: async (doc) => {
      await IngredientSynonym.deleteMany({ ingredient: doc._id });
      await EducationalArticle.updateMany({ ingredients: doc._id }, { $pull: { ingredients: doc._id } });
    },
  },
  synonyms: {
    label: "Ingredient synonym",
    model: IngredientSynonym,
    titleField: "term",
    search: ["term", "normalized"],
    listSelect: "ingredient term kind language status verification updatedAt",
    listFilters: ({ ingredient }) => (ingredient ? { ingredient } : {}),
    refs: [["ingredient", Ingredient]],
    populate: ["ingredient"],
    prepare: (data) => withRegions({ ...data, normalized: normalizeText(data.term) }),
    afterWrite: (doc, previous) => refreshIngredients([...new Set([String(doc.ingredient), previous ? String(previous.ingredient) : null].filter(Boolean))]),
    afterDelete: (doc) => refreshIngredients([doc.ingredient]),
  },
  allergens: {
    label: "Allergen",
    model: Allergen,
    titleField: "name",
    search: ["name", "slug", "labelTerms", "aliases.text"],
    listSelect: "slug name order status verification updatedAt",
    defaultSort: { order: 1, name: 1 },
    refs: [],
    populate: [],
    prepare: (data) => slugFrom(data, "name"),
    afterWrite: (doc) => recomputeDishes({ "allergenSummary.allergen": doc._id }),
    blockers: (doc) => [
      ["ingredients", Ingredient, { "allergens.allergen": doc._id }],
      ["dishes", Dish, { $or: [{ "allergenSummary.allergen": doc._id }, { "declaredAllergens.allergen": doc._id }, { "crossContamination.allergens": doc._id }] }],
      ["cuisines", RegionalCuisine, { "allergenNotes.allergen": doc._id }],
      ["articles", EducationalArticle, { allergens: doc._id }],
      ["vendor dishes", VendorDish, { "allergens.allergen": doc._id }],
      ["user allergen profiles", User, { allergenProfile: doc.slug }],
    ],
  },
  variations: {
    label: "Recipe variation",
    model: RecipeVariation,
    titleField: "name",
    search: ["name", "slug"],
    listSelect: "dish slug name source status verification updatedAt",
    listFilters: ({ dish }) => (dish ? { dish } : {}),
    refs: [
      ["dish", Dish],
      ["addedIngredients.ingredient", Ingredient],
      ["removedIngredients", Ingredient],
    ],
    populate: ["dish", "addedIngredients.ingredient", "removedIngredients"],
    prepare: (data) => withRegions(slugFrom(data, "name")),
    afterWrite: (doc, previous) => recomputeDishes({ _id: { $in: [doc.dish, previous?.dish].filter(Boolean) } }),
    afterDelete: (doc) => recomputeDishes({ _id: doc.dish }),
  },
  cuisines: {
    label: "Regional cuisine",
    model: RegionalCuisine,
    titleField: "name",
    search: ["name", "slug", "staples"],
    listSelect: "slug name regions status verification updatedAt",
    refs: [["allergenNotes.allergen", Allergen]],
    populate: ["allergenNotes.allergen"],
    prepare: (data) => withRegions(slugFrom(data, "name")),
    afterWrite: (doc) => recomputeDishes({ cuisines: doc._id }),
    blockers: (doc) => [["dishes", Dish, { cuisines: doc._id }]],
  },
  articles: {
    label: "Educational article",
    model: EducationalArticle,
    titleField: "title",
    search: ["title", "slug", "summary"],
    listSelect: "slug title category language status verification publishedAt updatedAt",
    defaultSort: { updatedAt: -1 },
    refs: [
      ["allergens", Allergen],
      ["dishes", Dish],
      ["ingredients", Ingredient],
    ],
    populate: ["allergens", "dishes", "ingredients"],
    prepare: (data) => ({ ...slugFrom(data, "title"), searchText: buildArticleSearchText(data) }),
  },
};

export const ENTITY_NAMES = Object.freeze(Object.keys(ENTITIES));
export const POPULATE_SELECT = label;

export function entity(name) {
  const def = ENTITIES[name];
  if (!def) throw ApiError.notFound("Content type");
  return def;
}
