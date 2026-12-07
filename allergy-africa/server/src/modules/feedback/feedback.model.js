import mongoose from "mongoose";

export const FEEDBACK_CATEGORIES = Object.freeze(["bug", "content_error", "allergen_information", "translation", "suggestion", "accessibility", "account", "other"]);
export const FEEDBACK_STATUSES = Object.freeze(["new", "in_review", "resolved", "dismissed"]);

/**
 * Feedback about the site from members or visitors (Contact → Send feedback). Private: only staff with
 * feedback:manage read it. Guests may leave an email address for a reply; it is never shown publicly.
 */
const siteFeedbackSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null, index: true },
    email: { type: String, trim: true, lowercase: true, maxlength: 254, default: "" },
    category: { type: String, enum: FEEDBACK_CATEGORIES, required: true, index: true },
    message: { type: String, required: true, trim: true, minlength: 10, maxlength: 2000 },
    page: { type: String, trim: true, maxlength: 300, default: "" },
    status: { type: String, enum: FEEDBACK_STATUSES, default: "new", index: true },
    staffNotes: { type: String, trim: true, maxlength: 2000, default: "" },
    handledBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    handledAt: { type: Date, default: null },
  },
  { timestamps: true },
);
siteFeedbackSchema.index({ status: 1, createdAt: -1 });
siteFeedbackSchema.index({ createdAt: -1 });

export const SiteFeedback = mongoose.models.SiteFeedback ?? mongoose.model("SiteFeedback", siteFeedbackSchema);
