import { EXPORT_MAX_ROWS } from "../../lib/csv.js";
import { hasPermission } from "../../config/permissions.js";
import { ApiError } from "../../lib/ApiError.js";
import { escapeRegex, normalizeText } from "../../lib/text.js";
import { AuditLog } from "../audit/audit.model.js";
import { toAuthor } from "../users/user.model.js";
import { loadDishes, refreshVendorIndex, toAdminDishDto, toAdminVendorDto, toVendorCardDto } from "./vendor.dto.js";
import { Vendor, VendorDish } from "./vendor.model.js";
import { log, readinessIssues, toFeedbackDto } from "./vendor.owner.service.js";
import { VendorFeedback, VendorReport } from "./vendorFeedback.model.js";

const conflict = () => ApiError.conflict("Someone else changed this since you opened it. Reload and try again.", "VERSION_CONFLICT");
const page = (items, total, p, limit) => ({ items, meta: { page: p, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) } });

export async function adminSummary() {
  const [pending, identity, claims, reports, highPriority, featured, suspended] = await Promise.all([
    Vendor.countDocuments({ "listing.status": "pending" }),
    Vendor.countDocuments({ "identity.status": "pending" }),
    VendorDish.countDocuments({ "claims.checkRequestedAt": { $ne: null }, "claims.status": { $ne: "verified" } }),
    VendorReport.countDocuments({ status: { $in: ["open", "in_review"] } }),
    VendorReport.countDocuments({ status: { $in: ["open", "in_review"] }, priority: "high" }),
    Vendor.countDocuments({ "featured.active": true, "listing.status": "approved" }),
    Vendor.countDocuments({ "listing.status": "suspended" }),
  ]);
  return { pending, identityPending: identity, claimChecksRequested: claims, openReports: reports, highPriorityReports: highPriority, featured, suspended };
}

async function vendorFilter({ q, status, identity, claims, featured, type, country }) {
  const and = [];
  if (q) and.push({ $or: [{ searchText: { $regex: escapeRegex(normalizeText(q)) } }, { slug: { $regex: escapeRegex(q.toLowerCase()) } }] });
  if (status) and.push({ "listing.status": status });
  if (identity) and.push({ "identity.status": identity });
  if (type) and.push({ type });
  if (country) and.push({ country });
  if (featured) and.push({ "featured.active": true });
  if (claims) {
    const dishFilter = {
      check_requested: { "claims.checkRequestedAt": { $ne: null }, "claims.status": { $ne: "verified" } },
      changed_after_check: { "claims.changedAfterCheck": true, "claims.status": "vendor_declared" },
      disputed: { "claims.status": "disputed" },
    }[claims];
    and.push({ _id: { $in: await VendorDish.distinct("vendor", dishFilter) } });
  }
  return and.length ? { $and: and } : {};
}

export async function adminListVendors({ page: p, limit, ...query }) {
  const { status } = query;
  const filter = await vendorFilter(query);
  const sort = status === "pending" ? { "listing.submittedAt": 1 } : { updatedAt: -1 };
  const [items, total] = await Promise.all([
    Vendor.find(filter).sort({ ...sort, _id: 1 }).skip((p - 1) * limit).limit(limit).populate("owner", "displayName avatar").lean(),
    Vendor.countDocuments(filter),
  ]);
  const openReports = await VendorReport.aggregate([{ $match: { vendor: { $in: items.map((v) => v._id) }, status: { $in: ["open", "in_review"] } } }, { $group: { _id: "$vendor", count: { $sum: 1 } } }]);
  const reportCount = new Map(openReports.map((r) => [String(r._id), r.count]));
  return page(
    items.map((v) => ({
      ...toVendorCardDto(v),
      owner: toAuthor(v.owner),
      listing: { status: v.listing.status, submittedAt: v.listing.submittedAt, reason: v.listing.reason },
      identityStatus: v.identity.status,
      featuredActive: Boolean(v.featured?.active),
      openReports: reportCount.get(String(v._id)) ?? 0,
    })),
    total,
    p,
    limit,
  );
}

/** Rows for CSV export. Includes the owner's name but not their email or the vendor's private staff notes. */
export async function vendorsForExport(query) {
  const rows = await Vendor.find(await vendorFilter(query)).sort({ updatedAt: -1, _id: 1 }).limit(EXPORT_MAX_ROWS + 1).populate("owner", "displayName").lean();
  return rows.map((v) => ({
    id: String(v._id),
    name: v.name,
    slug: v.slug,
    type: v.type,
    country: v.country,
    city: v.city,
    listingStatus: v.listing?.status,
    submittedAt: v.listing?.submittedAt ?? null,
    identityStatus: v.identity?.status,
    identityDecidedAt: v.identity?.decidedAt ?? null,
    allergenDeclaration: v.allergenDeclaration ?? null,
    featured: Boolean(v.featured?.active),
    owner: v.owner?.displayName ?? "",
    createdAt: v.createdAt,
    updatedAt: v.updatedAt,
  }));
}

export async function adminGetVendor(id, viewer) {
  const vendor = await Vendor.findById(id)
    .populate("owner", "displayName avatar email")
    .populate("kitchen.allergensHandled", "slug name")
    .populate("listing.reviewedBy", "displayName avatar")
    .populate("identity.decidedBy", "displayName avatar")
    .lean();
  if (!vendor) throw ApiError.notFound("Vendor");
  const [dishes, reports, history, issues] = await Promise.all([
    loadDishes([vendor._id]),
    VendorReport.find({ vendor: id }).sort({ status: 1, priority: -1, createdAt: -1 }).limit(50).populate("reporter", "displayName avatar").lean(),
    AuditLog.find({ action: /^vendor\./, "details.vendor": String(id) }).sort({ createdAt: -1 }).limit(100).populate("actor", "displayName avatar").lean(),
    readinessIssues(vendor),
  ]);
  return {
    ...toAdminVendorDto(vendor, dishes.get(String(vendor._id)) ?? []),
    // Contact email for staff who handle listings; not shown to food-claims reviewers.
    ownerEmail: !viewer || hasPermission(viewer.role, "vendor:verify") ? vendor.owner?.email ?? null : null,
    readinessIssues: issues,
    reports: reports.map(toReportDto),
    history: history.map((h) => ({ id: String(h._id), action: h.action.replace(/^vendor\./, ""), actor: toAuthor(h.actor), at: h.createdAt, details: h.details })),
  };
}

const TRANSITIONS = {
  approve: { from: ["pending"], to: "approved", done: "approved" },
  reject: { from: ["pending"], to: "rejected", done: "rejected" },
  suspend: { from: ["approved", "pending"], to: "suspended", done: "suspended" },
  reinstate: { from: ["suspended"], to: "approved", done: "reinstated" },
};

/** Approve, reject, suspend or reinstate a listing. Reasons for reject and suspend are shown to the owner. */
export async function listingAction(id, { action, reason, version }, actor, meta, ctx) {
  const vendor = await Vendor.findById(id).lean();
  if (!vendor) throw ApiError.notFound("Vendor");
  const t = TRANSITIONS[action];
  if (!t.from.includes(vendor.listing.status)) throw ApiError.conflict(`A ${vendor.listing.status} listing can't be ${t.done}.`, "INVALID_STATE");
  if (action === "approve" || action === "reinstate") {
    const issues = await readinessIssues(vendor);
    if (issues.length) throw new ApiError(422, "LISTING_INCOMPLETE", "This listing is missing required information.", issues.map((i) => ({ location: "listing", ...i })));
  }
  const now = new Date();
  const set = { "listing.status": t.to, "listing.reviewedAt": now, "listing.reviewedBy": actor._id, "listing.reason": ["reject", "suspend"].includes(action) ? reason : "" };
  if (t.to === "approved") set["listing.approvedAt"] = vendor.listing.approvedAt ?? now;
  if (action === "suspend") set["featured.active"] = false;
  const result = await Vendor.updateOne({ _id: id, __v: version }, { $set: set, $inc: { __v: 1 } });
  if (!result.matchedCount) throw conflict();
  await log(`listing_${t.done}`, vendor, actor, meta, ctx, { from: vendor.listing.status, reason });
  return adminGetVendor(id, actor);
}

export async function identityAction(id, { action, method, reason, staffNotes, version }, actor, meta, ctx) {
  const vendor = await Vendor.findById(id).lean();
  if (!vendor) throw ApiError.notFound("Vendor");
  if (action !== "reset" && vendor.identity.status !== "pending") throw ApiError.conflict("Only a pending identity request can be verified or rejected.", "INVALID_STATE");
  const now = new Date();
  const notes = staffNotes ? `${vendor.identity.staffNotes ? `${vendor.identity.staffNotes}\n` : ""}${now.toISOString().slice(0, 10)} ${actor.displayName}: ${staffNotes}` : vendor.identity.staffNotes;
  const set = {
    verify: { "identity.status": "verified", "identity.method": method, "identity.reason": "" },
    reject: { "identity.status": "rejected", "identity.method": null, "identity.reason": reason },
    reset: { "identity.status": "not_requested", "identity.method": null, "identity.reason": reason },
  }[action];
  const result = await Vendor.updateOne(
    { _id: id, __v: version },
    { $set: { ...set, "identity.decidedAt": now, "identity.decidedBy": actor._id, "identity.staffNotes": notes }, $inc: { __v: 1 } },
  );
  if (!result.matchedCount) throw conflict();
  await log(`identity_${{ verify: "verified", reject: "rejected", reset: "reset" }[action]}`, vendor, actor, meta, ctx, { method: method ?? null, from: vendor.identity.status });
  return adminGetVendor(id, actor);
}

/**
 * Staff decision on one dish's ingredient and allergen statement. Verifying needs vendor:verify_claims
 * (food-knowledge staff); disputing is open to listing moderators too, e.g. after a report.
 */
export async function claimsAction(id, dishId, { action, method, publicNote, staffNotes, version }, actor, meta, ctx) {
  if (action !== "dispute" && !hasPermission(actor.role, "vendor:verify_claims")) {
    throw ApiError.forbidden("Only food-knowledge staff can verify or reset ingredient and allergen information.");
  }
  const vendor = await Vendor.findById(id).lean();
  if (!vendor) throw ApiError.notFound("Vendor");
  const dish = await VendorDish.findOne({ _id: dishId, vendor: id }).lean();
  if (!dish) throw ApiError.notFound("Dish");
  if (action === "verify" && dish.allergenDeclaration !== "declared") throw ApiError.conflict("The vendor hasn't stated this dish's allergens yet, so there is nothing to verify.", "INVALID_STATE");
  const now = new Date();
  const notes = staffNotes ? `${dish.claims?.staffNotes ? `${dish.claims.staffNotes}\n` : ""}${now.toISOString().slice(0, 10)} ${actor.displayName}: ${staffNotes}` : dish.claims?.staffNotes ?? "";
  const set = {
    verify: { "claims.status": "verified", "claims.method": method, "claims.publicNote": "" },
    dispute: { "claims.status": "disputed", "claims.method": null, "claims.publicNote": publicNote },
    reset: { "claims.status": "vendor_declared", "claims.method": null, "claims.publicNote": "" },
  }[action];
  const result = await VendorDish.updateOne(
    { _id: dishId, __v: version },
    { $set: { ...set, "claims.by": actor._id, "claims.at": now, "claims.staffNotes": notes, "claims.checkRequestedAt": null, "claims.changedAfterCheck": false }, $inc: { __v: 1 } },
  );
  if (!result.matchedCount) throw conflict();
  await refreshVendorIndex(id);
  await log(`claims_${{ verify: "verified", dispute: "disputed", reset: "reset" }[action]}`, vendor, actor, meta, ctx, { dish: dishId, dishName: dish.name, method: method ?? null });
  const saved = await VendorDish.findById(dishId).lean();
  return toAdminDishDto(saved);
}

export async function setFeatured(id, { featured, order, until, note }, actor, meta, ctx) {
  const vendor = await Vendor.findById(id).lean();
  if (!vendor) throw ApiError.notFound("Vendor");
  if (featured && vendor.listing.status !== "approved") throw ApiError.conflict("Only approved listings can be featured.", "INVALID_STATE");
  await Vendor.updateOne(
    { _id: id },
    { $set: featured ? { featured: { active: true, order, until, note, by: actor._id, at: new Date() } } : { "featured.active": false }, $inc: { __v: 1 } },
  );
  await log(featured ? "featured" : "unfeatured", vendor, actor, meta, ctx, featured ? { order, until } : {});
  return adminGetVendor(id, actor);
}

export async function setStaffNotes(id, { staffNotes }, actor, meta, ctx) {
  const vendor = await Vendor.findById(id).lean();
  if (!vendor) throw ApiError.notFound("Vendor");
  await Vendor.updateOne({ _id: id }, { $set: { staffNotes } });
  await log("staff_notes_updated", vendor, actor, meta, ctx);
  return adminGetVendor(id, actor);
}

// ─── Reports and feedback ─────────────────────────────────────────────────

function toReportDto(r) {
  return {
    id: String(r._id),
    vendor: r.vendor?.slug ? { id: String(r.vendor._id), slug: r.vendor.slug, name: r.vendor.name, status: r.vendor.listing?.status } : { id: String(r.vendor) },
    dish: r.dish ? { id: String(r.dish._id ?? r.dish), name: r.dish.name ?? null } : null,
    feedback: r.feedback ? { id: String(r.feedback._id ?? r.feedback), text: r.feedback.text ?? null, status: r.feedback.status ?? null } : null,
    reporter: toAuthor(r.reporter),
    reason: r.reason,
    details: r.details,
    priority: r.priority,
    status: r.status,
    resolution: r.resolution?.at ? { action: r.resolution.action, notes: r.resolution.notes, by: toAuthor(r.resolution.by), at: r.resolution.at } : null,
    createdAt: r.createdAt,
  };
}

export async function listReports({ status, reason, vendor, page: p, limit }) {
  const filter = { ...(status ? { status } : { status: { $in: ["open", "in_review"] } }), ...(reason ? { reason } : {}), ...(vendor ? { vendor } : {}) };
  const [items, total] = await Promise.all([
    VendorReport.find(filter)
      .sort({ priority: -1, createdAt: 1 })
      .skip((p - 1) * limit)
      .limit(limit)
      .populate("vendor", "slug name listing.status")
      .populate("dish", "name")
      .populate("feedback", "text status")
      .populate("reporter", "displayName avatar")
      .populate("resolution.by", "displayName avatar")
      .lean(),
    VendorReport.countDocuments(filter),
  ]);
  return page(items.map(toReportDto), total, p, limit);
}

export async function updateReport(reportId, { status, action, notes }, actor, meta, ctx) {
  const report = await VendorReport.findById(reportId).lean();
  if (!report) throw ApiError.notFound("Report");
  const closing = ["resolved", "dismissed"].includes(status);
  await VendorReport.updateOne(
    { _id: reportId },
    { $set: { status, ...(closing ? { resolution: { action, notes, by: actor._id, at: new Date() } } : {}) } },
  );
  await log("report_updated", { _id: report.vendor, name: undefined }, actor, meta, ctx, { report: reportId, status, action });
  const saved = await VendorReport.findById(reportId)
    .populate("vendor", "slug name listing.status")
    .populate("dish", "name")
    .populate("feedback", "text status")
    .populate("reporter", "displayName avatar")
    .populate("resolution.by", "displayName avatar")
    .lean();
  return toReportDto(saved);
}

export async function moderateFeedback(feedbackId, { action, reason }, actor, meta, ctx) {
  const fb = await VendorFeedback.findById(feedbackId).lean();
  if (!fb) throw ApiError.notFound("Feedback");
  await VendorFeedback.updateOne(
    { _id: feedbackId },
    { $set: action === "hide" ? { status: "hidden", moderation: { by: actor._id, at: new Date(), reason } } : { status: "published", moderation: { by: actor._id, at: new Date(), reason: "" } } },
  );
  await log(action === "hide" ? "feedback_hidden" : "feedback_restored", { _id: fb.vendor }, actor, meta, ctx, { feedback: feedbackId, reason });
  const saved = await VendorFeedback.findById(feedbackId).populate("author", "displayName avatar").populate("dish", "name").populate("vendor", "slug name").lean();
  return toFeedbackDto(saved, { staff: true });
}

export async function adminVendorFeedback(id, { page: p, limit }) {
  const filter = { vendor: id };
  const [items, total] = await Promise.all([
    VendorFeedback.find(filter).sort({ createdAt: -1 }).skip((p - 1) * limit).limit(limit).populate("author", "displayName avatar").populate("dish", "name").lean(),
    VendorFeedback.countDocuments(filter),
  ]);
  return page(items.map((f) => toFeedbackDto(f, { staff: true })), total, p, limit);
}
