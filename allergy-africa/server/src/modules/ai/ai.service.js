import { timingSafeEqual } from "node:crypto";
import mongoose from "mongoose";
import { getSettings } from "../platform/settings.service.js";
import { compareAnalysis } from "../personal/personal.match.js";
import { loadProfile } from "../personal/personal.service.js";
import { ApiError } from "../../lib/ApiError.js";
import { resolveRange } from "../../lib/dateRange.js";
import { paginate } from "../../lib/pagination.js";
import { Allergen } from "../allergens/allergen.model.js";
import { generateOpaqueToken, hashToken } from "../auth/tokens.js";
import { approvedGlossary, getActiveLanguage, phrasesForAnswer } from "../languages/language.service.js";
import { Translation } from "../languages/translation.model.js";
import { aiError, AiError } from "./ai.gateway.js";
import { findReferenceMatches, referenceAllergens } from "./ai.grounding.js";
import { describesSymptoms, detectInjection, inputDelimiter, sanitiseInput, stripLinks } from "./ai.guard.js";
import { AiAnalysis, AiUsageLog } from "./ai.model.js";
import { postProcessAnalysis } from "./ai.postprocess.js";
import { buildAnalyzeSystemPrompt, buildAnalyzeUserMessage, buildTranslateSystemPrompt, PROMPT_VERSION, TRANSLATE_PROMPT_VERSION } from "./ai.prompts.js";
import { analysisJsonSchema, analysisZodSchema } from "./ai.validation.js";

const DAY_MS = 24 * 60 * 60 * 1000;

// ─── usage logging and cost cap ─────────────────────────────────────────────

/** Adds up usage and cost across the model calls of one request. */
export function tally(calls) {
  const sum = (k) => calls.reduce((n, c) => n + (c.usage?.[k] ?? 0), 0);
  const costs = calls.map((c) => c.cost).filter(Boolean);
  return {
    calls: calls.length,
    attempts: calls.reduce((n, c) => n + (c.attempts ?? 0), 0),
    promptTokens: sum("promptTokens"),
    completionTokens: sum("completionTokens"),
    totalTokens: sum("totalTokens"),
    cachedTokens: sum("cachedTokens"),
    reasoningTokens: sum("reasoningTokens"),
    cost: costs.length ? Number(costs.reduce((n, c) => n + c.amount, 0).toFixed(8)) : null,
    costCurrency: costs[0]?.currency ?? null,
    gatewayRequestId: calls.at(-1)?.gatewayRequestId ?? null,
    model: calls.at(-1)?.model ?? null,
  };
}

export async function logUsage(entry, { config, logger }) {
  try {
    await AiUsageLog.create({ ...entry, expiresAt: new Date(Date.now() + config.ai.usageLogDays * DAY_MS) });
    spend.at = 0; // refresh the cost-cap total on the next request
  } catch (err) {
    logger?.warn({ err: err.message }, "Could not record AI usage");
  }
}

const spend = { at: 0, total: 0 };
async function spentLast24h() {
  if (Date.now() - spend.at < 60_000) return spend.total;
  const [row] = await AiUsageLog.aggregate([{ $match: { createdAt: { $gte: new Date(Date.now() - DAY_MS) }, cost: { $ne: null } } }, { $group: { _id: null, total: { $sum: "$cost" } } }]);
  Object.assign(spend, { at: Date.now(), total: row?.total ?? 0 });
  return spend.total;
}

/**
 * Platform switches and the daily spending limit, checked before every AI call. The limit set by a
 * super administrator in Settings (when set) replaces the server's AI_DAILY_COST_LIMIT; 0 means none.
 */
export async function checkBudget(config) {
  const settings = await getSettings();
  if (!settings.aiChecksEnabled) throw new AiError(503, "AI_DISABLED", "The AI features are switched off at the moment. The food database still works.");
  const limit = settings.aiDailyCostLimit ?? config.ai.dailyCostLimit;
  if (!limit) return;
  if ((await spentLast24h()) >= limit) {
    throw new AiError(503, "AI_BUDGET_EXCEEDED", "The AI checker has reached its daily limit. Please try again later.");
  }
}

// ─── analysis ───────────────────────────────────────────────────────────────

async function aiLanguage(code) {
  const language = await getActiveLanguage(code, "aiAnswers");
  if (!language) throw ApiError.validation([{ location: "body", path: "answerLanguage", message: `AI answers are not available in "${code}"` }]);
  return language;
}

/**
 * Analyses a dish name, meal description, ingredient list or local-language text.
 * Steps: validate → sanitise and screen the text → cross-reference the database → call the model
 * (strict JSON schema) → validate the answer (one retry) → apply server safety rules → store and log.
 */
export async function analyze(input, { gateway, config, logger, user = null, requestId = null }) {
  const started = Date.now();
  const calls = [];
  const base = { operation: "analyze", user: user?._id ?? null, requestId, provider: gateway.provider, promptVersion: PROMPT_VERSION, mode: input.mode, answerLanguage: input.answerLanguage, inputChars: input.text.length };
  let injection = [];
  try {
    if (!gateway.configured) throw aiError(503, "AI_NOT_CONFIGURED");
    await checkBudget(config);

    const text = sanitiseInput(input.text);
    if (text.length < 3) throw ApiError.validation([{ location: "body", path: "text", message: "Please enter a dish, meal or ingredient list." }]);
    const [language, allergens] = await Promise.all([aiLanguage(input.answerLanguage), Allergen.find({ status: "published" }).sort({ order: 1 }).select("slug name").lean()]);
    const slugs = allergens.map((a) => a.slug);
    const unknownAvoid = input.avoid.filter((s) => !slugs.includes(s));
    if (unknownAvoid.length) throw ApiError.validation(unknownAvoid.map((s) => ({ location: "body", path: "avoid", message: `Unknown allergen "${s}"` })));

    injection = detectInjection(text);
    const symptomsInInput = describesSymptoms(text);
    const [reference, glossary] = await Promise.all([findReferenceMatches(text, { mode: input.mode }), approvedGlossary(language.code)]);
    const refAllergens = referenceAllergens(reference);
    const delimiter = inputDelimiter();
    const analysisId = new mongoose.Types.ObjectId();

    const request = {
      system: buildAnalyzeSystemPrompt({ language, allergens, mode: input.mode, delimiter, injectionSuspected: injection.length > 0, glossary }),
      user: buildAnalyzeUserMessage({ text, reference, delimiter, inputLanguage: input.inputLanguage, avoid: input.avoid }),
      schemaName: "allergen_analysis",
      jsonSchema: analysisJsonSchema(slugs),
      runId: String(analysisId),
    };
    const zodSchema = analysisZodSchema(slugs);

    let parsed = null;
    for (let i = 0; i < 2 && !parsed; i++) {
      try {
        const out = await gateway.generateJson(request);
        calls.push(out);
        const check = zodSchema.safeParse(out.data);
        if (check.success) parsed = check.data;
        else logger?.warn({ issues: check.error.issues.slice(0, 5).map((x) => `${x.path.join(".")}: ${x.message}`) }, "AI answer failed schema validation");
      } catch (err) {
        if (err instanceof AiError && err.meta?.usage) calls.push(err.meta);
        if (!(err instanceof AiError) || err.code !== "AI_BAD_OUTPUT" || i === 1) throw err; // only malformed answers are retried
      }
    }
    if (!parsed) throw aiError(502, "AI_BAD_OUTPUT");

    const result = postProcessAnalysis(parsed, { text, mode: input.mode, language, allergens, reference, refAllergens, avoid: input.avoid, injectionSuspected: injection.length > 0, symptomsInInput });
    // Allergy phrases from the language hub in the answer language, with their review status.
    result.languagePhrases = await phrasesForAnswer(language.code, {
      allergens: [...new Set([...result.allergens.filter((a) => a.allergen && a.likelihood !== "unknown").map((a) => a.allergen), ...input.avoid])],
      emergency: result.emergency,
    });
    const usage = tally(calls);
    const generatedAt = new Date();
    result.meta = { ...result.meta, model: usage.model ?? gateway.model, provider: gateway.provider, generatedAt: generatedAt.toISOString(), latencyMs: Date.now() - started };

    let feedbackToken = null;
    const save = input.saveToHistory;
    if (save) {
      feedbackToken = user ? null : generateOpaqueToken();
      await AiAnalysis.create({
        _id: analysisId,
        user: user?._id ?? null,
        guestTokenHash: feedbackToken ? hashToken(feedbackToken) : null,
        mode: input.mode,
        text,
        answerLanguage: language.code,
        inputLanguage: input.inputLanguage,
        avoid: input.avoid,
        result,
        model: result.meta.model,
        provider: gateway.provider,
        promptVersion: PROMPT_VERSION,
        injectionSuspected: injection.length > 0,
        expiresAt: user ? null : new Date(Date.now() + config.ai.guestHistoryDays * DAY_MS),
      });
    }
    await logUsage(
      { ...base, ...usage, analysis: save ? analysisId : null, status: "success", latencyMs: Date.now() - started, injectionSuspected: injection.length > 0, safetyClaimsRemoved: result.meta.safetyClaimsRemoved },
      { config, logger },
    );
    if (injection.length) logger?.warn({ patterns: injection, analysisId: String(analysisId) }, "Possible prompt injection in AI input");
    // Personal comparison: computed after storing, so the profile (and any severity) is not copied into history.
    const personal = user && input.useProfile ? await personalFor(user, result.allergens, allergens) : null;
    return { id: save ? String(analysisId) : null, saved: save, feedbackToken, createdAt: generatedAt.toISOString(), mode: input.mode, ...result, personal };
  } catch (err) {
    if (err instanceof ApiError && err.code === "VALIDATION_ERROR") throw err; // not an AI call: nothing to log
    const usage = tally(calls.length ? calls : err.meta ? [err.meta] : []);
    await logUsage(
      { ...base, ...usage, model: usage.model ?? gateway.model ?? null, status: "error", errorCode: err.code ?? "INTERNAL_ERROR", latencyMs: Date.now() - started, injectionSuspected: injection.length > 0 },
      { config, logger },
    );
    throw err;
  }
}

/** Compares analysis allergens with the member's saved allergy profile (see personal.match.js). */
async function personalFor(user, resultAllergens, allergens) {
  const profile = await loadProfile(user);
  return compareAnalysis(resultAllergens, profile, new Map(allergens.map((a) => [a.slug, a.name])));
}

// ─── history and feedback ───────────────────────────────────────────────────

const LIST_FIELDS = "mode text answerLanguage result.identifiedDish result.summary result.allergens.name result.allergens.likelihood result.allergens.matchesAvoidList result.emergency feedback.rating createdAt";

function toHistoryItem(doc, { full = false } = {}) {
  const item = {
    id: String(doc._id),
    createdAt: doc.createdAt,
    mode: doc.mode,
    text: full ? doc.text : doc.text.length > 160 ? `${doc.text.slice(0, 157)}…` : doc.text,
    answerLanguage: doc.answerLanguage,
    identifiedDish: doc.result?.identifiedDish ?? "",
    allergens: (doc.result?.allergens ?? []).map((a) => ({ name: a.name, likelihood: a.likelihood, matchesAvoidList: Boolean(a.matchesAvoidList) })),
    emergency: Boolean(doc.result?.emergency),
    feedback: doc.feedback ? (full ? doc.feedback : { rating: doc.feedback.rating }) : null,
  };
  if (full) Object.assign(item, { inputLanguage: doc.inputLanguage, avoid: doc.avoid, result: { id: String(doc._id), saved: true, feedbackToken: null, createdAt: doc.createdAt, mode: doc.mode, ...doc.result } });
  return item;
}

export async function listHistory(user, { page, limit }) {
  const { items, meta } = await paginate(AiAnalysis, { user: user._id }, { page, limit, sort: { createdAt: -1, _id: -1 }, select: LIST_FIELDS });
  return { items: items.map((d) => toHistoryItem(d)), meta };
}

export async function getHistoryItem(user, id) {
  const doc = await AiAnalysis.findOne({ _id: id, user: user._id }).lean();
  if (!doc) throw ApiError.notFound("Analysis");
  const item = toHistoryItem(doc, { full: true });
  // Compared with the profile as it is now (the stored check holds no personal comparison).
  const allergens = await Allergen.find({ status: "published" }).select("slug name").lean();
  const personal = await personalFor(user, doc.result?.allergens ?? [], allergens);
  item.result.personal = personal ? { ...personal, basis: "current_profile" } : null;
  return item;
}

export async function deleteHistoryItem(user, id) {
  const { deletedCount } = await AiAnalysis.deleteOne({ _id: id, user: user._id });
  if (!deletedCount) throw ApiError.notFound("Analysis");
}

export async function clearHistory(user) {
  const { deletedCount } = await AiAnalysis.deleteMany({ user: user._id });
  return { deleted: deletedCount };
}

const sameHash = (a, b) => Boolean(a && b) && a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

/** Records (or replaces) feedback. Owners only: the signed-in user, or a guest holding the analysis's token. */
export async function submitFeedback(id, { rating, issues, comment, feedbackToken }, user) {
  const doc = await AiAnalysis.findById(id).select("+guestTokenHash user feedback");
  const owns = doc && (doc.user ? user && String(doc.user) === String(user._id) : sameHash(doc.guestTokenHash, feedbackToken ? hashToken(feedbackToken) : null));
  if (!owns) throw ApiError.notFound("Analysis"); // don't reveal whether someone else's analysis exists
  const now = new Date();
  doc.feedback = { rating, issues: [...new Set(issues)], comment, createdAt: doc.feedback?.createdAt ?? now, updatedAt: now };
  await doc.save();
  return doc.feedback.toObject();
}

// ─── administration ─────────────────────────────────────────────────────────

/** Usage for the last `days` days, or for an explicit from/to range (UTC days, inclusive). */
export async function usageSummary({ days, from, to }) {
  const range = from || to ? resolveRange({ from, to }, { defaultDays: days, maxDays: 731 }) : { from: new Date(Date.now() - days * DAY_MS), to: null };
  const since = range.from ?? new Date(0);
  const created = { $gte: since, ...(range.to ? { $lt: range.to } : {}) };
  const match = { $match: { createdAt: created } };
  const totalsGroup = {
    requests: { $sum: 1 },
    succeeded: { $sum: { $cond: [{ $eq: ["$status", "success"] }, 1, 0] } },
    failed: { $sum: { $cond: [{ $eq: ["$status", "error"] }, 1, 0] } },
    promptTokens: { $sum: "$promptTokens" },
    completionTokens: { $sum: "$completionTokens" },
    totalTokens: { $sum: "$totalTokens" },
    cost: { $sum: { $ifNull: ["$cost", 0] } },
    avgLatencyMs: { $avg: "$latencyMs" },
    maxLatencyMs: { $max: "$latencyMs" },
    injectionSuspected: { $sum: { $cond: ["$injectionSuspected", 1, 0] } },
    safetyClaimsRemoved: { $sum: "$safetyClaimsRemoved" },
  };
  const [facets] = await AiUsageLog.aggregate([
    match,
    {
      $facet: {
        totals: [{ $group: { _id: null, ...totalsGroup, currencies: { $addToSet: "$costCurrency" } } }],
        byDay: [{ $group: { _id: { $dateToString: { format: "%Y-%m-%d", date: "$createdAt" } }, ...totalsGroup } }, { $sort: { _id: 1 } }],
        byModel: [{ $group: { _id: { model: "$model", currency: "$costCurrency" }, ...totalsGroup } }, { $sort: { requests: -1 } }],
        byOperation: [{ $group: { _id: "$operation", requests: { $sum: 1 } } }],
        errors: [{ $match: { status: "error" } }, { $group: { _id: "$errorCode", count: { $sum: 1 } } }, { $sort: { count: -1 } }],
      },
    },
  ]);
  const [feedback] = await AiAnalysis.aggregate([
    { $match: { "feedback.rating": { $exists: true }, "feedback.updatedAt": created } },
    {
      $facet: {
        ratings: [{ $group: { _id: "$feedback.rating", count: { $sum: 1 } } }],
        issues: [{ $unwind: "$feedback.issues" }, { $group: { _id: "$feedback.issues", count: { $sum: 1 } } }, { $sort: { count: -1 } }],
      },
    },
  ]);
  const round = ({ _id, cost, avgLatencyMs, ...rest }) => ({ ...rest, cost: Number((cost ?? 0).toFixed(6)), avgLatencyMs: Math.round(avgLatencyMs ?? 0) });
  const totals = facets.totals[0];
  return {
    days,
    since: since.toISOString(),
    until: range.to ? range.to.toISOString() : null,
    totals: totals ? { ...round(totals), costCurrency: totals.currencies.filter(Boolean).join(", ") || null } : null,
    byDay: facets.byDay.map((d) => ({ day: d._id, ...round(d) })),
    byModel: facets.byModel.map((m) => ({ model: m._id.model, costCurrency: m._id.currency, ...round(m) })),
    byOperation: Object.fromEntries(facets.byOperation.map((o) => [o._id, o.requests])),
    errors: facets.errors.map((e) => ({ code: e._id, count: e.count })),
    feedback: {
      helpful: feedback.ratings.find((r) => r._id === "helpful")?.count ?? 0,
      notHelpful: feedback.ratings.find((r) => r._id === "not_helpful")?.count ?? 0,
      issues: feedback.issues.map((i) => ({ issue: i._id, count: i.count })),
    },
  };
}

/** Analyses with feedback, newest first, for quality review by staff with ai:view. */
export async function listFeedback({ rating, issue, page, limit }) {
  const filter = { "feedback.rating": rating ?? { $exists: true } };
  if (issue) filter["feedback.issues"] = issue;
  const { items, meta } = await paginate(AiAnalysis, filter, {
    page,
    limit,
    sort: { "feedback.updatedAt": -1, _id: -1 },
    select: "user mode text answerLanguage model promptVersion result.summary result.identifiedDish result.allergens result.detectedIngredients feedback injectionSuspected createdAt",
    populate: { path: "user", select: "displayName" },
  });
  return {
    items: items.map((d) => ({
      id: String(d._id),
      createdAt: d.createdAt,
      user: d.user ? { id: String(d.user._id), displayName: d.user.displayName } : null,
      mode: d.mode,
      text: d.text,
      answerLanguage: d.answerLanguage,
      model: d.model,
      promptVersion: d.promptVersion,
      injectionSuspected: d.injectionSuspected,
      summary: d.result?.summary ?? "",
      identifiedDish: d.result?.identifiedDish ?? "",
      allergens: (d.result?.allergens ?? []).map((a) => ({ name: a.name, likelihood: a.likelihood, source: a.source })),
      detectedIngredients: (d.result?.detectedIngredients ?? []).map((i) => ({ name: i.name, basis: i.basis })),
      feedback: d.feedback,
    })),
    meta,
  };
}

// ─── language hub: AI-drafted phrase translations ───────────────────────────

const TRANSLATE_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["translations"],
  properties: {
    translations: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["key", "text", "backTranslation", "note"],
        properties: { key: { type: "string" }, text: { type: "string" }, backTranslation: { type: "string" }, note: { type: "string" } },
      },
    },
  },
};

/**
 * Drafts translations for the given allergy phrases (objects from AllergyPhrase) in `language`.
 * Every draft is stored with origin "ai_generated" and review "unreviewed"; the model may decline
 * a phrase (empty text) and those are reported as skipped. Nothing replaces an existing translation.
 */
export async function draftPhraseTranslations(language, phrases, { gateway, config, logger, user = null, requestId = null }) {
  const started = Date.now();
  const base = { operation: "translate_phrases", user: user?._id ?? null, requestId, provider: gateway.provider, promptVersion: TRANSLATE_PROMPT_VERSION, answerLanguage: language.code };
  if (!gateway.configured) throw aiError(503, "AI_NOT_CONFIGURED");
  if (!phrases.length) return { created: [], skipped: [] };
  try {
    await checkBudget(config);
    const delimiter = inputDelimiter();
    const payload = phrases.map((p) => ({ key: p.key, english: sanitiseInput(p.english), ...(p.context ? { context: sanitiseInput(p.context) } : {}) }));
    const out = await gateway.generateJson({
      system: buildTranslateSystemPrompt(language),
      user: `Translate each phrase into ${language.name}.\n<${delimiter}>\n${JSON.stringify(payload)}\n</${delimiter}>`,
      schemaName: "phrase_translations",
      jsonSchema: TRANSLATE_SCHEMA,
    });
    const wanted = new Map(phrases.map((p) => [p.key, p]));
    const created = [];
    const skipped = [];
    const seen = new Set();
    for (const t of out.data?.translations ?? []) {
      if (!wanted.has(t.key) || seen.has(t.key)) continue;
      seen.add(t.key);
      const text = stripLinks(String(t.text ?? "")).trim().slice(0, 1000);
      if (!text) {
        skipped.push({ key: t.key, reason: String(t.note || "The AI was not confident of a translation.").slice(0, 300) });
        continue;
      }
      try {
        const doc = await Translation.create({
          entityType: "phrase",
          key: t.key,
          language: language.code,
          dialect: null,
          text,
          backTranslation: stripLinks(String(t.backTranslation ?? "")).trim().slice(0, 1000),
          origin: "ai_generated",
          aiModel: out.model ?? gateway.model,
          review: { status: "unreviewed", notes: t.note ? `AI note: ${String(t.note).slice(0, 900)}` : "" },
          textBy: null,
          createdBy: user?._id ?? null,
          updatedBy: user?._id ?? null,
        });
        created.push({ key: t.key, id: String(doc._id), text });
      } catch (err) {
        if (err?.code !== 11000) throw err;
        skipped.push({ key: t.key, reason: "A translation was added meanwhile." });
      }
    }
    for (const key of wanted.keys()) if (!seen.has(key)) skipped.push({ key, reason: "The AI returned no translation for this phrase." });
    await logUsage({ ...base, ...tally([out]), status: "success", latencyMs: Date.now() - started, inputChars: JSON.stringify(payload).length }, { config, logger });
    return { created, skipped, model: out.model ?? gateway.model };
  } catch (err) {
    const usage = tally(err.meta ? [err.meta] : []);
    await logUsage({ ...base, ...usage, model: usage.model ?? gateway.model ?? null, status: "error", errorCode: err.code ?? "INTERNAL_ERROR", latencyMs: Date.now() - started }, { config, logger });
    throw err;
  }
}

