import mongoose from "mongoose";

/**
 * Editorial verification state shared by every food-knowledge record.
 *
 *  unverified    no expert has reviewed it yet (all migrated and drafted content starts here)
 *  needs_review  something specific needs an expert: see `flags`
 *  verified      an editor with content:verify confirmed it; any later edit sends it back to needs_review
 *  disputed      an expert disagrees with the current content
 *
 * Verification describes editorial review of reference content. It is never a medical guarantee
 * that a dish is safe for anyone.
 */
export const VERIFICATION_STATUSES = Object.freeze(["unverified", "needs_review", "verified", "disputed"]);
export const CONTENT_STATUSES = Object.freeze(["draft", "in_review", "published", "archived"]);
/** Where a piece of information came from. */
export const CONTENT_SOURCES = Object.freeze(["original_listing", "migration_inference", "editorial_draft", "editor", "expert"]);

const flagSchema = new mongoose.Schema(
  {
    code: { type: String, required: true, maxlength: 60 },
    message: { type: String, required: true, maxlength: 1000 },
    field: { type: String, maxlength: 80, default: null },
    createdAt: { type: Date, default: Date.now },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    resolvedAt: { type: Date, default: null },
    resolvedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  },
  { _id: true },
);

export const verificationSchema = new mongoose.Schema(
  {
    status: { type: String, enum: VERIFICATION_STATUSES, default: "unverified", index: true },
    flags: { type: [flagSchema], default: [] },
    reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    reviewedAt: { type: Date, default: null },
    notes: { type: String, maxlength: 2000, default: "" },
  },
  { _id: false },
);

/** Shared status/verification fields for every knowledge model. */
export const editorialFields = () => ({
  status: { type: String, enum: CONTENT_STATUSES, default: "draft", index: true },
  verification: { type: verificationSchema, default: () => ({}) },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
});

export const flag = (code, message, field = null) => ({ code, message, field, createdAt: new Date() });

/** Public view: open flags are shown (they are warnings for readers), reviewer identity is not. */
export function toVerificationDto(v = {}) {
  return {
    status: v.status ?? "unverified",
    reviewedAt: v.reviewedAt ?? null,
    openFlags: (v.flags ?? []).filter((f) => !f.resolvedAt).map((f) => ({ code: f.code, message: f.message, field: f.field ?? null })),
  };
}

/** Staff view: every flag, with ids so they can be resolved. */
export function toAdminVerificationDto(v = {}) {
  return {
    status: v.status ?? "unverified",
    reviewedAt: v.reviewedAt ?? null,
    reviewedBy: v.reviewedBy ? String(v.reviewedBy._id ?? v.reviewedBy) : null,
    reviewedByName: v.reviewedBy?.displayName ?? null,
    notes: v.notes ?? "",
    flags: (v.flags ?? []).map((f) => ({
      id: String(f._id),
      code: f.code,
      message: f.message,
      field: f.field ?? null,
      createdAt: f.createdAt,
      resolvedAt: f.resolvedAt ?? null,
    })),
  };
}
