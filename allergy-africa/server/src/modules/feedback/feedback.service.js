import { ApiError } from "../../lib/ApiError.js";
import { EXPORT_MAX_ROWS } from "../../lib/csv.js";
import { rangeCondition, resolveRange } from "../../lib/dateRange.js";
import { paginate } from "../../lib/pagination.js";
import { escapeRegex } from "../../lib/text.js";
import { audit } from "../audit/audit.model.js";
import { toAuthor } from "../users/user.model.js";
import { SiteFeedback } from "./feedback.model.js";

export async function submitFeedback({ category, message, page = "", email = "" }, user) {
  const doc = await SiteFeedback.create({ user: user?._id ?? null, email: user ? "" : email, category, message, page });
  return { id: String(doc._id), status: doc.status, createdAt: doc.createdAt };
}

function filterFor({ q, status, category, from, to }) {
  const filter = {};
  if (status) filter.status = status;
  if (category) filter.category = category;
  const created = rangeCondition(resolveRange({ from, to }));
  if (created) filter.createdAt = created;
  if (q) filter.message = { $regex: escapeRegex(q), $options: "i" };
  return filter;
}

const populate = [
  { path: "user", select: "displayName avatar email role" },
  { path: "handledBy", select: "displayName avatar" },
];

function toDto(f) {
  return {
    id: String(f._id),
    category: f.category,
    message: f.message,
    page: f.page || null,
    status: f.status,
    staffNotes: f.staffNotes,
    // Staff need a way to reply: the member's account email, or the address a guest gave.
    from: f.user ? { ...toAuthor(f.user), email: f.user.email ?? null, guest: false } : { id: null, displayName: "Visitor", email: f.email || null, guest: true },
    handledBy: f.handledBy ? toAuthor(f.handledBy) : null,
    handledAt: f.handledAt,
    createdAt: f.createdAt,
  };
}

export async function listFeedback(query) {
  const { items, meta } = await paginate(SiteFeedback, filterFor(query), { page: query.page, limit: query.limit, sort: { createdAt: -1 }, populate });
  const counts = await SiteFeedback.aggregate([{ $group: { _id: "$status", n: { $sum: 1 } } }]);
  return { items: items.map(toDto), meta: { ...meta, counts: Object.fromEntries(counts.map((c) => [c._id, c.n])) } };
}

export async function feedbackForExport(query) {
  const rows = await SiteFeedback.find(filterFor(query)).sort({ createdAt: -1 }).limit(EXPORT_MAX_ROWS + 1).populate(populate).lean();
  return rows.map(toDto);
}

export async function updateFeedback(id, { status, staffNotes }, actor, meta, ctx) {
  const before = await SiteFeedback.findById(id).lean();
  if (!before) throw ApiError.notFound("Feedback");
  const set = { handledBy: actor._id, handledAt: new Date() };
  if (status) set.status = status;
  if (staffNotes !== undefined) set.staffNotes = staffNotes;
  await SiteFeedback.updateOne({ _id: id }, { $set: set });
  await audit("feedback.updated", { actor: actor._id, ip: meta.ip, details: { id: String(id), from: before.status, to: status ?? before.status } }, ctx.logger);
  return toDto(await SiteFeedback.findById(id).populate(populate).lean());
}

export async function bulkUpdate({ ids, status }, actor, meta, ctx) {
  const res = await SiteFeedback.updateMany({ _id: { $in: ids } }, { $set: { status, handledBy: actor._id, handledAt: new Date() } });
  await audit("feedback.bulk_updated", { actor: actor._id, ip: meta.ip, details: { ids, status, updated: res.modifiedCount } }, ctx.logger);
  return { matched: res.matchedCount, updated: res.modifiedCount };
}

export async function deleteFeedback(id, actor, meta, ctx) {
  const doc = await SiteFeedback.findByIdAndDelete(id).lean();
  if (!doc) throw ApiError.notFound("Feedback");
  await audit("feedback.deleted", { actor: actor._id, ip: meta.ip, details: { id: String(id), category: doc.category } }, ctx.logger);
}
