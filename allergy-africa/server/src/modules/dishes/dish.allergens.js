import { normalizeText } from "../../lib/text.js";
import { DEFINITE_RELATIONS } from "../ingredients/ingredient.model.js";

const RANK = { may_contain: 0, contains: 1 };
const label = (level) => (level === "contains" ? "contains" : "may contain");

/**
 * Works out a dish's allergen summary from everything known about it. Nothing is ever dropped:
 * the summary is the union of
 *  - declared allergens (e.g. the original prototype card), at their declared level;
 *  - ingredient links: "contains" only when an always-present ingredient definitely contains it
 *    (contains / derived_from), otherwise "may contain" (cross_reactive links are not counted);
 *  - linked hidden ingredients, common recipe variations and cross-contact notes: "may contain".
 * The strongest level wins.
 *
 * It also returns `review`: places where the declared allergens and the ingredient data disagree.
 * These are not resolved automatically; an expert must decide.
 *
 * @param {object} dish  ingredients, hiddenIngredients, crossContamination, declaredAllergens, allergenDeclarationRecorded
 * @param {object[]} variations  RecipeVariation-like objects with addedIngredients
 * @param {Map<string, {allergens: {allergen: any, relation: string}[]}>} ingredientsById
 * @param {Map<string, string>} [allergenNames] id → name, for review messages
 */
export function computeDishAllergens(dish, variations, ingredientsById, allergenNames = new Map()) {
  const byAllergen = new Map();
  const derived = new Map(); // allergen → strongest level implied by ingredient data alone
  const add = (allergen, level, source, via) => {
    const key = String(allergen);
    const entry = byAllergen.get(key) ?? { allergen, level, sources: [], via: [] };
    if (RANK[level] > RANK[entry.level]) entry.level = level;
    if (!entry.sources.includes(source)) entry.sources.push(source);
    if (via && !entry.via.includes(via)) entry.via.push(via);
    byAllergen.set(key, entry);
  };
  const ingredient = (id) => {
    const found = ingredientsById.get(String(id));
    if (!found) throw new Error(`Ingredient ${id} not found while computing allergens`);
    return found;
  };
  const fromIngredient = (id, { always, source, via }) => {
    for (const { allergen, relation } of ingredient(id).allergens ?? []) {
      // Cross-reactivity is information about people, not about what is in the food: it is shown on the
      // ingredient but never reported as the dish containing that allergen.
      if (relation === "cross_reactive") continue;
      const level = always && DEFINITE_RELATIONS.includes(relation) ? "contains" : "may_contain";
      add(allergen, level, source, via);
      const key = String(allergen);
      const previous = derived.get(key);
      if (!previous || RANK[level] > RANK[previous]) derived.set(key, level);
    }
  };

  for (const link of dish.ingredients ?? []) {
    fromIngredient(link.ingredient, { always: link.prevalence === "always", source: "ingredient", via: link.displayName });
  }
  for (const hidden of dish.hiddenIngredients ?? []) {
    if (hidden.ingredient) fromIngredient(hidden.ingredient, { always: false, source: "hidden_ingredient", via: hidden.name });
  }
  for (const v of variations ?? []) {
    for (const link of v.addedIngredients ?? []) {
      fromIngredient(link.ingredient, { always: false, source: "variation", via: `${link.displayName} (${v.name})` });
    }
  }
  for (const cc of dish.crossContamination ?? []) {
    for (const allergen of cc.allergens ?? []) add(allergen, "may_contain", "cross_contact", `Cross-contact: ${cc.note.slice(0, 80)}`);
  }
  for (const d of dish.declaredAllergens ?? []) {
    add(d.allergen, d.level, "declared", d.source === "original_listing" ? "Original listing" : "Declared by an editor");
  }

  const review = [];
  if (dish.allergenDeclarationRecorded || (dish.declaredAllergens ?? []).length) {
    const declared = new Map((dish.declaredAllergens ?? []).map((d) => [String(d.allergen), d.level]));
    const name = (key) => allergenNames.get(key) ?? "This allergen";
    for (const [key, level] of derived) {
      if (!declared.has(key)) {
        review.push({ allergen: byAllergen.get(key).allergen, issue: "not_declared", message: `${name(key)} is implied by the ingredient data (${label(level)}) but is not in the declared allergens.` });
      } else if (declared.get(key) !== level) {
        review.push({ allergen: byAllergen.get(key).allergen, issue: "level_differs", message: `${name(key)} is declared as "${label(declared.get(key))}" but the ingredient data implies "${label(level)}".` });
      }
    }
    for (const [key] of declared) {
      if (!derived.has(key)) {
        review.push({ allergen: byAllergen.get(key).allergen, issue: "not_explained_by_ingredients", message: `${name(key)} is declared but no listed ingredient accounts for it.` });
      }
    }
  }
  return { summary: [...byAllergen.values()], review };
}

/** Normalised text searched by GET /dishes?q= (names, local names, places, ingredients and their synonyms). */
export function buildDishSearchText(dish, { ingredientTerms = [], cuisineNames = [], variationNames = [] } = {}) {
  return normalizeText(
    [
      dish.name,
      dish.originLabel,
      dish.description,
      ...(dish.localNames ?? []).map((l) => l.text),
      ...(dish.hiddenIngredients ?? []).map((h) => h.name),
      ...(dish.ingredients ?? []).map((i) => i.displayName),
      ...ingredientTerms,
      ...cuisineNames,
      ...variationNames,
    ].join(" "),
  );
}
