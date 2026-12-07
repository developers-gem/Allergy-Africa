import mongoose from "mongoose";
import { PERMISSIONS, ROLES } from "../../config/permissions.js";

// deleted: personal data erased by a super administrator; the record stays so audit entries and community posts keep a reference.
export const USER_STATUSES = Object.freeze(["active", "suspended", "deactivated", "deleted"]);

const userSchema = new mongoose.Schema(
  {
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      maxlength: 254,
      match: [/^[^\s@]+@[^\s@]+\.[^\s@]+$/, "Invalid email address"],
    },
    passwordHash: { type: String, required: true, select: false },
    displayName: { type: String, required: true, trim: true, minlength: 2, maxlength: 60 },
    role: { type: String, enum: ROLES, default: "user", index: true },
    status: { type: String, enum: USER_STATUSES, default: "active", index: true },
    statusReason: { type: String, maxlength: 500, default: null },
    statusChangedAt: { type: Date, default: null },
    emailVerifiedAt: { type: Date, default: null },
    preferredLanguage: { type: String, default: "en", maxlength: 15 },
    // Where the member lives (optional; Phase 9): ISO 3166-1 alpha-2 code and free-text region.
    country: { type: String, uppercase: true, minlength: 2, maxlength: 2, default: null },
    region: { type: String, trim: true, maxlength: 80, default: "" },
    // Allergen slugs the user avoids (used to highlight matches across the site). The detailed,
    // voluntary profile (severity, notes) is the private AllergyProfile collection.
    allergenProfile: { type: [String], default: [] },
    avatar: {
      type: new mongoose.Schema({ url: String, key: String, driver: String }, { _id: false }),
      default: null,
    },
    // Incremented to invalidate every access token issued before the change.
    tokenVersion: { type: Number, default: 0 },
    passwordChangedAt: { type: Date, default: null },
    failedLogins: { type: Number, default: 0, select: false },
    lockUntil: { type: Date, default: null, select: false },
    lastLoginAt: { type: Date, default: null },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null }, // set when staff created the account
    deletedAt: { type: Date, default: null },
    // Community profile and settings (Phase 8).
    bio: { type: String, trim: true, maxlength: 300, default: "" },
    // Moderator-imposed community standing; separate from account `status` (admin-only suspension).
    community: {
      type: new mongoose.Schema(
        {
          status: { type: String, enum: ["active", "premoderated", "suspended"], default: "active" },
          until: { type: Date, default: null }, // null: until a moderator lifts it
          reason: { type: String, maxlength: 500, default: "" },
          by: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
          at: { type: Date, default: null },
        },
        { _id: false },
      ),
      default: () => ({}),
    },
    // Optional notification types the user switched off (see community.constants.js OPTIONAL_NOTIFICATIONS).
    mutedNotifications: { type: [String], default: [] },
  },
  { timestamps: true },
);
userSchema.index({ displayName: 1 });
// Admin user list (newest/oldest, join-date filter), dashboard registrations and active users.
userSchema.index({ createdAt: -1 });
userSchema.index({ lastLoginAt: -1 });

/** Shape returned to the account owner: never includes credentials or lockout state. */
export function toPublicUser(user) {
  return {
    id: String(user._id),
    email: user.email,
    displayName: user.displayName,
    role: user.role,
    permissions: PERMISSIONS[user.role] ?? [],
    status: user.status,
    emailVerified: Boolean(user.emailVerifiedAt),
    preferredLanguage: user.preferredLanguage,
    allergenProfile: user.allergenProfile ?? [],
    country: user.country ?? null,
    region: user.region ?? "",
    avatarUrl: user.avatar?.url ?? null,
    bio: user.bio ?? "",
    community: communityStanding(user),
    createdAt: user.createdAt,
    lastLoginAt: user.lastLoginAt ?? null,
  };
}

/** Effective community standing: a time-limited restriction lapses on its own. */
export function communityStanding(user) {
  const c = user?.community ?? {};
  const lapsed = c.until && new Date(c.until) <= new Date();
  if (!c.status || c.status === "active" || lapsed) return { status: "active", until: null, reason: "" };
  return { status: c.status, until: c.until ?? null, reason: c.reason ?? "" };
}

/** Shape used in the admin user list. */
export function toAdminUser(user) {
  return {
    id: String(user._id),
    email: user.email,
    displayName: user.displayName,
    role: user.role,
    status: user.status,
    statusReason: user.statusReason ?? null,
    emailVerified: Boolean(user.emailVerifiedAt),
    avatarUrl: user.avatar?.url ?? null,
    createdAt: user.createdAt,
    lastLoginAt: user.lastLoginAt ?? null,
    country: user.country ?? null,
    createdByStaff: Boolean(user.createdBy),
    deletedAt: user.deletedAt ?? null,
  };
}

/** Shape used when showing authors of public content. */
export function toAuthor(user) {
  if (!user || typeof user !== "object") return null;
  return { id: String(user._id), displayName: user.displayName, avatarUrl: user.avatar?.url ?? null };
}

export const User = mongoose.models.User ?? mongoose.model("User", userSchema);
