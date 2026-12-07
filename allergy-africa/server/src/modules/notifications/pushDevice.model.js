import mongoose from "mongoose";

const { ObjectId } = mongoose.Schema.Types;

/**
 * A phone that asked for push notifications. Tied to the session that registered it, so signing out
 * (or "sign out everywhere", a password reset, a suspension) stops pushes to that phone at once.
 */
const pushDeviceSchema = new mongoose.Schema(
  {
    token: { type: String, required: true, unique: true, maxlength: 4096 },
    user: { type: ObjectId, ref: "User", required: true },
    session: { type: ObjectId, ref: "Session", required: true },
    platform: { type: String, enum: ["android", "ios", "web"], required: true },
    lastSeenAt: { type: Date, default: Date.now },
  },
  { timestamps: true },
);
pushDeviceSchema.index({ user: 1, lastSeenAt: -1 });

export const PushDevice = mongoose.models.PushDevice ?? mongoose.model("PushDevice", pushDeviceSchema);
