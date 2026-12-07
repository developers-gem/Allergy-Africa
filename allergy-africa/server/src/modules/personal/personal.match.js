import { PROFILE_NOTICE } from "./personal.constants.js";

const RANK = { high: 3, possible: 2, unknown: 1 };

/**
 * Compares an AI analysis with the member's saved allergy profile. Pure and deterministic: the
 * profile is never sent to the model, and nothing here changes the profile.
 *
 * @param allergens  analysis result allergens ({ allergen: slug|null, name, englishName?, likelihood, source, reason })
 * @param profile    { entries: [{ allergen, severity }] } or null
 * @param names      Map slug → allergen name (English), for profile allergens that weren't detected
 * @returns null when there is no profile; otherwise the personal comparison
 */
export function compareAnalysis(allergens, profile, names = new Map()) {
  const entries = profile?.entries ?? [];
  if (!entries.length) return null;
  const bySlug = new Map();
  for (const a of allergens ?? []) {
    if (!a.allergen) continue;
    const prev = bySlug.get(a.allergen);
    if (!prev || RANK[a.likelihood] > RANK[prev.likelihood]) bySlug.set(a.allergen, a);
  }
  const matches = [];
  const notFound = [];
  for (const e of entries) {
    const hit = bySlug.get(e.allergen);
    const name = hit ? (hit.englishName ?? hit.name) : (names.get(e.allergen) ?? e.allergen);
    if (hit) matches.push({ allergen: e.allergen, name, likelihood: hit.likelihood, severity: e.severity ?? "not_specified", source: hit.source ?? null, reason: hit.reason ?? "" });
    else notFound.push({ allergen: e.allergen, name });
  }
  matches.sort((a, b) => RANK[b.likelihood] - RANK[a.likelihood] || Number(b.severity === "severe") - Number(a.severity === "severe"));
  const level = matches.some((m) => m.likelihood === "high") ? "high" : matches.some((m) => m.likelihood === "possible") ? "possible" : matches.length ? "unclear" : "none_found";
  return { level, matches, notFound, messages: messagesFor(level, matches, notFound), notice: PROFILE_NOTICE };
}

const list = (items) => {
  const names = items.map((i) => i.name);
  return names.length <= 1 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
};

function messagesFor(level, matches, notFound) {
  const out = [];
  const high = matches.filter((m) => m.likelihood === "high");
  const possible = matches.filter((m) => m.likelihood === "possible");
  const unclear = matches.filter((m) => m.likelihood === "unknown");
  if (high.length) out.push({ tone: "danger", text: `Very likely contains ${list(high)}, which ${high.length === 1 ? "is" : "are"} in your allergy profile.` });
  if (possible.length) out.push({ tone: "warning", text: `May contain ${list(possible)}, which ${possible.length === 1 ? "is" : "are"} in your allergy profile.` });
  if (unclear.length) out.push({ tone: "warning", text: `It isn't clear whether this contains ${list(unclear)}, which ${unclear.length === 1 ? "is" : "are"} in your allergy profile. Ask the cook.` });
  const severe = matches.filter((m) => m.severity === "severe");
  if (severe.length) out.push({ tone: "danger", text: `You noted severe reactions to ${list(severe)}. Keep any emergency plan your doctor gave you to hand.` });
  if (level === "none_found")
    out.push({ tone: "info", text: `We found nothing linking this to ${list(notFound)}. That does not make it safe for you: confirm every ingredient with the cook.` });
  return out;
}

/**
 * Profile matches for a dish card (dish allergenSummary levels) or an ingredient (relations).
 * @param allergens [{ slug, name, level|relation }]
 */
export function compareAllergenList(allergens, slugs) {
  if (!slugs?.length) return [];
  const set = new Set(slugs);
  return (allergens ?? []).filter((a) => set.has(a.slug)).map((a) => ({ slug: a.slug, name: a.name, level: a.level ?? a.relation ?? null }));
}
