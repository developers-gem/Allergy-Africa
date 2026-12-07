import mongoose from "mongoose";
import { editorialFields } from "../content/verification.js";

/** A culinary tradition (West African, Horn of Africa …) that dishes belong to. */
const cuisineSchema = new mongoose.Schema(
  {
    slug: { type: String, required: true, unique: true, lowercase: true, maxlength: 80 },
    name: { type: String, required: true, trim: true, maxlength: 120 },
    description: { type: String, trim: true, maxlength: 4000, default: "" },
    regions: [{ type: String }],
    countries: [{ type: String, uppercase: true, maxlength: 2 }],
    staples: [{ type: String, trim: true, maxlength: 160 }],
    allergenNotes: [
      {
        _id: false,
        allergen: { type: mongoose.Schema.Types.ObjectId, ref: "Allergen", required: true },
        note: { type: String, required: true, maxlength: 1000 },
      },
    ],
    ...editorialFields(),
  },
  { timestamps: true },
);
cuisineSchema.index({ status: 1, name: 1 });

export const RegionalCuisine = mongoose.models.RegionalCuisine ?? mongoose.model("RegionalCuisine", cuisineSchema);
