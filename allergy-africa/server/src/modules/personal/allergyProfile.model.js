import mongoose from "mongoose";
import { LIMITS, SEVERITIES } from "./personal.constants.js";

/**
 * A member's own allergy profile: the allergens they avoid and, only if they choose to give it,
 * how they react. Self-reported and private; it is never treated as a diagnosis, and nothing in the
 * application adds to it automatically (e.g. from searches or AI checks).
 *
 * `User.allergenProfile` keeps the plain slug list (used to highlight matches across the site);
 * the personal service keeps the two in step.
 */
const entrySchema = new mongoose.Schema(
  {
    allergen: { type: String, required: true, maxlength: 60 }, // allergen slug
    severity: { type: String, enum: SEVERITIES, default: "not_specified" },
    reactionNotes: { type: String, trim: true, maxlength: LIMITS.reactionNotes, default: "" },
    addedAt: { type: Date, default: Date.now },
  },
  { _id: false },
);

const allergyProfileSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, unique: true },
    entries: { type: [entrySchema], default: [] },
    emergencyNotes: { type: String, trim: true, maxlength: LIMITS.emergencyNotes, default: "" },
    // true / false when the member answered; null when they didn't.
    carriesAdrenaline: { type: Boolean, default: null },
    // When the member agreed to store health details (severity, notes). Null: none are stored.
    healthDetailsConsentAt: { type: Date, default: null },
  },
  { timestamps: true },
);

export const AllergyProfile = mongoose.models.AllergyProfile ?? mongoose.model("AllergyProfile", allergyProfileSchema);
