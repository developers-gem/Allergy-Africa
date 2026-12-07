import mongoose from "mongoose";
import { NOTIFICATION_TYPES } from "../community/community.constants.js";

const { ObjectId } = mongoose.Schema.Types;

/**
 * In-app notifications. `text` snapshots what the notification is about (a question title) so it
 * still reads sensibly if the post is later edited. Notifications expire after 180 days.
 */
const notificationSchema = new mongoose.Schema(
  {
    user: { type: ObjectId, ref: "User", required: true },
    type: { type: String, enum: NOTIFICATION_TYPES, required: true },
    actor: { type: ObjectId, ref: "User", default: null },
    question: { type: ObjectId, ref: "Question", default: null },
    answer: { type: ObjectId, ref: "Answer", default: null },
    comment: { type: ObjectId, ref: "Comment", default: null },
    text: { type: String, maxlength: 300, default: "" },
    // e.g. { action: "hide", targetType: "answer", reason } for moderation; { count } for likes.
    data: { type: mongoose.Schema.Types.Mixed, default: undefined },
    readAt: { type: Date, default: null },
    expiresAt: { type: Date, required: true },
  },
  { timestamps: true },
);
notificationSchema.index({ user: 1, createdAt: -1 });
notificationSchema.index({ user: 1, readAt: 1 });
notificationSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const Notification = mongoose.models.Notification ?? mongoose.model("Notification", notificationSchema);
