import { EXPORT_MAX_ROWS } from "../../lib/csv.js";
import { rangeCondition, resolveRange } from "../../lib/dateRange.js";
import { ROLE_RANK } from "../../config/permissions.js";
import { ApiError } from "../../lib/ApiError.js";
import { escapeRegex, normalizeText } from "../../lib/text.js";
import { AuditLog } from "../audit/audit.model.js";
import { notify } from "../notifications/notification.service.js";
import { communityStanding, toAuthor, User } from "../users/user.model.js";
import { TARGET_TYPES } from "./community.constants.js";
import { AUTHOR, toCommunityAuthor } from "./community.dto.js";
import { auditModeration, discussionTitle, notifyModeration, onFirstPublished, recountAnswer, recountQuestion } from "./community.events.js";
import { Answer, Comment, CommunityReport, MODELS, PostRevision, Question } from "./community.model.js";
import { screenText } from "./community.screen.js";

const page = (items, total, p, limit) => ({ items, meta: { page: p, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) } });

async function loadAny(type, id) {
  const post = await MODELS[type].findById(id).populate(AUTHOR).lean();
  if (!post || post.status === "deleted") throw ApiError.notFound("Post");
  return post;
}

async function recount(type, post) {
  if (type === "question") return recountQuestion(post._id);
  if (type === "comment") await recountAnswer(post.answer);
  await recountQuestion(post.question);
}

/** Closes the open reports on a post when a moderator acts on it, and tells the reporters. */
async function closeReports(type, post, { status, action, notes, actor }, logger) {
  const open = await CommunityReport.find({ targetType: type, target: post._id, status: { $in: ["open", "in_review"] } }).lean();
  if (!open.length) return 0;
  await CommunityReport.updateMany({ _id: { $in: open.map((r) => r._id) } }, { status, action, resolutionNotes: notes, handledBy: actor._id, handledAt: new Date() });
  const title = await discussionTitle(type, post);
  await Promise.all(open.map((r) => notify({ user: r.reporter, type: "report_update", question: r.question, text: title, data: { status, targetType: type } }, logger)));
  return open.length;
}

// ─── overview and queues ────────────────────────────────────────────────────

export async function summary() {
  const count = (model, filter) => model.countDocuments(filter);
  const flagged = { "safety.flag": { $in: ["reported", "flagged"] }, status: { $ne: "deleted" } };
  const [pq, pa, pc, fq, fa, fc, open, high, restricted] = await Promise.all([
    count(Question, { status: "pending" }),
    count(Answer, { status: "pending" }),
    count(Comment, { status: "pending" }),
    count(Question, flagged),
    count(Answer, flagged),
    count(Comment, flagged),
    count(CommunityReport, { status: { $in: ["open", "in_review"] } }),
    count(CommunityReport, { status: { $in: ["open", "in_review"] }, priority: "high" }),
    count(User, { "community.status": { $in: ["premoderated", "suspended"] }, $or: [{ "community.until": null }, { "community.until": { $gt: new Date() } }] }),
  ]);
  return {
    pending: { question: pq, answer: pa, comment: pc, total: pq + pa + pc },
    safety: { question: fq, answer: fa, comment: fc, total: fq + fa + fc },
    reports: { open, high },
    restrictedUsers: restricted,
  };
}

function toQueueItem(type, p, reportCounts) {
  return {
    type,
    id: String(p._id),
    status: p.status,
    title: type === "question" ? p.title : null,
    body: p.body ?? "",
    origin: p.origin ?? "human",
    author: toCommunityAuthor(p.author),
    questionId: String(type === "question" ? p._id : p.question),
    screening: p.screening?.flags ?? [],
    safety: { flag: p.safety?.flag ?? "none", note: p.safety?.note ?? "" },
    holdReasons: p.moderation?.holdReasons ?? [],
    reason: p.moderation?.reason ?? "",
    locked: type === "question" ? Boolean(p.locked) : undefined,
    openReports: reportCounts.get(String(p._id)) ?? 0,
    createdAt: p.createdAt,
    updatedAt: p.updatedAt,
  };
}

/** Moderation queue: held posts (`pending`), safety-flagged posts (`safety`), `hidden` or `rejected` ones. */
export async function queue({ type, view, q, page: p, limit }) {
  const filter =
    view === "safety" ? { "safety.flag": { $in: ["reported", "flagged"] }, status: { $ne: "deleted" } } : { status: view };
  if (q) filter[type === "question" ? "title" : "body"] = { $regex: escapeRegex(q), $options: "i" };
  const model = MODELS[type];
  const [items, total] = await Promise.all([model.find(filter).sort({ createdAt: 1 }).skip((p - 1) * limit).limit(limit).populate(AUTHOR).lean(), model.countDocuments(filter)]);
  const counts = await CommunityReport.aggregate([{ $match: { targetType: type, target: { $in: items.map((i) => i._id) }, status: { $in: ["open", "in_review"] } } }, { $group: { _id: "$target", n: { $sum: 1 } } }]);
  const reportCounts = new Map(counts.map((c) => [String(c._id), c.n]));
  return page(items.map((i) => toQueueItem(type, i, reportCounts)), total, p, limit);
}

/** Everything a moderator needs to decide on one post: the post, its discussion, edit history, reports and the author's standing. */
export async function getPost(type, id) {
  const post = await loadAny(type, id);
  const [revisions, reports, author, question] = await Promise.all([
    PostRevision.find({ targetType: type, target: post._id }).sort({ createdAt: -1 }).limit(50).populate("editor", "displayName avatar").lean(),
    CommunityReport.find({ targetType: type, target: post._id }).sort({ createdAt: -1 }).limit(100).populate("reporter", "displayName avatar").lean(),
    User.findById(post.author._id).select("displayName role community createdAt").lean(),
    type === "question" ? null : Question.findById(post.question).select("title status locked").lean(),
  ]);
  return {
    ...toQueueItem(type, post, new Map([[String(post._id), reports.filter((r) => ["open", "in_review"].includes(r.status)).length]])),
    answerId: type === "comment" ? String(post.answer) : null,
    question: question ? { id: String(question._id), title: question.title, status: question.status, locked: question.locked } : null,
    moderatorEdited: post.moderation?.editedAt ? { at: post.moderation.editedAt, reason: post.moderation.editReason } : null,
    revisions: revisions.map((r) => ({ id: String(r._id), editor: toAuthor(r.editor), byModerator: r.byModerator, reason: r.reason, previous: r.previous, createdAt: r.createdAt })),
    reports: reports.map(toReportDto),
    authorStanding: { id: String(author._id), displayName: author.displayName, role: author.role, joinedAt: author.createdAt, ...communityStanding(author) },
  };
}

// ─── decisions ──────────────────────────────────────────────────────────────

const TRANSITIONS = {
  approve: { from: ["pending"], to: "published", needsReason: false, audit: "approved" },
  reject: { from: ["pending"], to: "rejected", needsReason: true, audit: "rejected" },
  hide: { from: ["published", "pending"], to: "hidden", needsReason: true, audit: "hidden" },
  restore: { from: ["hidden", "rejected"], to: "published", needsReason: false, audit: "restored" },
};

/** approve | reject | hide | restore a post; lock | unlock a discussion. Every decision is audited and the author is told. */
export async function moderate(type, id, { action, reason = "" }, actor, ctx = {}) {
  const post = await loadAny(type, id);
  if (action === "lock" || action === "unlock") {
    if (type !== "question") throw ApiError.badRequest("Only discussions can be locked.");
    await Question.updateOne({ _id: post._id }, { locked: action === "lock" });
    await auditModeration(action === "lock" ? "locked" : "unlocked", { actor, type, post, ip: ctx.ip, details: { reason } }, ctx.logger);
    await notifyModeration(type, post, action, { actor, reason, logger: ctx.logger });
    return getPost(type, id);
  }
  const t = TRANSITIONS[action];
  if (!t.from.includes(post.status)) throw ApiError.conflict(`Can't ${action} a post that is ${post.status}.`, "INVALID_TRANSITION");
  if (t.needsReason && !reason.trim()) throw ApiError.validation([{ location: "body", path: "reason", message: "Give a reason. The author will see it." }]);
  const firstPublish = t.to === "published" && !post.publishedAt;
  await MODELS[type].updateOne(
    { _id: post._id },
    {
      status: t.to,
      "moderation.reason": t.to === "published" ? "" : reason.trim(),
      "moderation.by": actor._id,
      "moderation.at": new Date(),
      ...(t.to === "published" ? { "moderation.holdReasons": [] } : {}),
      ...(firstPublish ? { publishedAt: new Date() } : {}),
    },
  );
  await recount(type, post);
  if (firstPublish) await onFirstPublished(type, post, ctx);
  if (action === "hide") await closeReports(type, post, { status: "resolved", action: "content_hidden", notes: reason, actor }, ctx.logger);
  if (action === "approve" || action === "restore") await closeReports(type, post, { status: "dismissed", action: "none", notes: reason || `Post ${action === "approve" ? "approved" : "restored"} by a moderator.`, actor }, ctx.logger);
  await auditModeration(t.audit, { actor, type, post, ip: ctx.ip, details: { from: post.status, to: t.to, reason } }, ctx.logger);
  await notifyModeration(type, post, action, { actor, reason, logger: ctx.logger });
  return getPost(type, id);
}

/** Moderator edit (e.g. removing personal details or a dangerous sentence). The previous text is kept and the author told why. */
export async function moderatorEdit(type, id, { title, body, reason }, actor, ctx = {}) {
  const post = await loadAny(type, id);
  if (type !== "question" && title !== undefined) throw ApiError.badRequest("Only questions have a title.");
  if (post.origin === "ai" && body !== undefined) throw ApiError.badRequest("AI-generated answers can't be edited; hide the answer instead.");
  await PostRevision.create({ targetType: type, target: post._id, editor: actor._id, byModerator: true, reason, previous: { title: post.title, body: post.body } });
  const next = { title: title ?? post.title, body: body ?? post.body };
  const { flags } = screenText(...(type === "question" ? [next.title, next.body] : [next.body]));
  await MODELS[type].updateOne(
    { _id: post._id },
    {
      ...(title !== undefined ? { title } : {}),
      ...(body !== undefined ? { body } : {}),
      ...(type === "question" ? { searchText: normalizeText(`${next.title} ${next.body}`) } : {}),
      screening: { flags, checkedAt: new Date() },
      "moderation.editedBy": actor._id,
      "moderation.editedAt": new Date(),
      "moderation.editReason": reason,
    },
    { runValidators: true },
  );
  await auditModeration("edited", { actor, type, post, ip: ctx.ip, details: { reason, fields: [title !== undefined && "title", body !== undefined && "body"].filter(Boolean) } }, ctx.logger);
  await notifyModeration(type, post, "edit", { actor, reason, logger: ctx.logger });
  return getPost(type, id);
}

/** Marks a post as possible dangerous allergy misinformation (public warning with a note), or clears the warning. */
export async function setSafetyFlag(type, id, { flag, note = "" }, actor, ctx = {}) {
  const post = await loadAny(type, id);
  if (flag === "flagged" && !note.trim()) throw ApiError.validation([{ location: "body", path: "note", message: "Explain the concern. Readers see this note." }]);
  await MODELS[type].updateOne({ _id: post._id }, { "safety.flag": flag, "safety.note": flag === "flagged" ? note.trim() : "", "safety.by": actor._id, "safety.at": new Date() });
  await closeReports(type, post, flag === "flagged" ? { status: "resolved", action: "safety_flagged", notes: note, actor } : { status: "dismissed", action: "none", notes: note || "Reviewed: no dangerous misinformation found.", actor }, ctx.logger);
  await auditModeration(flag === "flagged" ? "safety_flagged" : "safety_cleared", { actor, type, post, ip: ctx.ip, details: { note } }, ctx.logger);
  if (flag === "flagged") await notifyModeration(type, post, "safety_flag", { actor, reason: note, logger: ctx.logger });
  return getPost(type, id);
}

// ─── reports ────────────────────────────────────────────────────────────────

function toReportDto(r) {
  return {
    id: String(r._id),
    targetType: r.targetType,
    targetId: String(r.target),
    questionId: r.question ? String(r.question) : null,
    targetAuthor: r.targetAuthor && typeof r.targetAuthor === "object" && r.targetAuthor.displayName ? toAuthor(r.targetAuthor) : null,
    reporter: r.reporter && typeof r.reporter === "object" && r.reporter.displayName ? toAuthor(r.reporter) : null,
    reason: r.reason,
    details: r.details,
    priority: r.priority,
    excerpt: r.excerpt,
    status: r.status,
    action: r.action,
    resolutionNotes: r.resolutionNotes,
    handledAt: r.handledAt,
    createdAt: r.createdAt,
  };
}

/** Reports, high priority first ("high" sorts before "normal"), oldest first. */
export async function listReports({ status, priority, reason, targetType, page: p, limit }) {
  const filter = {};
  if (status === "active") filter.status = { $in: ["open", "in_review"] };
  else if (status) filter.status = status;
  if (priority) filter.priority = priority;
  if (reason) filter.reason = reason;
  if (targetType) filter.targetType = targetType;
  const [items, total] = await Promise.all([
    CommunityReport.find(filter).sort({ priority: 1, createdAt: 1 }).skip((p - 1) * limit).limit(limit).populate("reporter", "displayName avatar").populate("targetAuthor", "displayName avatar").lean(),
    CommunityReport.countDocuments(filter),
  ]);
  return page(items.map(toReportDto), total, p, limit);
}

export async function updateReport(id, { status, action = "none", notes = "" }, actor, ctx = {}) {
  const report = await CommunityReport.findById(id).lean();
  if (!report) throw ApiError.notFound("Report");
  if (["resolved", "dismissed"].includes(status) && !notes.trim()) throw ApiError.validation([{ location: "body", path: "notes", message: "Add notes before closing a report." }]);
  await CommunityReport.updateOne({ _id: report._id }, { status, action, resolutionNotes: notes, handledBy: actor._id, handledAt: new Date() });
  if (["resolved", "dismissed"].includes(status)) {
    let title = "";
    if (report.question) title = (await Question.findById(report.question).select("title").lean())?.title ?? "";
    await notify({ user: report.reporter, type: "report_update", question: report.question, text: title, data: { status, targetType: report.targetType } }, ctx.logger);
  }
  await AuditLog.create({ action: "community.report_updated", actor: actor._id, target: report.targetAuthor, ip: ctx.ip, details: { report: String(report._id), status, action, reason: report.reason } });
  return toReportDto(await CommunityReport.findById(report._id).populate("reporter", "displayName avatar").populate("targetAuthor", "displayName avatar").lean());
}

// ─── members ────────────────────────────────────────────────────────────────

export async function listMembers({ q, standing, page: p, limit }) {
  const filter = {};
  if (standing === "restricted") Object.assign(filter, { "community.status": { $in: ["premoderated", "suspended"] }, $or: [{ "community.until": null }, { "community.until": { $gt: new Date() } }] });
  if (q) filter.displayName = { $regex: escapeRegex(q), $options: "i" };
  const [items, total] = await Promise.all([User.find(filter).sort({ "community.at": -1, displayName: 1 }).skip((p - 1) * limit).limit(limit).select("displayName avatar role community createdAt status").lean(), User.countDocuments(filter)]);
  return page(items.map((u) => ({ ...toAuthor(u), role: u.role, accountStatus: u.status, joinedAt: u.createdAt, standing: communityStanding(u) })), total, p, limit);
}

export async function getMember(id) {
  const u = await User.findById(id).select("displayName avatar role community createdAt status").lean();
  if (!u) throw ApiError.notFound("Member");
  const [questions, answers, comments, hidden, reportsAgainst, history] = await Promise.all([
    Question.countDocuments({ author: u._id, status: { $ne: "deleted" } }),
    Answer.countDocuments({ author: u._id, status: { $ne: "deleted" } }),
    Comment.countDocuments({ author: u._id, status: { $ne: "deleted" } }),
    Promise.all(TARGET_TYPES.map((t) => MODELS[t].countDocuments({ author: u._id, status: { $in: ["hidden", "rejected"] } }))).then((ns) => ns.reduce((a, b) => a + b, 0)),
    CommunityReport.find({ targetAuthor: u._id }).sort({ createdAt: -1 }).limit(20).populate("reporter", "displayName avatar").lean(),
    AuditLog.find({ target: u._id, action: /^community\./ }).sort({ createdAt: -1 }).limit(30).populate("actor", "displayName avatar").lean(),
  ]);
  return {
    ...toAuthor(u),
    role: u.role,
    accountStatus: u.status,
    joinedAt: u.createdAt,
    standing: { ...communityStanding(u), setAt: u.community?.at ?? null },
    counts: { questions, answers, comments, removed: hidden },
    reports: reportsAgainst.map(toReportDto),
    history: history.map((h) => ({ id: String(h._id), action: h.action, actor: toAuthor(h.actor), details: h.details ?? null, createdAt: h.createdAt })),
  };
}

/**
 * Sets a member's community standing: premoderated (every post needs approval) or suspended (read
 * only), optionally until a date. Moderators can only restrict members ranked below them; signing-in
 * suspension stays with admins (/admin/users).
 */
export async function setStanding(id, { status, until, reason }, actor, ctx = {}) {
  const target = await User.findById(id).select("role community displayName").lean();
  if (!target) throw ApiError.notFound("Member");
  if (String(target._id) === String(actor._id)) throw ApiError.forbidden("You can't change your own standing.");
  if ((ROLE_RANK[target.role] ?? 0) >= (ROLE_RANK[actor.role] ?? 0)) throw ApiError.forbidden("You can only restrict members ranked below you.");
  if (status !== "active" && !reason?.trim()) throw ApiError.validation([{ location: "body", path: "reason", message: "Give a reason. The member will see it." }]);
  if (until && new Date(until) <= new Date()) throw ApiError.validation([{ location: "body", path: "until", message: "Choose a date in the future." }]);
  const previous = communityStanding(target);
  await User.updateOne({ _id: target._id }, { community: { status, until: status === "active" ? null : (until ?? null), reason: status === "active" ? "" : reason.trim(), by: actor._id, at: new Date() } });
  await AuditLog.create({ action: "community.standing_changed", actor: actor._id, target: target._id, ip: ctx.ip, details: { from: previous.status, to: status, until: until ?? null, reason } });
  await notify({ user: target._id, type: "community_standing", data: { status, until: until ?? null, reason: status === "active" ? "" : reason } }, ctx.logger);
  return getMember(id);
}

// ─── log ────────────────────────────────────────────────────────────────────

/** Moderation audit log (community.* actions), readable by moderators who don't hold audit:view. */
export async function moderationLog({ action, user, page: p, limit }) {
  const filter = { action: action ? `community.${action}` : /^community\./ };
  if (user) filter.$or = [{ actor: user }, { target: user }];
  const [items, total] = await Promise.all([
    AuditLog.find(filter).sort({ createdAt: -1 }).skip((p - 1) * limit).limit(limit).populate("actor", "displayName avatar").populate("target", "displayName avatar").lean(),
    AuditLog.countDocuments(filter),
  ]);
  return page(items.map((e) => ({ id: String(e._id), action: e.action, actor: toAuthor(e.actor), target: toAuthor(e.target), details: e.details ?? null, createdAt: e.createdAt })), total, p, limit);
}


/**
 * The same decision on many posts of one type (e.g. approve ten held answers). Each post goes through
 * moderate(), so reasons, notifications and audit entries are exactly as for one post.
 */
export async function bulkModerate({ type, ids, action, reason = "" }, actor, ctx = {}) {
  const results = [];
  for (const id of [...new Set(ids)]) {
    try {
      await moderate(type, id, { action, reason }, actor, ctx);
      results.push({ id, ok: true });
    } catch (err) {
      results.push({ id, ok: false, code: err.code ?? "ERROR", message: err.status ? err.message : "Couldn't apply the decision" });
    }
  }
  return { results, succeeded: results.filter((r) => r.ok).length, failed: results.filter((r) => !r.ok).length };
}

/** Questions for CSV export (moderators): status, counts and dates; no answer text. */
export async function questionsForExport({ status, q, from, to }) {
  const filter = { status: status ?? { $ne: "deleted" } };
  if (q) filter.title = { $regex: escapeRegex(q), $options: "i" };
  const created = rangeCondition(resolveRange({ from, to }));
  if (created) filter.createdAt = created;
  const rows = await Question.find(filter).sort({ createdAt: -1 }).limit(EXPORT_MAX_ROWS + 1).populate({ path: "author", select: "displayName" }).lean();
  return rows.map((r) => ({
    id: String(r._id),
    title: r.title,
    status: r.status,
    category: r.category,
    language: r.language,
    answers: r.answerCount ?? 0,
    views: r.viewCount ?? 0,
    locked: Boolean(r.locked),
    safetyFlag: r.safety?.flag ?? "none",
    author: r.author?.displayName ?? "",
    createdAt: r.createdAt,
    lastActivityAt: r.lastActivityAt ?? null,
  }));
}
