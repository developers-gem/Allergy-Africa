import mongoose from "mongoose";
import { editorialFields } from "../content/verification.js";
import { translationFields } from "../languages/translation.review.js";

/**
 * Another name for an ingredient. Kept in its own collection so names can be added, reviewed by
 * native speakers and verified one at a time, at any scale.
 *
 *  local_name           the ingredient's name in an African language (iru, okporoko)
 *  translation          a translation of the English name into a language (with `language`)
 *  alternative_spelling another way of writing the same name (egwusi / egusi)
 *  regional_term        a name used in a particular country or region (groundnut / peanut)
 *  trade_name           a brand or product name commonly used generically (Maggi)
 *  scientific_name      botanical or zoological name
 */
export const SYNONYM_KINDS = Object.freeze(["local_name", "translation", "alternative_spelling", "regional_term", "trade_name", "scientific_name"]);

const synonymSchema = new mongoose.Schema(
  {
    ingredient: { type: mongoose.Schema.Types.ObjectId, ref: "Ingredient", required: true, index: true },
    term: { type: String, required: true, trim: true, maxlength: 120 },
    normalized: { type: String, required: true, index: true },
    kind: { type: String, enum: SYNONYM_KINDS, required: true },
    language: { type: String, lowercase: true, maxlength: 15, default: null }, // BCP-47 code when known
    countries: [{ type: String, uppercase: true, maxlength: 2 }],
    regions: [{ type: String }],
    notes: { type: String, trim: true, maxlength: 1000, default: "" },
    // Language-hub fields: dialect, provenance and native-speaker review of the name itself
    // (separate from `verification`, the food expert's check that it names this ingredient).
    dialect: { type: mongoose.Schema.Types.ObjectId, ref: "Dialect", default: null },
    backTranslation: { type: String, trim: true, maxlength: 300, default: "" },
    ...translationFields(),
    ...editorialFields(),
  },
  { timestamps: true },
);
synonymSchema.index({ ingredient: 1, normalized: 1, language: 1 }, { unique: true });
synonymSchema.index({ language: 1, kind: 1, "review.status": 1 });

/** Synonym kinds shown as ingredient translations in the language hub. */
export const TRANSLATION_SYNONYM_KINDS = Object.freeze(["local_name", "translation", "alternative_spelling"]);

export const IngredientSynonym = mongoose.models.IngredientSynonym ?? mongoose.model("IngredientSynonym", synonymSchema);
