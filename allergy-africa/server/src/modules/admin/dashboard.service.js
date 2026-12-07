import { hasPermission } from "../../config/permissions.js";
import { daysBetween, resolveRange } from "../../lib/dateRange.js";
import { Allergen } from "../allergens/allergen.model.js";
import { AiAnalysis, AiUsageLog } from "../ai/ai.model.js";
import { EducationalArticle } from "../articles/article.model.js";
import { Session } from "../auth/session.model.js";
import { Answer, Comment, CommunityReport, Question } from "../community/community.model.js";
import { Dish } from "../dishes/dish.model.js";
import { SiteFeedback } from "../feedback/feedback.model.js";
import { IngredientSynonym } from "../ingredients/synonym.model.js";
import { Ingredient } from "../ingredients/ingredient.model.js";
import { DishTranslation } from "../languages/dishTranslation.model.js";
import { Language } from "../languages/language.model.js";
import { Translation } from "../languages/translation.model.js";
import { User } from "../users/user.model.js";
import { Vendor } from "../vendors/vendor.model.js";
import { VendorReport } from "../vendors/vendorFeedback.model.js";

export const ACTIVE_USER_DAYS = 30;
const DAY_MS = 86_400_000;
const VENDOR_STAFF = ["vendor:verify", "vendor:verify_claims", "vendor:manage_any"];

/** Which dashboard blocks a role may see. The server leaves out every block the role can't see. */
export function dashboardScopes(role) {
  const can = (p) => hasPermission(role, p);
  return {
    users: can("user:manage"),
    content: can("content:write"),
    ai: can("ai:view"),
    vendors: VENDOR_STAFF.some(can),
    community: can("moderation:manage"),
    reports: can("moderation:manage") || can("vendor:verify"),
    translations: can("translation:write"),
    feedback: can("feedback:manage"),
  };
}

const byKey = (rows) => Object.fromEntries(rows.map((r) => [r._id ?? "none", r.n]));
const groupCount = (model, field, match = {}) => model.aggregate([{ $match: match }, { $group: { _id: `$${field}`, n: { $sum: 1 } } }]).then(byKey);
const inRange = (from, to) => ({ $gte: from, $lt: to });
const sum = (obj) => Object.values(obj).reduce((a, b) => a + b, 0);

/** Members active in the last 30 days: signed in, or used a session (sessions refresh while the site is open). */
async function activeUsers() {
  const since = new Date(Date.now() - ACTIVE_USER_DAYS * DAY_MS);
  const [byLogin, bySession] = await Promise.all([User.distinct("_id", { status: "active", lastLoginAt: { $gte: since } }), Session.distinct("user", { lastUsedAt: { $gte: since } })]);
  const ids = new Set([...byLogin, ...bySession].map(String));
  if (!bySession.length) return ids.size;
  // Session users must still be active accounts.
  return User.countDocuments({ _id: { $in: [...ids] }, status: "active" });
}

async function usersBlock(range) {
  const [total, byStatus, byRole, verified, active, newInRange] = await Promise.all([
    User.estimatedDocumentCount(),
    groupCount(User, "status"),
    groupCount(User, "role"),
    User.countDocuments({ emailVerifiedAt: { $ne: null } }),
    activeUsers(),
    User.countDocuments({ createdAt: inRange(range.from, range.to) }),
  ]);
  return { total, active, activeWindowDays: ACTIVE_USER_DAYS, newInRange, verified, byStatus, byRole };
}

async function contentBlock() {
  const statuses = (model) => groupCount(model, "status");
  const verification = (model) => groupCount(model, "verification.status");
  const [dishes, dishVerification, ingredients, ingredientVerification, allergens, articles] = await Promise.all([
    statuses(Dish),
    verification(Dish),
    statuses(Ingredient),
    verification(Ingredient),
    statuses(Allergen),
    statuses(EducationalArticle),
  ]);
  const block = (byStatus, byVerification) => ({ total: sum(byStatus), published: byStatus.published ?? 0, byStatus, ...(byVerification ? { byVerification } : {}) });
  return { dishes: block(dishes, dishVerification), ingredients: block(ingredients, ingredientVerification), allergens: block(allergens), articles: block(articles) };
}

async function aiBlock(range) {
  const [total, inRangeCount, [usage], [feedback]] = await Promise.all([
    AiAnalysis.estimatedDocumentCount(),
    AiAnalysis.countDocuments({ createdAt: inRange(range.from, range.to) }),
    AiUsageLog.aggregate([
      { $match: { createdAt: inRange(range.from, range.to) } },
      {
        $group: {
          _id: null,
          requests: { $sum: 1 },
          failed: { $sum: { $cond: [{ $eq: ["$status", "error"] }, 1, 0] } },
          totalTokens: { $sum: "$totalTokens" },
          cost: { $sum: { $ifNull: ["$cost", 0] } },
          currencies: { $addToSet: "$costCurrency" },
        },
      },
    ]),
    AiAnalysis.aggregate([
      { $match: { "feedback.rating": { $exists: true }, "feedback.updatedAt": inRange(range.from, range.to) } },
      { $group: { _id: null, helpful: { $sum: { $cond: [{ $eq: ["$feedback.rating", "helpful"] }, 1, 0] } }, notHelpful: { $sum: { $cond: [{ $eq: ["$feedback.rating", "not_helpful"] }, 1, 0] } } } },
    ]),
  ]);
  return {
    // Signed-in members' checks are kept until they delete them; guests' expire, so this is what is stored now.
    analyses: { stored: total, inRange: inRangeCount },
    usage: {
      requests: usage?.requests ?? 0,
      failed: usage?.failed ?? 0,
      totalTokens: usage?.totalTokens ?? 0,
      cost: Number((usage?.cost ?? 0).toFixed(6)),
      costCurrency: usage?.currencies?.filter(Boolean).join(", ") || null,
    },
    feedback: { helpful: feedback?.helpful ?? 0, notHelpful: feedback?.notHelpful ?? 0 },
  };
}

async function vendorsBlock(range) {
  const [byListing, byIdentity, newInRange] = await Promise.all([groupCount(Vendor, "listing.status"), groupCount(Vendor, "identity.status"), Vendor.countDocuments({ createdAt: inRange(range.from, range.to) })]);
  return {
    total: sum(byListing),
    approved: byListing.approved ?? 0,
    verified: byIdentity.verified ?? 0, // business identity checked by staff (not an allergen-safety label)
    pendingApproval: byListing.pending ?? 0,
    identityPending: byIdentity.pending ?? 0,
    newInRange,
    byListing,
  };
}

async function communityBlock(range) {
  const [questions, answers, questionsInRange, answersInRange, pendingQ, pendingA, pendingC] = await Promise.all([
    groupCount(Question, "status", { status: { $ne: "deleted" } }),
    Answer.countDocuments({ status: "published" }),
    Question.countDocuments({ createdAt: inRange(range.from, range.to), status: { $ne: "deleted" } }),
    Answer.countDocuments({ createdAt: inRange(range.from, range.to), status: { $ne: "deleted" } }),
    Question.countDocuments({ status: "pending" }),
    Answer.countDocuments({ status: "pending" }),
    Comment.countDocuments({ status: "pending" }),
  ]);
  return {
    questions: { total: sum(questions), published: questions.published ?? 0, inRange: questionsInRange, byStatus: questions },
    answers: { published: answers, inRange: answersInRange },
    awaitingApproval: pendingQ + pendingA + pendingC,
  };
}

async function reportsBlock(role) {
  const open = { status: { $in: ["open", "in_review"] } };
  const out = {};
  if (hasPermission(role, "moderation:manage")) {
    const [n, high] = await Promise.all([CommunityReport.countDocuments(open), CommunityReport.countDocuments({ ...open, priority: "high" })]);
    out.community = { open: n, highPriority: high };
  }
  if (hasPermission(role, "vendor:verify")) {
    const [n, high] = await Promise.all([VendorReport.countDocuments(open), VendorReport.countDocuments({ ...open, priority: "high" })]);
    out.vendors = { open: n, highPriority: high };
  }
  out.open = (out.community?.open ?? 0) + (out.vendors?.open ?? 0);
  out.highPriority = (out.community?.highPriority ?? 0) + (out.vendors?.highPriority ?? 0);
  return out;
}

async function translationsBlock() {
  const [phrases, dishes, names, languages] = await Promise.all([
    groupCount(Translation, "review.status"),
    groupCount(DishTranslation, "review.status"),
    groupCount(IngredientSynonym, "review.status", { language: { $nin: ["en", null] } }),
    Language.countDocuments({}),
  ]);
  const total = {};
  for (const src of [phrases, dishes, names]) for (const [k, v] of Object.entries(src)) total[k] = (total[k] ?? 0) + v;
  const nativeVerified = (await Promise.all([Translation, DishTranslation].map((m) => m.countDocuments({ "review.nativeSpeaker.verified": true })))).reduce((a, b) => a + b, 0);
  return {
    languages,
    total: sum(total),
    byStatus: { unreviewed: total.unreviewed ?? 0, approved: total.approved ?? 0, needs_revision: total.needs_revision ?? 0, rejected: total.rejected ?? 0 },
    nativeSpeakerVerified: nativeVerified,
    bySource: { phrases: sum(phrases), dishNames: sum(dishes), ingredientNames: sum(names) },
  };
}

async function feedbackBlock(range) {
  const [byStatus, inRangeCount] = await Promise.all([groupCount(SiteFeedback, "status"), SiteFeedback.countDocuments({ createdAt: inRange(range.from, range.to) })]);
  return { new: byStatus.new ?? 0, inReview: byStatus.in_review ?? 0, inRange: inRangeCount, total: sum(byStatus) };
}

const perDay = (model, dateField, match = {}) => (range) =>
  model.aggregate([
    { $match: { ...match, [dateField]: inRange(range.from, range.to) } },
    { $group: { _id: { $dateToString: { format: "%Y-%m-%d", date: `$${dateField}` } }, n: { $sum: 1 } } },
  ]).then(byKey);

/** Daily series for the chart and the CSV report, limited to what the role may see. */
async function dailySeries(scopes, range) {
  const jobs = {};
  if (scopes.users) jobs.registrations = perDay(User, "createdAt")(range);
  if (scopes.ai) {
    jobs.aiAnalyses = perDay(AiAnalysis, "createdAt")(range);
    jobs.aiCost = AiUsageLog.aggregate([
      { $match: { createdAt: inRange(range.from, range.to) } },
      { $group: { _id: { $dateToString: { format: "%Y-%m-%d", date: "$createdAt" } }, n: { $sum: { $ifNull: ["$cost", 0] } } } },
    ]).then(byKey);
  }
  if (scopes.community) {
    jobs.questions = perDay(Question, "createdAt", { status: { $ne: "deleted" } })(range);
    jobs.answers = perDay(Answer, "createdAt", { status: { $ne: "deleted" } })(range);
    jobs.communityReports = perDay(CommunityReport, "createdAt")(range);
  }
  if (scopes.vendors) jobs.vendorRegistrations = perDay(Vendor, "createdAt")(range);
  if (hasPermission(scopes.role, "vendor:verify")) jobs.vendorReports = perDay(VendorReport, "createdAt")(range);
  if (scopes.feedback) jobs.feedback = perDay(SiteFeedback, "createdAt")(range);
  const keys = Object.keys(jobs);
  const values = await Promise.all(Object.values(jobs));
  const maps = Object.fromEntries(keys.map((k, i) => [k, values[i]]));
  return {
    metrics: keys,
    days: daysBetween(range.from, range.to).map((day) => ({ day, ...Object.fromEntries(keys.map((k) => [k, k === "aiCost" ? Number((maps[k][day] ?? 0).toFixed(6)) : (maps[k][day] ?? 0)])) })),
  };
}

/** GET /admin/dashboard: live counts from MongoDB, for the blocks the viewer's role allows. */
export async function dashboard(user, query) {
  const range = resolveRange(query, { defaultDays: 30, maxDays: 366 });
  const scopes = dashboardScopes(user.role);
  const jobs = {
    users: scopes.users && usersBlock(range),
    content: scopes.content && contentBlock(),
    ai: scopes.ai && aiBlock(range),
    vendors: scopes.vendors && vendorsBlock(range),
    community: scopes.community && communityBlock(range),
    reports: scopes.reports && reportsBlock(user.role),
    translations: scopes.translations && translationsBlock(),
    feedback: scopes.feedback && feedbackBlock(range),
    series: dailySeries({ ...scopes, role: user.role }, range),
  };
  const entries = Object.entries(jobs).filter(([, v]) => v);
  const values = await Promise.all(entries.map(([, v]) => v));
  return {
    range: { from: range.from.toISOString().slice(0, 10), to: new Date(range.to.getTime() - DAY_MS).toISOString().slice(0, 10) },
    generatedAt: new Date().toISOString(),
    scopes,
    ...Object.fromEntries(entries.map(([k], i) => [k, values[i]])),
  };
}

/** Daily rows for the date-based CSV report. */
export async function dailyReport(user, query) {
  const range = resolveRange(query, { defaultDays: 30, maxDays: 366 });
  const scopes = dashboardScopes(user.role);
  return dailySeries({ ...scopes, role: user.role }, range);
}

export const METRIC_LABELS = Object.freeze({
  registrations: "New registrations",
  aiAnalyses: "AI analyses",
  aiCost: "AI cost",
  questions: "Community questions",
  answers: "Community answers",
  communityReports: "Community reports",
  vendorRegistrations: "Vendor registrations",
  vendorReports: "Vendor reports",
  feedback: "User feedback",
});
