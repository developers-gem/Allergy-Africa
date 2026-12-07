import mongoose from "mongoose";
import { CONTENT_SOURCES, editorialFields } from "../content/verification.js";

const { ObjectId } = mongoose.Schema.Types;

export const PREPARATION_METHODS = Object.freeze([
  "boiled", "simmered", "stewed", "steamed", "fried", "deep_fried", "pan_fried", "grilled", "roasted",
  "baked", "smoked", "fermented", "pounded", "ground", "raw", "other",
]);

const localNameSchema = new mongoose.Schema(
  {
    text: { type: String, required: true, maxlength: 160 },
    language: { type: String, default: null }, // BCP-47 code when known (yo, ha …)
    label: { type: String, default: null }, // original qualifier, e.g. "Bambara", "Ghana"
  },
  { _id: false },
);

export const ingredientLinkSchema = new mongoose.Schema(
  {
    ingredient: { type: ObjectId, ref: "Ingredient", required: true },
    displayName: { type: String, required: true, maxlength: 160 },
    prevalence: { type: String, enum: ["always", "sometimes"], default: "always" },
    note: { type: String, maxlength: 500, default: "" },
  },
  { _id: false },
);

const imageSchema = new mongoose.Schema({
  url: { type: String, required: true, maxlength: 500 },
  key: { type: String, maxlength: 300, default: null },
  alt: { type: String, required: true, maxlength: 300 },
  credit: { type: String, maxlength: 200, default: "" },
  license: { type: String, maxlength: 120, default: "" },
  width: { type: Number, default: null },
  height: { type: Number, default: null },
});

const dishSchema = new mongoose.Schema(
  {
    slug: { type: String, required: true, unique: true, lowercase: true, maxlength: 80 },
    name: { type: String, required: true, trim: true, maxlength: 120 },
    localNames: { type: [localNameSchema], default: [] },
    // The place as the original source wrote it ("Senegal / Mali", "Pan-African"); kept verbatim.
    originLabel: { type: String, trim: true, maxlength: 120, default: "" },
    countries: [{ type: String, uppercase: true, maxlength: 2 }],
    regions: [{ type: String }], // explicit regions plus the regions of `countries`
    cuisines: [{ type: ObjectId, ref: "RegionalCuisine" }],
    description: { type: String, trim: true, maxlength: 4000, default: "" },
    ingredients: { type: [ingredientLinkSchema], default: [] },
    // Ingredients a diner would not expect from the dish's name. `ingredient` links reference data when known.
    hiddenIngredients: [
      {
        _id: false,
        name: { type: String, required: true, maxlength: 300 },
        ingredient: { type: ObjectId, ref: "Ingredient", default: null },
        note: { type: String, maxlength: 500, default: "" },
        source: { type: String, enum: CONTENT_SOURCES, default: "editor" },
      },
    ],
    crossContamination: [
      {
        _id: false,
        note: { type: String, required: true, maxlength: 1000 },
        allergens: [{ type: ObjectId, ref: "Allergen" }],
        source: { type: String, enum: CONTENT_SOURCES, default: "editor" },
      },
    ],
    preparationMethods: [
      {
        _id: false,
        method: { type: String, enum: PREPARATION_METHODS, required: true },
        description: { type: String, maxlength: 1000, default: "" },
        source: { type: String, enum: CONTENT_SOURCES, default: "editor" },
      },
    ],
    // Allergens stated by a source for the dish as a whole. The prototype's dish-card allergens are kept
    // here with source "original_listing" so the original classification is never lost.
    declaredAllergens: [
      {
        _id: false,
        allergen: { type: ObjectId, ref: "Allergen", required: true },
        level: { type: String, enum: ["contains", "may_contain"], default: "contains" },
        source: { type: String, enum: CONTENT_SOURCES, default: "editor" },
        note: { type: String, maxlength: 500, default: "" },
      },
    ],
    // True when declaredAllergens is an explicit statement (even an empty one, e.g. the prototype's
    // "no major allergens" card), so differences from the ingredient data are flagged for review.
    allergenDeclarationRecorded: { type: Boolean, default: false },
    images: { type: [imageSchema], default: [] },
    // Verbatim snapshot of the record this dish was migrated from. Read-only: no API writes it.
    originalRecord: { type: mongoose.Schema.Types.Mixed, default: null },

    // ── Computed by dish.allergens.js on every change; never edited directly ──
    allergenSummary: [
      {
        _id: false,
        allergen: { type: ObjectId, ref: "Allergen", required: true },
        level: { type: String, enum: ["contains", "may_contain"], required: true },
        sources: [{ type: String, enum: ["declared", "ingredient", "hidden_ingredient", "variation", "cross_contact"] }],
        via: [{ type: String }],
      },
    ],
    // Differences between declared allergens and what the ingredient data implies: each needs an expert.
    allergenReview: [
      {
        _id: false,
        allergen: { type: ObjectId, ref: "Allergen", required: true },
        issue: { type: String, enum: ["not_declared", "not_explained_by_ingredients", "level_differs"], required: true },
        message: { type: String, maxlength: 500 },
      },
    ],
    searchText: { type: String, default: "", select: false },
    ...editorialFields(),
  },
  { timestamps: true },
);
dishSchema.index({ status: 1, name: 1 });
dishSchema.index({ countries: 1 });
dishSchema.index({ regions: 1 });
dishSchema.index({ cuisines: 1 });
dishSchema.index({ "allergenSummary.allergen": 1 });
dishSchema.index({ "ingredients.ingredient": 1 });
dishSchema.index({ "hiddenIngredients.ingredient": 1 });

export const Dish = mongoose.models.Dish ?? mongoose.model("Dish", dishSchema);
