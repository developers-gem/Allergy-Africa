import { ApiError } from "../../lib/ApiError.js";
import { EXPORT_MAX_ROWS } from "../../lib/csv.js";
import { rangeCondition, resolveRange } from "../../lib/dateRange.js";
import { paginate } from "../../lib/pagination.js";
import { escapeRegex } from "../../lib/text.js";
import { audit } from "../audit/audit.model.js";
import { toAuthor } from "../users/user.model.js";
import { AiAnalysis, AiUsageLog } from "./ai.model.js";

/**
 * Staff view of stored AI analyses (ai:view). Lists show a short excerpt of what was asked; opening one
 * shows the full text and answer and is recorded in the audit log, because members' checks can reveal
 * their allergies. The member's allergy profile is never stored with an analysis, so it never appears here.
 */
function filterFor({ q, mode, who, user, feedback, injection, emergency, from, to }) {
  const filter = {};
  if (mode) filter.mode = mode;
  if (user) filter.user = user;
  else if (who === "members") filter.user = { $ne: null };
  else if (who === "guests") filter.user = null;
  if (feedback === "any") filter["feedback.rating"] = { $exists: true };
  else if (feedback) filter["feedback.rating"] = feedback;
  if (injection === "true") filter.injectionSuspected = true;
  if (emergency === "true") filter["result.emergency"] = true;
  const created = rangeCondition(resolveRange({ from, to }));
  if (created) filter.createdAt = created;
  if (q) filter["result.identifiedDish"] = { $regex: escapeRegex(q), $options: "i" };
  return filter;
}

const LIST_SELECT = "user mode text answerLanguage model provider promptVersion injectionSuspected feedback.rating result.identifiedDish result.allergens result.emergency result.confidence createdAt expiresAt";

function toListItem(d) {
  return {
    id: String(d._id),
    createdAt: d.createdAt,
    user: d.user ? toAuthor(d.user) : null,
    guest: !d.user,
    mode: d.mode,
    excerpt: d.text.length > 100 ? `${d.text.slice(0, 97)}…` : d.text,
    answerLanguage: d.answerLanguage,
    identifiedDish: d.result?.identifiedDish ?? "",
    allergenCount: (d.result?.allergens ?? []).length,
    highLikelihood: (d.result?.allergens ?? []).filter((a) => a.likelihood === "high").map((a) => a.englishName ?? a.name),
    emergency: Boolean(d.result?.emergency),
    model: d.model,
    promptVersion: d.promptVersion,
    injectionSuspected: d.injectionSuspected,
    feedback: d.feedback?.rating ?? null,
    expiresAt: d.expiresAt,
  };
}

export async function listAnalyses(query) {
  const { items, meta } = await paginate(AiAnalysis, filterFor(query), {
    page: query.page,
    limit: query.limit,
    sort: { createdAt: -1, _id: -1 },
    select: LIST_SELECT,
    populate: { path: "user", select: "displayName avatar" },
  });
  return { items: items.map(toListItem), meta };
}

/** Metadata only: the export never contains what people typed or the AI's answer text. */
export async function analysesForExport(query) {
  const rows = await AiAnalysis.find(filterFor(query)).sort({ createdAt: -1, _id: -1 }).limit(EXPORT_MAX_ROWS + 1).select(LIST_SELECT).populate({ path: "user", select: "displayName avatar" }).lean();
  return rows.map(toListItem);
}

export async function getAnalysis(id, actor, meta, ctx) {
  const d = await AiAnalysis.findById(id).populate({ path: "user", select: "displayName avatar" }).lean();
  if (!d) throw ApiError.notFound("Analysis");
  const usage = await AiUsageLog.find({ analysis: d._id }).select("status errorCode latencyMs totalTokens cost costCurrency attempts calls safetyClaimsRemoved createdAt").lean();
  await audit("admin.ai_analysis_viewed", { actor: actor._id, target: d.user?._id ?? null, ip: meta.ip, details: { analysis: String(d._id) } }, ctx.logger);
  return {
    ...toListItem(d),
    text: d.text,
    inputLanguage: d.inputLanguage,
    avoid: d.avoid,
    provider: d.provider,
    result: d.result,
    feedback: d.feedback ?? null,
    usage: usage.map(({ _id, ...u }) => u),
  };
}

export async function deleteAnalysis(id, { reason }, actor, meta, ctx) {
  const d = await AiAnalysis.findByIdAndDelete(id).select("user").lean();
  if (!d) throw ApiError.notFound("Analysis");
  await AiUsageLog.updateMany({ analysis: d._id }, { analysis: null });
  await audit("admin.ai_analysis_deleted", { actor: actor._id, target: d.user ?? null, ip: meta.ip, details: { analysis: String(id), reason } }, ctx.logger);
}

/** Raw usage rows (no user text) for the cost report export. */
export async function usageForExport({ from, to, days }) {
  const range = resolveRange({ from, to }, { defaultDays: days ?? 30, maxDays: 731 });
  return AiUsageLog.find({ createdAt: rangeCondition(range) })
    .sort({ createdAt: -1 })
    .limit(EXPORT_MAX_ROWS + 1)
    .select("operation user status errorCode provider model promptVersion latencyMs promptTokens completionTokens totalTokens cost costCurrency injectionSuspected createdAt")
    .lean();
}
