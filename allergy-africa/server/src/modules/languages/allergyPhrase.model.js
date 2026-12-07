import mongoose from "mongoose";

/**
 * An allergy phrase in English, the source text for translations (Translation, entityType "phrase").
 * `allergens` link a phrase to the allergens it is about, so the AI checker can offer the right
 * phrases for its answer.
 */
export const PHRASE_CATEGORIES = Object.freeze(["declare", "request", "ask", "emergency"]);

const allergyPhraseSchema = new mongoose.Schema(
  {
    key: { type: String, required: true, unique: true, maxlength: 60 },
    english: { type: String, required: true, trim: true, maxlength: 300 },
    category: { type: String, enum: PHRASE_CATEGORIES, required: true },
    allergens: [{ type: String, lowercase: true, maxlength: 40 }], // allergen slugs
    context: { type: String, trim: true, maxlength: 500, default: "" }, // guidance for translators
    order: { type: Number, default: 0 },
    isActive: { type: Boolean, default: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  },
  { timestamps: true },
);

export const AllergyPhrase = mongoose.models.AllergyPhrase ?? mongoose.model("AllergyPhrase", allergyPhraseSchema);

export const toPhraseDto = (p) => ({
  key: p.key,
  english: p.english,
  category: p.category,
  allergens: p.allergens ?? [],
  context: p.context ?? "",
  order: p.order ?? 0,
  isActive: p.isActive !== false,
});
