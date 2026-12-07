import mongoose from "mongoose";

const { ObjectId } = mongoose.Schema.Types;

/**
 * Shared provenance and language-review state for every translated text (allergy phrases, dish
 * translations, ingredient names).
 *
 *  origin   who produced the text:
 *    human         typed by a signed-in editor or reviewer
 *    community     contributed by community members (the migrated prototype translations)
 *    imported      bulk-imported from a source document
 *    ai_generated  drafted by the AI gateway. Stays labelled "AI-generated" until a language
 *                  reviewer approves it, and the provenance is always kept.
 *
 *  review.status
 *    unreviewed     nobody assigned to this language has checked it yet
 *    approved       an assigned language reviewer approved it
 *    needs_revision a reviewer asked for changes
 *    rejected       wrong or unsafe; hidden from the public hub and from the AI checker
 *
 *  review.nativeSpeaker  separately records that a reviewer who is a native speaker checked it.
 *
 * Any change to the text, back-translation or dialect sends it back to "unreviewed". Approval is a
 * language check, never a medical guarantee.
 */
export const TRANSLATION_ORIGINS = Object.freeze(["human", "community", "imported", "ai_generated"]);
export const REVIEW_STATUSES = Object.freeze(["unreviewed", "approved", "needs_revision", "rejected"]);

const reviewSchema = new mongoose.Schema(
  {
    status: { type: String, enum: REVIEW_STATUSES, default: "unreviewed", index: true },
    reviewedBy: { type: ObjectId, ref: "User", default: null },
    reviewedAt: { type: Date, default: null },
    notes: { type: String, maxlength: 1000, default: "" },
    nativeSpeaker: {
      verified: { type: Boolean, default: false },
      by: { type: ObjectId, ref: "User", default: null },
      at: { type: Date, default: null },
    },
  },
  { _id: false },
);

/** Recorded pronunciation. Playback is supported; uploading recordings is a planned extension. */
const audioSchema = new mongoose.Schema(
  {
    url: { type: String, required: true, maxlength: 500 },
    key: { type: String, maxlength: 300, default: null },
    contentType: { type: String, maxlength: 60, default: "audio/mpeg" },
    durationSeconds: { type: Number, min: 0, max: 600, default: null },
    speaker: { type: String, maxlength: 120, default: "" },
  },
  { _id: false },
);

export const translationFields = () => ({
  origin: { type: String, enum: TRANSLATION_ORIGINS, default: "human", index: true },
  aiModel: { type: String, maxlength: 120, default: null },
  review: { type: reviewSchema, default: () => ({}) },
  audio: { type: audioSchema, default: null },
  // Who wrote the current text (null for imported, community and AI text). Nobody approves their own text.
  textBy: { type: ObjectId, ref: "User", default: null },
});

/** Public label for a translation's state. */
export function reviewLabel(t) {
  const status = t.review?.status ?? "unreviewed";
  const ai = t.origin === "ai_generated";
  if (status === "approved") return t.review?.nativeSpeaker?.verified ? "native_speaker_verified" : "approved";
  if (status === "needs_revision") return "needs_revision";
  if (status === "rejected") return "rejected";
  return ai ? "ai_generated_unreviewed" : "unreviewed";
}

/** Public view. Reviewer identities are not exposed. */
export function toTranslationReviewDto(t) {
  const status = t.review?.status ?? "unreviewed";
  return {
    origin: t.origin ?? "human",
    aiGenerated: t.origin === "ai_generated",
    // AI text is flagged as AI-generated until an assigned language reviewer approves it.
    aiUnreviewed: t.origin === "ai_generated" && status !== "approved",
    reviewStatus: status,
    nativeSpeakerVerified: status === "approved" && Boolean(t.review?.nativeSpeaker?.verified),
    reviewedAt: t.review?.reviewedAt ?? null,
    label: reviewLabel(t),
    audio: t.audio?.url ? { url: t.audio.url, contentType: t.audio.contentType, speaker: t.audio.speaker || null } : null,
  };
}

const userRef = (u) => (u ? { id: String(u._id ?? u), name: u.displayName ?? null } : null);

/** Staff view, with reviewer identities. */
export function toAdminReviewDto(t) {
  return {
    ...toTranslationReviewDto(t),
    aiModel: t.aiModel ?? null,
    reviewNotes: t.review?.notes ?? "",
    reviewedBy: userRef(t.review?.reviewedBy),
    nativeSpeakerVerifiedBy: userRef(t.review?.nativeSpeaker?.by),
    nativeSpeakerVerifiedAt: t.review?.nativeSpeaker?.at ?? null,
    textBy: userRef(t.textBy),
    updatedAt: t.updatedAt ?? null,
    version: t.__v ?? 0,
  };
}

/** Review fields reset whenever the translated text changes. */
export const RESET_REVIEW = Object.freeze({
  "review.status": "unreviewed",
  "review.reviewedBy": null,
  "review.reviewedAt": null,
  "review.nativeSpeaker": { verified: false, by: null, at: null },
});
