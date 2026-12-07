import mongoose from "mongoose";

/** A dialect or regional variety of a language (Ọ̀yọ́ Yoruba, Kiunguja Swahili, Fante …). */
const dialectSchema = new mongoose.Schema(
  {
    language: { type: String, required: true, lowercase: true, maxlength: 15, index: true },
    slug: { type: String, required: true, lowercase: true, maxlength: 80 },
    name: { type: String, required: true, trim: true, maxlength: 80 },
    nativeName: { type: String, trim: true, maxlength: 80, default: "" },
    alternateNames: [{ type: String, trim: true, maxlength: 80 }],
    countries: [{ type: String, uppercase: true, maxlength: 2 }],
    regions: [{ type: String }],
    areas: { type: String, trim: true, maxlength: 200, default: "" },
    notes: { type: String, trim: true, maxlength: 1000, default: "" },
    source: { type: String, enum: ["original_listing", "editor"], default: "editor" },
    order: { type: Number, default: 100 },
    isActive: { type: Boolean, default: true },
    searchText: { type: String, default: "" },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  },
  { timestamps: true },
);
dialectSchema.index({ language: 1, slug: 1 }, { unique: true });
dialectSchema.index({ searchText: 1 });

export const Dialect = mongoose.models.Dialect ?? mongoose.model("Dialect", dialectSchema);

export const toDialectDto = (d) => ({
  id: String(d._id),
  language: d.language,
  slug: d.slug,
  name: d.name,
  nativeName: d.nativeName || null,
  alternateNames: d.alternateNames ?? [],
  countries: d.countries ?? [],
  regions: d.regions ?? [],
  areas: d.areas ?? "",
  notes: d.notes ?? "",
});
