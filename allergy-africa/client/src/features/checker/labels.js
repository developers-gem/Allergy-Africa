/** Labels shared by the checker, history and admin pages. */

export const MODES = {
  dish_name: {
    label: "Dish name",
    prompt: "Enter the name of an African dish",
    placeholder: "e.g. Egusi soup, Thieboudienne, Doro wat, Mandazi…",
    rows: 2,
    examples: ["Egusi soup", "Ceebu jën", "Bobotie"],
  },
  meal_description: {
    label: "Homemade meal",
    prompt: "Describe the meal and what went into it",
    placeholder: "e.g. Jollof rice my aunt made with chicken, Maggi cubes and fried plantain…",
    rows: 4,
    examples: [
      "Jollof rice with chicken, Maggi cubes and fried plantain in groundnut oil",
      "Okra soup with periwinkle, stockfish and crayfish, served with eba",
    ],
  },
  ingredient_list: {
    label: "Ingredient list",
    prompt: "Paste a restaurant or packet ingredient list",
    placeholder:
      "e.g. Chicken, rice, onions, tomato paste, seasoning (contains wheat, soy), groundnut oil…",
    rows: 5,
    examples: ["Wheat flour, sugar, margarine, milk powder, eggs, nutmeg, yeast, vegetable oil"],
  },
  local_language: {
    label: "Local language",
    prompt: "Write dish or ingredient names in any African language",
    placeholder:
      "e.g. Ofe ogbono with okporoko and ogiri · Tsire da yaji · Miyan ridi da dawadawa…",
    rows: 3,
    examples: [
      "Ofe ogbono with okporoko and ogiri",
      "Tsire da yaji, da kuli-kuli",
      "Ọbẹ̀ ẹ̀gúsí pẹ̀lú iru",
    ],
  },
};

export const SOURCE_LABELS = {
  user_input: "From what you wrote",
  database: "Allergy Africa database",
  inference: "AI inference, not verified",
};

export const FEEDBACK_ISSUES = {
  missed_allergen: "It missed an allergen",
  wrong_allergen: "It listed an allergen that isn't there",
  invented_ingredient: "It made up an ingredient",
  wrong_translation: "A local name or translation is wrong",
  unclear: "The answer was unclear",
  unsafe_advice: "The advice could be unsafe",
  other: "Something else",
};
