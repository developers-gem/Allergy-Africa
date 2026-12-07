import mongoose from "mongoose";
import { editorialFields, toVerificationDto } from "../content/verification.js";

/**
 * A food allergen with an explanation for readers: what it is, where it hides in African cooking,
 * what to look for on labels and known cross-reactivity.
 */
const allergenSchema = new mongoose.Schema(
  {
    slug: { type: String, required: true, unique: true, lowercase: true, trim: true, maxlength: 60 },
    name: { type: String, required: true, trim: true, maxlength: 60 },
    description: { type: String, trim: true, maxlength: 4000, default: "" },
    whereItHides: { type: String, trim: true, maxlength: 1000, default: "" }, // original prototype note
    commonSources: [{ type: String, trim: true, maxlength: 300 }],
    labelTerms: [{ type: String, trim: true, maxlength: 120 }],
    crossReactivity: { type: String, trim: true, maxlength: 2000, default: "" },
    aliases: [{ _id: false, text: { type: String, required: true, maxlength: 120 }, language: { type: String, default: null } }],
    order: { type: Number, default: 0 },
    ...editorialFields(),
  },
  { timestamps: true },
);

export const Allergen = mongoose.models.Allergen ?? mongoose.model("Allergen", allergenSchema);

export const toAllergenDto = (a) => ({
  id: String(a._id),
  slug: a.slug,
  name: a.name,
  description: a.description ?? "",
  whereItHides: a.whereItHides ?? "",
  commonSources: a.commonSources ?? [],
  labelTerms: a.labelTerms ?? [],
  crossReactivity: a.crossReactivity ?? "",
  aliases: a.aliases ?? [],
  verification: toVerificationDto(a.verification),
});
