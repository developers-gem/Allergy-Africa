import mongoose from "mongoose";
import { translationFields } from "./translation.review.js";

/**
 * A translation of platform text (today: allergy phrases, `entityType: "phrase"`, `key` = phrase key)
 * into a language, optionally for one dialect. Adding a language or phrase needs no frontend change.
 */
export const TRANSLATION_ENTITY_TYPES = Object.freeze(["phrase"]);

const translationSchema = new mongoose.Schema(
  {
    entityType: { type: String, enum: TRANSLATION_ENTITY_TYPES, required: true },
    key: { type: String, required: true, maxlength: 120 },
    language: { type: String, required: true, lowercase: true, maxlength: 15 },
    dialect: { type: mongoose.Schema.Types.ObjectId, ref: "Dialect", default: null },
    text: { type: String, required: true, trim: true, maxlength: 1000 },
    backTranslation: { type: String, trim: true, maxlength: 1000, default: "" }, // literal English meaning
    ...translationFields(),
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  },
  { timestamps: true },
);
translationSchema.index({ entityType: 1, key: 1, language: 1, dialect: 1 }, { unique: true, name: "entity_key_language_dialect" });
translationSchema.index({ language: 1, "review.status": 1 });

export const Translation = mongoose.models.Translation ?? mongoose.model("Translation", translationSchema);
