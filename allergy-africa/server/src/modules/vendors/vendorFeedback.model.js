import mongoose from "mongoose";
import { FEEDBACK_STATUSES, FEEDBACK_TOPICS, REPORT_ACTIONS, REPORT_REASONS, REPORT_STATUSES } from "./vendor.constants.js";

const { ObjectId } = mongoose.Schema.Types;

/** A customer's feedback on a listing, with at most one public response from the business. */
const feedbackSchema = new mongoose.Schema(
  {
    vendor: { type: ObjectId, ref: "Vendor", required: true, index: true },
    author: { type: ObjectId, ref: "User", required: true, index: true },
    dish: { type: ObjectId, ref: "VendorDish", default: null },
    topic: { type: String, enum: FEEDBACK_TOPICS, default: "general" },
    text: { type: String, required: true, trim: true, minlength: 10, maxlength: 2000 },
    editedAt: { type: Date, default: null },
    status: { type: String, enum: FEEDBACK_STATUSES, default: "published", index: true },
    moderation: {
      by: { type: ObjectId, ref: "User", default: null },
      at: { type: Date, default: null },
      reason: { type: String, trim: true, maxlength: 1000, default: "" },
    },
    response: {
      text: { type: String, trim: true, maxlength: 2000, default: "" },
      by: { type: ObjectId, ref: "User", default: null },
      at: { type: Date, default: null },
      editedAt: { type: Date, default: null },
    },
  },
  { timestamps: true },
);
feedbackSchema.index({ vendor: 1, author: 1 }, { unique: true });
feedbackSchema.index({ vendor: 1, status: 1, createdAt: -1 });

/** A report that a listing, dish or feedback is wrong, harmful or abusive. Reviewed by staff. */
const reportSchema = new mongoose.Schema(
  {
    vendor: { type: ObjectId, ref: "Vendor", required: true, index: true },
    dish: { type: ObjectId, ref: "VendorDish", default: null },
    feedback: { type: ObjectId, ref: "VendorFeedback", default: null },
    reporter: { type: ObjectId, ref: "User", required: true, index: true },
    reason: { type: String, enum: REPORT_REASONS, required: true },
    details: { type: String, required: true, trim: true, minlength: 10, maxlength: 2000 },
    priority: { type: String, enum: ["normal", "high"], default: "normal" },
    status: { type: String, enum: REPORT_STATUSES, default: "open", index: true },
    resolution: {
      action: { type: String, enum: REPORT_ACTIONS, default: "none" },
      notes: { type: String, trim: true, maxlength: 2000, default: "" },
      by: { type: ObjectId, ref: "User", default: null },
      at: { type: Date, default: null },
    },
  },
  { timestamps: true },
);
reportSchema.index({ status: 1, priority: -1, createdAt: 1 });

export const VendorFeedback = mongoose.models.VendorFeedback ?? mongoose.model("VendorFeedback", feedbackSchema);
export const VendorReport = mongoose.models.VendorReport ?? mongoose.model("VendorReport", reportSchema);
