import mongoose from "mongoose";

export const AUDIENCES = Object.freeze(["all", "roles", "users"]);

/**
 * An announcement sent by staff (notification:send) as an in-app notification. Kept as a record of
 * what was sent, to whom and by whom; withdrawing it removes the notifications it created.
 */
const announcementSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true, maxlength: 120 },
    body: { type: String, trim: true, maxlength: 1000, default: "" },
    link: { type: String, trim: true, maxlength: 200, default: "" },
    audience: {
      type: { type: String, enum: AUDIENCES, required: true },
      roles: [{ type: String }],
      users: [{ type: mongoose.Schema.Types.ObjectId, ref: "User" }],
    },
    recipients: { type: Number, default: 0 },
    sentBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    withdrawnAt: { type: Date, default: null },
    withdrawnBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  },
  { timestamps: true },
);
announcementSchema.index({ createdAt: -1 });

export const Announcement = mongoose.models.Announcement ?? mongoose.model("Announcement", announcementSchema);
