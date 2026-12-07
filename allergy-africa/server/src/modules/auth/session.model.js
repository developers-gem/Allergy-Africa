import mongoose from "mongoose";

/**
 * A signed-in device/browser. Each session owns a chain of rotating refresh tokens, and every
 * access token carries its session id (`sid`), so revoking a session takes effect immediately.
 */
const sessionSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    userAgent: { type: String, maxlength: 300 },
    ip: { type: String, maxlength: 64 },
    lastUsedAt: { type: Date, default: Date.now },
    expiresAt: { type: Date, required: true },
    revokedAt: { type: Date, default: null },
    revokedReason: { type: String, default: null },
  },
  { timestamps: true },
);
sessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
sessionSchema.index({ user: 1, revokedAt: 1 });

export const Session = mongoose.models.Session ?? mongoose.model("Session", sessionSchema);
