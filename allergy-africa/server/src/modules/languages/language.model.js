import mongoose from "mongoose";

const { ObjectId } = mongoose.Schema.Types;

/**
 * A language in the hub. Adding a language is a database change only: no frontend change is needed.
 * `reviewers` are the people allowed to approve translations into this language (they also need
 * the translation:verify permission); `nativeSpeaker` lets them record native-speaker verification.
 */
const reviewerSchema = new mongoose.Schema(
  {
    user: { type: ObjectId, ref: "User", required: true },
    nativeSpeaker: { type: Boolean, default: false },
    dialects: [{ type: ObjectId, ref: "Dialect" }],
    notes: { type: String, maxlength: 300, default: "" },
    addedBy: { type: ObjectId, ref: "User", default: null },
    addedAt: { type: Date, default: Date.now },
  },
  { _id: false },
);

const languageSchema = new mongoose.Schema(
  {
    code: { type: String, required: true, unique: true, lowercase: true, trim: true, maxlength: 15 },
    name: { type: String, required: true, trim: true, maxlength: 60 },
    nativeName: { type: String, trim: true, maxlength: 60, default: "" },
    alternateNames: [{ type: String, trim: true, maxlength: 60 }],
    family: { type: String, trim: true, maxlength: 120, default: "" },
    script: { type: String, default: "Latn", maxlength: 10 }, // ISO 15924
    direction: { type: String, enum: ["ltr", "rtl"], default: "ltr" },
    countries: [{ type: String, uppercase: true, maxlength: 2 }],
    regions: [{ type: String }], // derived from countries (config/africa.js)
    areas: { type: String, trim: true, maxlength: 200, default: "" }, // where it is spoken, in words
    flags: {
      hub: { type: Boolean, default: true }, // listed in the language hub
      aiAnswers: { type: Boolean, default: false }, // offered as an AI answer language
    },
    aiPromptHint: { type: String, maxlength: 300, default: "" },
    notes: { type: String, maxlength: 2000, default: "" },
    reviewers: { type: [reviewerSchema], default: [] },
    order: { type: Number, default: 100 },
    isActive: { type: Boolean, default: true, index: true },
    searchText: { type: String, default: "" },
    createdBy: { type: ObjectId, ref: "User", default: null },
    updatedBy: { type: ObjectId, ref: "User", default: null },
  },
  { timestamps: true },
);
languageSchema.index({ searchText: 1 });

export const Language = mongoose.models.Language ?? mongoose.model("Language", languageSchema);

export const toLanguageDto = (l, dialects = []) => ({
  code: l.code,
  name: l.name,
  nativeName: l.nativeName,
  alternateNames: l.alternateNames ?? [],
  family: l.family,
  script: l.script,
  direction: l.direction,
  countries: l.countries ?? [],
  regions: l.regions ?? [],
  areas: l.areas ?? "",
  dialects: dialects.map((d) => ({ slug: d.slug, name: d.name, nativeName: d.nativeName || null })),
  flags: { hub: Boolean(l.flags?.hub), aiAnswers: Boolean(l.flags?.aiAnswers) },
});
