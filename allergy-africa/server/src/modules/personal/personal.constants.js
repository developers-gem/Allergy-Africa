/** Vocabularies and fixed wording for the personal dashboard (Phase 9). */

// Reaction severity as the member describes it. Voluntary, self-reported, never a diagnosis.
export const SEVERITIES = Object.freeze(["not_specified", "mild", "moderate", "severe"]);
export const SAVED_TYPES = Object.freeze(["dish", "ingredient", "vendor"]);

export const LIMITS = Object.freeze({
  profileEntries: 20,
  reactionNotes: 300,
  emergencyNotes: 500,
  adminReason: 300,
  savedIdsPerType: 500,
});

export const PROFILE_NOTICE =
  "Compared with the allergies you saved in your profile. Your profile is what you told us: it is not a diagnosis, and this check is not medical advice. A dish with no match is not safe for you by default: recipes vary by cook and cross-contact is common, so always confirm ingredients with the cook.";

export const HEALTH_DETAILS_NOTICE =
  "Reaction severity, reaction notes, emergency notes and whether you carry an adrenaline auto-injector are optional. We use them only to make warnings clearer for you. They are never shown publicly, never sent to the AI model, and only administrators can see them, for support, with a recorded reason.";
