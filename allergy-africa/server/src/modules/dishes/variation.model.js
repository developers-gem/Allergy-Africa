import mongoose from "mongoose";
import { CONTENT_SOURCES, editorialFields } from "../content/verification.js";
import { ingredientLinkSchema } from "./dish.model.js";

const { ObjectId } = mongoose.Schema.Types;

/**
 * A common way a dish is made differently (by region, household or occasion). Ingredients a
 * variation adds feed into the dish's allergen summary as "may contain", so nobody is told a dish
 * is free of an allergen that a common version contains.
 */
const variationSchema = new mongoose.Schema(
  {
    dish: { type: ObjectId, ref: "Dish", required: true, index: true },
    slug: { type: String, required: true, lowercase: true, maxlength: 80 },
    name: { type: String, required: true, trim: true, maxlength: 160 },
    description: { type: String, trim: true, maxlength: 4000, default: "" },
    countries: [{ type: String, uppercase: true, maxlength: 2 }],
    regions: [{ type: String }],
    addedIngredients: { type: [ingredientLinkSchema], default: [] },
    removedIngredients: [{ type: ObjectId, ref: "Ingredient" }],
    source: { type: String, enum: CONTENT_SOURCES, default: "editor" },
    sourceNote: { type: String, maxlength: 500, default: "" },
    ...editorialFields(),
  },
  { timestamps: true },
);
variationSchema.index({ dish: 1, slug: 1 }, { unique: true });
variationSchema.index({ "addedIngredients.ingredient": 1 });

export const RecipeVariation = mongoose.models.RecipeVariation ?? mongoose.model("RecipeVariation", variationSchema);
