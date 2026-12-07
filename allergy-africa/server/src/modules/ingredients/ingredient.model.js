import mongoose from "mongoose";
import { editorialFields } from "../content/verification.js";

const { ObjectId } = mongoose.Schema.Types;

export const INGREDIENT_CATEGORIES = Object.freeze([
  "grain_flour", "legume", "nut_seed", "fish", "shellfish", "meat", "egg", "dairy", "vegetable", "fruit",
  "spice_herb", "seasoning", "oil_fat", "fermented", "composite", "other",
]);

/**
 * How an ingredient relates to an allergen.
 *  contains       always contains it (crayfish → shellfish)
 *  derived_from   made from it (ghee → milk); treated like contains
 *  may_contain    depends on brand or recipe (seasoning cubes → soy, wheat)
 *  cross_reactive not the allergen, but some allergic people also react to it; shown as a note, never
 *                 reported as the dish containing the allergen
 */
export const ALLERGEN_RELATIONS = Object.freeze(["contains", "derived_from", "may_contain", "cross_reactive"]);
export const DEFINITE_RELATIONS = Object.freeze(["contains", "derived_from"]);

const ingredientSchema = new mongoose.Schema(
  {
    slug: { type: String, required: true, unique: true, lowercase: true, maxlength: 80 },
    name: { type: String, required: true, trim: true, maxlength: 120 },
    normalizedName: { type: String, required: true, index: true },
    description: { type: String, trim: true, maxlength: 4000, default: "" },
    category: { type: String, enum: INGREDIENT_CATEGORIES, default: "other", index: true },
    allergens: [
      {
        _id: false,
        allergen: { type: ObjectId, ref: "Allergen", required: true },
        relation: { type: String, enum: ALLERGEN_RELATIONS, default: "contains" },
        note: { type: String, maxlength: 500, default: "" },
      },
    ],
    commonUses: [{ type: String, trim: true, maxlength: 300 }],
    crossContactWarnings: [{ type: String, trim: true, maxlength: 500 }],
    labelWarning: { type: String, maxlength: 300, default: "" },
    // Denormalised from IngredientSynonym (normalised terms) for search and AI grounding. Rebuilt on every synonym change.
    searchTerms: [{ type: String }],
    ...editorialFields(),
  },
  { timestamps: true },
);
ingredientSchema.index({ searchTerms: 1 });
ingredientSchema.index({ "allergens.allergen": 1 });
ingredientSchema.index({ status: 1, name: 1 });

export const Ingredient = mongoose.models.Ingredient ?? mongoose.model("Ingredient", ingredientSchema);
