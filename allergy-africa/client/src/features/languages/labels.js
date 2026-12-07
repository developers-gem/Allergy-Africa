/** Review states of a translation, as the API reports them (`label`). */
export const REVIEW_LABELS = {
  native_speaker_verified: { text: "Checked by a native speaker", tone: "good", help: "A language reviewer who is a native speaker approved this wording." },
  approved: { text: "Approved by a language reviewer", tone: "good", help: "A language reviewer approved this wording. A native speaker has not checked it yet." },
  unreviewed: { text: "Not yet reviewed", tone: "neutral", help: "No language reviewer has checked this yet. It may contain mistakes." },
  ai_generated_unreviewed: { text: "AI-generated · not reviewed", tone: "warning", help: "Written by AI and not yet checked by a language reviewer. It may be wrong." },
  needs_revision: { text: "Being corrected", tone: "warning", help: "A reviewer asked for changes. Use with extra care." },
  rejected: { text: "Rejected", tone: "danger", help: "A reviewer rejected this translation." },
};

export const ORIGIN_LABELS = {
  human: "Written by our team",
  community: "Community contribution",
  imported: "From our original data",
  ai_generated: "Drafted by AI",
};

export const CATEGORY_LABELS = {
  declare: "Tell them about your allergy",
  request: "Ask for changes",
  ask: "Ask about the food",
  emergency: "Emergency",
};
