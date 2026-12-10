import mongoose from "mongoose";

export const TOKEN_PURPOSES = Object.freeze({
  VERIFY_EMAIL: "verify_email",
  RESET_PASSWORD: "reset_password",
  CHANGE_EMAIL: "change_email",
  DELETE_ACCOUNT: "delete_account",
});

/** Single-use tokens sent by email. Only the SHA-256 hash is stored. */
const userTokenSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    purpose: { type: String, enum: Object.values(TOKEN_PURPOSES), required: true },
    tokenHash: { type: String, required: true, unique: true },
    // For change_email: the address being confirmed.
    email: { type: String, default: null },
    expiresAt: { type: Date, required: true },
    usedAt: { type: Date, default: null },
  },
  { timestamps: true },
);
userTokenSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
userTokenSchema.index({ user: 1, purpose: 1 });

export const UserToken = mongoose.models.UserToken ?? mongoose.model("UserToken", userTokenSchema);
