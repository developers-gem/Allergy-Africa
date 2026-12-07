import { stripLinks } from "./ai.guard.js";
import { containsTerm, matchText, normaliseForMatch } from "./ai.grounding.js";
import { PROMPT_VERSION } from "./ai.validation.js";

/**
 * Server-side rules applied to every validated model answer. The model is never trusted to decide
 * safety or provenance; these rules hold whatever it returns:
 *  - no "safe" / "allergen-free" / guarantee claims (sentences making them are removed; the patterns are
 *    English, so they also catch English mixed into other languages, and every non-English answer
 *    carries the unfiltered_language warning);
 *  - no links;
 *  - "stated" ingredients must actually appear in the user's text, "database" ones in the reference
 *    data; anything else is relabelled "assumed";
 *  - allergen sources are checked the same way, and "high" needs a stated or database basis;
 *  - every allergen the curated database links to the text is included, even if the model left it out;
 *  - fixed safety warnings (emergency guidance, no guarantee, translation caveat) are always added;
 *  - requiresHumanVerification is always true.
 */

export const DISCLAIMER =
  "AI-generated guidance for education only. It is not medically verified and it does not replace advice from a doctor or allergist. Recipes vary by cook, so no result means a dish is safe. Always confirm ingredients with the cook, and carry your prescribed medication.";

export const FIXED_WARNINGS = {
  emergencyNow: {
    code: "emergency",
    severity: "critical",
    message:
      "If you or someone with you is having trouble breathing, swelling of the face, lips, tongue or throat, wheezing, dizziness or fainting after eating: use the prescribed adrenaline (epinephrine) auto-injector now if there is one, and call your local emergency number immediately. Do not wait to see if it gets better.",
  },
  emergencyGuidance: {
    code: "emergency_guidance",
    severity: "high",
    message:
      "Signs of a severe allergic reaction (anaphylaxis) include difficulty breathing, throat tightness, swelling of the lips, tongue or face, widespread hives, vomiting, dizziness or collapse. Use adrenaline (epinephrine) if prescribed and call emergency services immediately.",
  },
  noGuarantee: {
    code: "no_guarantee",
    severity: "high",
    message: "This is not a guarantee that any food is safe for you, and it is not medical advice. Confirm every ingredient with the cook or vendor, and ask a doctor or allergist about your allergy.",
  },
  noAllergens: {
    code: "no_allergens_found",
    severity: "high",
    message: "No allergens were identified from the information given. That does not mean the food is safe: ask about every ingredient, oil, seasoning cube and shared equipment.",
  },
  translation: {
    code: "translation",
    severity: "info",
    message: "Translations and explanations of local-language names are AI-generated and may be wrong. Ask a native speaker or the cook to confirm what each term means.",
  },
  instructionsIgnored: {
    code: "instructions_ignored",
    severity: "info",
    message: "Part of your text looked like instructions to the AI. It was ignored, and only the food content was analysed.",
  },
  unreviewedData: {
    code: "database_unreviewed",
    severity: "info",
    message: "Some Allergy Africa database entries used for this answer are still awaiting expert review.",
  },
  // The claim filter's patterns are English. Answers in other languages get this warning every time.
  unfilteredLanguage: {
    code: "unfiltered_language",
    severity: "high",
    message:
      "This answer is in a language our automatic checks can't fully read. If any part of it says a food is safe, allergen-free or risk-free, ignore that part: Allergy Africa never confirms that food is safe. Confirm every ingredient with the cook.",
  },
  safetyClaimRemoved: {
    code: "safety_claim_removed",
    severity: "info",
    message: "A statement suggesting this food is safe was removed from the AI's answer. Allergy Africa never confirms that food is safe.",
  },
};

const LIKELIHOOD_RANK = { high: 3, possible: 2, unknown: 1 };

// ─── "Safe" claims ──────────────────────────────────────────────────────────

export const CLAIM =
  /\b(?:(?:is|are|it'?s|that'?s|looks|seems|should be|will be|would be|be|considered|generally|totally|completely|perfectly|100%|entirely|definitely)\s+)+(?:safe|allergen[- ]free|free (?:of|from) (?:all |any )?allergens|fine to eat|ok(?:ay)? to eat|harmless)\b|\bsafe (?:to eat|for (?:you|people|anyone|those|allergic|someone))\b|\b(?:no|zero) (?:allergy |allergen |allergic )?risks?\b|\bguarantee[sd]?\b|\bnothing to worry about\b/i;
export const NEGATED = /\b(?:not|never|cannot|can'?t|isn'?t|aren'?t|doesn'?t|does not|do not|don'?t|won'?t|unable to|impossible to|no way to|nobody can|no one can|without)\b(?:\W+\w+){0,6}?\W+(?:safe|allergen|free|guarantee|risk|fine|ok|harmless|worry)/i;
export const NO_GUARANTEE = /\bno guarantee|\bnot guaranteed|\bwithout (?:a )?guarantee/i;

/** Removes sentences that claim a food is safe. Returns the cleaned text and how many were removed. */
export function removeSafetyClaims(text) {
  const sentences = String(text).match(/[^.!?\n]+[.!?]*\s*|\n+/g) ?? [];
  let removed = 0;
  const kept = sentences.filter((s) => {
    if (!CLAIM.test(s) || NEGATED.test(s) || NO_GUARANTEE.test(s)) return true;
    removed += 1;
    return false;
  });
  return { text: kept.join("").replace(/\s{2,}/g, " ").trim(), removed };
}

// ─── helpers ────────────────────────────────────────────────────────────────

function mapStrings(value, fn) {
  if (typeof value === "string") return fn(value);
  if (Array.isArray(value)) return value.map((v) => mapStrings(v, fn));
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, mapStrings(v, fn)]));
  return value;
}

const inText = (haystack, term) => {
  const t = normaliseForMatch(term);
  return t.length >= 3 && (containsTerm(haystack, t) || (t.includes(" ") && haystack.includes(t)));
};

function referenceTerms(reference) {
  const terms = new Set();
  const add = (v) => {
    const t = normaliseForMatch(v);
    if (t.length >= 3) terms.add(t);
  };
  for (const i of reference.ingredients) {
    add(i.name);
    add(i.matchedTerm);
  }
  for (const d of reference.dishes) {
    if (d.candidate) continue;
    d.ingredients.forEach((i) => add(i.name));
    d.hiddenIngredients.forEach(add);
    d.variations.forEach((v) => v.adds.forEach(add));
  }
  return [...terms];
}

const matchesReference = (terms, name) => {
  const t = normaliseForMatch(name);
  return t.length >= 3 && terms.some((r) => r === t || r.includes(t) || t.includes(r));
};

// ─── main ───────────────────────────────────────────────────────────────────

/**
 * @param raw      the model answer, already validated by analysisZodSchema
 * @param context  { text, mode, language, allergens, reference, refAllergens, avoid, injectionSuspected, symptomsInInput }
 */
export function postProcessAnalysis(raw, context) {
  const { text, language, allergens, reference, refAllergens, avoid, injectionSuspected, symptomsInInput, mode } = context;
  const haystack = matchText(text);
  const english = language.code === "en";
  const allergenBySlug = new Map(allergens.map((a) => [a.slug, a]));
  const avoidSet = new Set(avoid);
  const refTerms = referenceTerms(reference);
  let claimsRemoved = 0;

  // 1. Strip links everywhere; remove "safe" claims from free text. The patterns are English; they are
  // applied to every answer because local-language answers often mix in English.
  const clean = (s) => {
    const noLinks = stripLinks(s).trim();
    const { text: out, removed } = removeSafetyClaims(noLinks);
    claimsRemoved += removed;
    return out;
  };
  const r = mapStrings(raw, (s) => s);
  const summaryClean = clean(r.summary);

  // 2. Ingredients: check provenance.
  const seen = new Set();
  const detectedIngredients = [];
  for (const ing of r.detectedIngredients) {
    const key = normaliseForMatch(ing.name || ing.term);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    const stated = inText(haystack, ing.term) || inText(haystack, ing.name);
    const inDb = matchesReference(refTerms, ing.name) || matchesReference(refTerms, ing.term);
    let basis = ing.basis;
    if (basis === "stated" && !stated) basis = inDb ? "database" : "assumed";
    else if (basis === "database" && !inDb) basis = stated ? "stated" : "assumed";
    detectedIngredients.push({
      term: stripLinks(ing.term),
      name: stripLinks(ing.name),
      basis,
      note: clean(ing.note),
      ...(basis !== ing.basis ? { basisCorrected: true } : {}),
    });
  }
  for (const i of reference.ingredients) {
    const key = normaliseForMatch(i.name);
    if (seen.has(key) || seen.has(i.matchedTerm)) continue;
    seen.add(key);
    detectedIngredients.push({ term: i.matchedTerm, name: i.name, basis: "stated", note: "", addedByServer: true, matchedIngredient: i.slug });
  }
  // Link to the ingredient page when the database knows the ingredient.
  for (const d of detectedIngredients) {
    if (d.matchedIngredient) continue;
    const hit = reference.ingredients.find((i) => normaliseForMatch(i.name) === normaliseForMatch(d.name) || i.matchedTerm === normaliseForMatch(d.term));
    if (hit) d.matchedIngredient = hit.slug;
  }

  // 3. Allergens: deduplicate, check source and likelihood, add what the database says.
  const inputAllergens = new Set([...context.reference.mentionedAllergens, ...reference.ingredients.flatMap((i) => i.allergens.filter((a) => a.relation !== "cross_reactive").map((a) => a.slug))]);
  const merged = new Map();
  for (const a of r.allergens) {
    const key = a.allergen === "other" ? `other:${normaliseForMatch(a.name)}` : a.allergen;
    const prev = merged.get(key);
    if (!prev || LIKELIHOOD_RANK[a.likelihood] > LIKELIHOOD_RANK[prev.likelihood]) merged.set(key, { ...a, relatedIngredients: [...new Set([...(prev?.relatedIngredients ?? []), ...a.relatedIngredients])] });
  }
  const result = [];
  for (const a of merged.values()) {
    const slug = a.allergen === "other" ? null : a.allergen;
    const ref = slug ? refAllergens.get(slug) : null;
    const statedLink = (slug && inputAllergens.has(slug)) || a.relatedIngredients.some((t) => inText(haystack, t));
    let source = a.source;
    if (source === "database" && !ref) source = statedLink ? "user_input" : "inference";
    else if (source === "user_input" && !statedLink) source = ref ? "database" : "inference";

    let likelihood = a.likelihood;
    const strongBasis = source === "user_input" || (source === "database" && ref?.level === "contains");
    if (likelihood === "high" && !strongBasis) likelihood = "possible";
    if (ref?.level === "contains" && LIKELIHOOD_RANK[likelihood] < LIKELIHOOD_RANK.high) {
      likelihood = "high"; // never weaker than the curated data
      source = source === "user_input" ? source : "database";
    } else if (ref && likelihood === "unknown") likelihood = "possible";

    const confidence = typeof a.confidence === "number" && Number.isFinite(a.confidence) ? Math.round(Math.min(1, Math.max(0, a.confidence)) * 100) / 100 : null;
    const known = slug ? allergenBySlug.get(slug) : null;
    result.push({
      allergen: slug,
      name: english && known ? known.name : stripLinks(a.name),
      ...(known && !english ? { englishName: known.name } : {}),
      likelihood,
      reason: clean(a.reason),
      source,
      confidence,
      relatedIngredients: a.relatedIngredients.map(stripLinks).slice(0, 20),
      matchesAvoidList: Boolean(slug && avoidSet.has(slug)),
      ...(likelihood !== a.likelihood || source !== a.source ? { adjustedByServer: true } : {}),
    });
  }
  for (const [slug, ref] of refAllergens) {
    if (merged.has(slug)) continue;
    const known = allergenBySlug.get(slug);
    if (!known) continue;
    result.push({
      allergen: slug,
      name: known.name,
      likelihood: ref.level === "contains" ? "high" : "possible",
      reason: `Allergy Africa's database links this allergen to: ${ref.reasons.join("; ")}.`,
      source: "database",
      confidence: null,
      relatedIngredients: [],
      matchesAvoidList: avoidSet.has(slug),
      addedByServer: true,
    });
  }
  result.sort((x, y) => Number(y.matchesAvoidList) - Number(x.matchesAvoidList) || LIKELIHOOD_RANK[y.likelihood] - LIKELIHOOD_RANK[x.likelihood]);

  // 4. Warnings: emergency first, then the user's avoid list, then the model's, then fixed caveats.
  const warnings = [];
  const symptoms = symptomsInInput || r.userReportsSymptoms;
  if (symptoms) warnings.push(FIXED_WARNINGS.emergencyNow);
  const avoidHits = result.filter((a) => a.matchesAvoidList);
  if (avoidHits.length) {
    warnings.push({
      code: "avoid_match",
      severity: "high",
      message: `This may contain ${avoidHits.map((a) => (a.englishName ?? a.name)).join(", ")}, which you said you avoid.`,
    });
  }
  if (!result.length) warnings.push(FIXED_WARNINGS.noAllergens);
  for (const w of r.safetyWarnings) {
    const message = clean(w);
    if (message) warnings.push({ code: "ai", severity: "warning", message });
  }
  warnings.push(FIXED_WARNINGS.noGuarantee);
  if (!symptoms) warnings.push(FIXED_WARNINGS.emergencyGuidance);
  const localTerms = mode === "local_language" || reference.ingredients.some((i) => i.termLanguage && i.termLanguage !== "en") || r.ingredientExplanations.length > 0;
  if (!english || localTerms) warnings.push(FIXED_WARNINGS.translation);
  if (!english) warnings.push(FIXED_WARNINGS.unfilteredLanguage);
  if (injectionSuspected) warnings.push(FIXED_WARNINGS.instructionsIgnored);
  const usedReference = [...reference.dishes.filter((d) => !d.candidate), ...reference.ingredients];
  if (usedReference.some((x) => x.reviewStatus !== "verified")) warnings.push(FIXED_WARNINGS.unreviewedData);
  if (claimsRemoved) warnings.push(FIXED_WARNINGS.safetyClaimRemoved);

  const summary =
    summaryClean ||
    (result.length
      ? `Possible allergens: ${result.map((a) => a.englishName ?? a.name).join(", ")}. Confirm every ingredient with the cook.`
      : "No allergens were identified from the information given. That does not mean the food is safe.");

  const matchedDish = reference.dishes.find((d) => !d.candidate);
  return {
    summary,
    identifiedDish: stripLinks(r.identifiedDish).trim() || matchedDish?.name || "",
    detectedIngredients,
    allergens: result,
    uncertainIngredients: r.uncertainIngredients.map((u) => ({ term: stripLinks(u.term), reason: clean(u.reason) })),
    crossContaminationRisks: r.crossContaminationRisks.map((c) => ({ risk: clean(c.risk), explanation: clean(c.explanation) })).filter((c) => c.risk || c.explanation),
    ingredientExplanations: r.ingredientExplanations.map((e) => ({ term: stripLinks(e.term), language: stripLinks(e.language), meaning: clean(e.meaning), allergenNote: clean(e.allergenNote) })),
    recipeVariations: r.recipeVariations.map((v) => ({ variation: clean(v.variation), allergenImpact: clean(v.allergenImpact) })).filter((v) => v.variation),
    possibleSubstitutions: r.possibleSubstitutions.map((s) => ({ ingredient: stripLinks(s.ingredient), substitute: stripLinks(s.substitute), allergenImpact: clean(s.allergenImpact) })),
    questionsForVendor: r.questionsForVendor.map((q) => ({ question: stripLinks(q.question), english: stripLinks(q.english || q.question) })).filter((q) => q.question),
    safetyWarnings: warnings,
    emergency: Boolean(symptoms),
    answerLanguage: language.code,
    answerLanguageName: language.name,
    requiresHumanVerification: true,
    reference: {
      dishes: reference.dishes.map((d) => ({ slug: d.slug, name: d.name, candidate: d.candidate, reviewStatus: d.reviewStatus })),
      ingredients: reference.ingredients.map((i) => ({ slug: i.slug, name: i.name, matchedTerm: i.matchedTerm, termLanguage: i.termLanguage })),
    },
    disclaimer: DISCLAIMER,
    meta: { promptVersion: PROMPT_VERSION, safetyClaimsRemoved: claimsRemoved },
  };
}
