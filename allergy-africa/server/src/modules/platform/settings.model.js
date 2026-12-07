import mongoose from "mongoose";

/**
 * Platform-wide switches, one document (`_id: "platform"`). Read through settings.service.js (cached
 * for a few seconds); changed only by super administrators (system:configure), and every change is
 * audited with the previous and new values.
 */
const announcementSchema = new mongoose.Schema(
  {
    active: { type: Boolean, default: false },
    message: { type: String, trim: true, maxlength: 300, default: "" },
    tone: { type: String, enum: ["info", "warning"], default: "info" },
    link: { type: String, trim: true, maxlength: 200, default: "" }, // a path on this site, e.g. /learn/new-guide
  },
  { _id: false },
);

const settingsSchema = new mongoose.Schema(
  {
    _id: { type: String, default: "platform" },
    registrationOpen: { type: Boolean, default: true },
    vendorRegistrationOpen: { type: Boolean, default: true },
    communityPostingOpen: { type: Boolean, default: true },
    aiChecksEnabled: { type: Boolean, default: true },
    // null: use the server's AI_DAILY_COST_LIMIT. 0: no limit.
    aiDailyCostLimit: { type: Number, min: 0, default: null },
    announcement: { type: announcementSchema, default: () => ({}) },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  },
  { timestamps: { createdAt: false, updatedAt: true }, versionKey: "version" },
);

export const PlatformSettings = mongoose.models.PlatformSettings ?? mongoose.model("PlatformSettings", settingsSchema);
