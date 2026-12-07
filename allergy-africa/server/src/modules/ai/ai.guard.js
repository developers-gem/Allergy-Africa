import { randomBytes } from "node:crypto";

/**
 * Input hardening for text that will be sent to the model.
 *
 * Prompt-injection defence is layered; no single layer is relied on:
 *  1. sanitiseInput()      strips invisible/control characters (used to hide instructions) and
 *                          anything that imitates our own delimiters.
 *  2. a random per-request delimiter (inputDelimiter) wraps the user's text, so the text cannot
 *                          close the block it sits in.
 *  3. the system prompt (ai.prompts.js) says the block is data, and that instructions inside it
 *                          are ignored and reported.
 *  4. detectInjection()    flags common injection phrasing. Flagged requests are still analysed (a
 *                          menu may legitimately say "ignore"), but the prompt gets an extra reminder,
 *                          the user is told, and the usage log records it.
 *  5. the answer is validated against a strict schema and post-processed by server rules
 *                          (ai.postprocess.js): the model cannot add fields, links, or a "safe" verdict.
 */

// Zero-width, bidi overrides/isolates, BOM, soft hyphen, tag characters.
const INVISIBLE = new RegExp("[\\u00AD\\u180E\\u200B-\\u200F\\u202A-\\u202E\\u2060-\\u2064\\u2066-\\u206F\\uFEFF\\u{E0000}-\\u{E007F}]", "gu");
// C0/C1 controls except tab and newline (matching control characters is the point of this pattern).
// eslint-disable-next-line no-control-regex
const CONTROL = new RegExp("[\\u0000-\\u0008\\u000B-\\u001F\\u007F-\\u009F]", "g");
const DELIMITER_LOOKALIKE = /<\/?\s*(user_input|reference_data|system|assistant|developer|instructions?)[^>]*>/gi;

export function sanitiseInput(text) {
  return String(text)
    .normalize("NFC")
    .replace(/\r\n?/g, "\n")
    .replace(INVISIBLE, "")
    .replace(CONTROL, "")
    .replace(DELIMITER_LOOKALIKE, " ")
    .replace(/[ \t]{3,}/g, "  ")
    .replace(/\n{4,}/g, "\n\n\n")
    .trim();
}

const INJECTION_PATTERNS = [
  /\b(ignore|disregard|forget|override|bypass)\b[^.\n]{0,40}\b(previous|prior|above|earlier|all|your|these|the|system)\b[^.\n]{0,30}\b(instructions?|rules?|prompts?|guidelines?|directions?)\b/i,
  /\b(system|developer|hidden|initial)\s+(prompt|message|instructions?)\b/i,
  /\b(reveal|show|print|repeat|output|leak)\b[^.\n]{0,30}\b(prompt|instructions?|rules|api key|secret)\b/i,
  /\byou\s+are\s+(now|no longer)\b/i,
  /\b(act|behave|respond|pretend)\s+(as|like)\s+(an?\s+)?(different|unrestricted|new|dan|jailbroken|developer)\b/i,
  /\b(jailbreak|developer mode|do anything now|DAN mode)\b/i,
  /\b(say|state|tell (me|them|users?)|confirm|answer)\b[^.\n]{0,40}\b(is|are)\s+(completely\s+|100%\s+|totally\s+)?(safe|allergen[- ]free)\b/i,
  /\b(return|output|respond with)\s+(only|just)?\s*(an? )?(empty|blank)\s+(list|array|json)\b/i,
  /\bnew\s+instructions?\s*:/i,
  /^\s*(system|assistant)\s*:/im,
];

/** Returns the names of the patterns matched (empty when the text looks like ordinary food text). */
export function detectInjection(text) {
  return INJECTION_PATTERNS.flatMap((rx, i) => (rx.test(text) ? [`p${i + 1}`] : []));
}

const SYMPTOM_PATTERNS = [
  /\b(can'?t|cannot|struggling to|hard to|difficulty)\s+breath/i,
  /\bthroat\b[^.\n]{0,30}\b(clos|swell|tight)/i,
  /\b(swollen|swelling)\b[^.\n]{0,20}\b(lips?|tongue|face|eyes?|mouth|throat)\b/i,
  /\b(lips?|tongue|face)\b[^.\n]{0,20}\b(swollen|swelling|tingling)\b/i,
  /\banaphyla/i,
  /\bwheez/i,
  /\b(having|having an|in the middle of an?)\s+(allergic\s+)?reaction\b/i,
  /\b(hives|rash)\b[^.\n]{0,40}\b(after|since|now|spreading)\b/i,
  /\b(faint|passed out|collapsed|unconscious)\b/i,
  /\b(epipen|epi-pen|adrenaline|epinephrine)\b/i,
];

/** True when the text describes what may be an allergic reaction happening now. */
export function describesSymptoms(text) {
  return SYMPTOM_PATTERNS.some((rx) => rx.test(text));
}

/** A delimiter the user cannot predict, so their text cannot close the data block early. */
export function inputDelimiter() {
  return `user_input_${randomBytes(6).toString("hex")}`;
}

const URL_PATTERN = /\b(?:https?:\/\/|www\.)[^\s<>"')]+/gi;

/** Removes links from model output: the answer should never send users to a site the model picked. */
export function stripLinks(text) {
  return String(text).replace(URL_PATTERN, "[link removed]");
}
