import mongoose from "mongoose";
import { translationFields } from "./translation.review.js";

/**
 * A dish's name (several allowed) or short description in a language, optionally for one dialect.
 * The source of truth for language-tagged dish names: Dish.localNames is rebuilt from these
 * (language.sync.js), so the dish pages, search and the AI checker see the same names.
 */
export const DISH_TRANSLATION_FIELDS = Object.freeze(["name", "description"]);

const dishTranslationSchema = new mongoose.Schema(
  {
    dish: { type: mongoose.Schema.Types.ObjectId, ref: "Dish", required: true, index: true },
    language: { type: String, required: true, lowercase: true, maxlength: 15 },
    dialect: { type: mongoose.Schema.Types.ObjectId, ref: "Dialect", default: null },
    field: { type: String, enum: DISH_TRANSLATION_FIELDS, default: "name" },
    text: { type: String, required: true, trim: true, maxlength: 2000 },
    normalized: { type: String, required: true },
    backTranslation: { type: String, trim: true, maxlength: 1000, default: "" },
    label: { type: String, trim: true, maxlength: 60, default: null }, // original qualifier ("Ghana", "Bambara")
    ...translationFields(),
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  },
  { timestamps: true },
);
dishTranslationSchema.index({ dish: 1, language: 1, field: 1, normalized: 1 }, { unique: true });
dishTranslationSchema.index({ language: 1, field: 1, "review.status": 1 });

export const DishTranslation = mongoose.models.DishTranslation ?? mongoose.model("DishTranslation", dishTranslationSchema);
