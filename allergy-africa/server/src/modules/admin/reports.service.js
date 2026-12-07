import { hasPermission } from "../../config/permissions.js";
import { ApiError } from "../../lib/ApiError.js";
import { EXPORT_MAX_ROWS } from "../../lib/csv.js";
import { rangeCondition, resolveRange } from "../../lib/dateRange.js";
import { CommunityReport } from "../community/community.model.js";
import { toAuthor } from "../users/user.model.js";
import { VendorReport } from "../vendors/vendorFeedback.model.js";

/**
 * One list of every report (community posts and members, vendor listings, dishes and feedback), for
 * triage. Each source is included only when the viewer may handle it: community reports need
 * moderation:manage, vendor reports vendor:verify. Reports are resolved on the source's own page,
 * where the moderation tools live; `link` points there.
 */
export function reportSources(role, source) {
  const allowed = [hasPermission(role, "moderation:manage") && "community", hasPermission(role, "vendor:verify") && "vendor"].filter(Boolean);
  if (source && source !== "all") {
    if (!allowed.includes(source)) throw ApiError.forbidden("You can't view reports from this source");
    return [source];
  }
  return allowed;
}

function filters({ status, priority, from, to }) {
  const f = {};
  if (status === "active" || !status) f.status = { $in: ["open", "in_review"] };
  else if (status !== "any") f.status = status;
  if (priority) f.priority = priority;
  const created = rangeCondition(resolveRange({ from, to }));
  if (created) f.createdAt = created;
  return f;
}

function communityDto(r) {
  const link = r.targetType === "user" ? `/admin/community/members/${r.target}` : `/admin/community/posts/${r.targetType}/${r.target}`;
  return {
    id: String(r._id),
    source: "community",
    targetType: r.targetType,
    target: r.excerpt || (r.targetType === "user" ? r.targetAuthor?.displayName ?? "Member" : ""),
    reason: r.reason,
    details: r.details,
    priority: r.priority,
    status: r.status,
    reporter: toAuthor(r.reporter),
    action: r.action,
    notes: r.resolutionNotes,
    createdAt: r.createdAt,
    handledAt: r.handledAt,
    link,
  };
}

function vendorDto(r) {
  const targetType = r.feedback ? "vendor_feedback" : r.dish ? "vendor_dish" : "vendor";
  const name = r.vendor?.name ?? "Vendor";
  return {
    id: String(r._id),
    source: "vendor",
    targetType,
    target: r.dish?.name ? `${name}: ${r.dish.name}` : r.feedback?.text ? `${name}: “${r.feedback.text.slice(0, 120)}”` : name,
    reason: r.reason,
    details: r.details,
    priority: r.priority,
    status: r.status,
    reporter: toAuthor(r.reporter),
    action: r.resolution?.action ?? "none",
    notes: r.resolution?.notes ?? "",
    createdAt: r.createdAt,
    handledAt: r.resolution?.at ?? null,
    link: r.vendor?._id ? `/admin/vendors/${r.vendor._id}` : "/admin/vendors/reports",
  };
}

const QUERIES = {
  community: (f, n) =>
    CommunityReport.find(f)
      .sort({ createdAt: -1 })
      .limit(n)
      .populate("reporter", "displayName avatar")
      .populate("targetAuthor", "displayName avatar")
      .lean()
      .then((rows) => rows.map(communityDto)),
  vendor: (f, n) =>
    VendorReport.find(f)
      .sort({ createdAt: -1 })
      .limit(n)
      .populate("vendor", "name slug")
      .populate("dish", "name")
      .populate("feedback", "text")
      .populate("reporter", "displayName avatar")
      .lean()
      .then((rows) => rows.map(vendorDto)),
};
const MODELS = { community: CommunityReport, vendor: VendorReport };

/** Newest first across sources. Each source returns its first page × limit rows, then they are merged. */
export async function listAllReports(role, query) {
  const sources = reportSources(role, query.source);
  const f = filters(query);
  const want = query.page * query.limit;
  const [lists, totals] = await Promise.all([Promise.all(sources.map((s) => QUERIES[s](f, want))), Promise.all(sources.map((s) => MODELS[s].countDocuments(f)))]);
  const merged = lists.flat().sort((a, b) => b.createdAt - a.createdAt);
  const total = totals.reduce((a, b) => a + b, 0);
  return {
    items: merged.slice((query.page - 1) * query.limit, want),
    meta: { page: query.page, limit: query.limit, total, totalPages: Math.max(1, Math.ceil(total / query.limit)), sources, bySource: Object.fromEntries(sources.map((s, i) => [s, totals[i]])) },
  };
}

export async function reportsForExport(role, query) {
  const sources = reportSources(role, query.source);
  const f = filters(query);
  const lists = await Promise.all(sources.map((s) => QUERIES[s](f, EXPORT_MAX_ROWS + 1)));
  return lists.flat().sort((a, b) => b.createdAt - a.createdAt).slice(0, EXPORT_MAX_ROWS + 1);
}
