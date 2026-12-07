import { ApiError } from "../../lib/ApiError.js";
import { audit } from "../audit/audit.model.js";
import { Vendor, VendorDish } from "./vendor.model.js";
import { toFeedbackDto } from "./vendor.owner.service.js";
import { VendorFeedback, VendorReport } from "./vendorFeedback.model.js";

async function publicVendor(slug) {
  const vendor = await Vendor.findOne({ slug, "listing.status": "approved" }).select("_id name owner slug").lean();
  if (!vendor) throw ApiError.notFound("Vendor");
  return vendor;
}

async function checkDish(vendorId, dishId) {
  if (dishId && !(await VendorDish.exists({ _id: dishId, vendor: vendorId }))) {
    throw ApiError.validation([{ location: "body", path: "dish", message: "That dish is not on this listing" }]);
  }
}

export async function listFeedback(slug, { page, limit }, viewer) {
  const vendor = await publicVendor(slug);
  const filter = { vendor: vendor._id, status: "published" };
  const [items, total, mine] = await Promise.all([
    VendorFeedback.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).populate("author", "displayName avatar").populate("dish", "name").lean(),
    VendorFeedback.countDocuments(filter),
    viewer ? VendorFeedback.findOne({ vendor: vendor._id, author: viewer._id }).populate("author", "displayName avatar").populate("dish", "name").lean() : null,
  ]);
  return {
    items: items.map((f) => toFeedbackDto(f, { viewer })),
    meta: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)), mine: mine ? toFeedbackDto(mine, { viewer }) : null },
  };
}

/** One piece of feedback per person per listing (they can edit it). Owners can't review themselves. */
export async function createFeedback(slug, body, user, meta, ctx) {
  const vendor = await publicVendor(slug);
  if (String(vendor.owner) === String(user._id)) throw ApiError.forbidden("You can't leave feedback on your own listing. Reply to customers from your vendor dashboard.");
  await checkDish(vendor._id, body.dish);
  let fb;
  try {
    fb = await VendorFeedback.create({ ...body, vendor: vendor._id, author: user._id });
  } catch (err) {
    if (err?.code === 11000) throw ApiError.conflict("You have already left feedback on this listing. Edit it instead.", "DUPLICATE");
    throw err;
  }
  await audit("vendor.feedback_created", { actor: user._id, ip: meta.ip, details: { vendor: String(vendor._id), feedback: String(fb._id) } }, ctx.logger);
  const saved = await VendorFeedback.findById(fb._id).populate("author", "displayName avatar").populate("dish", "name").lean();
  return toFeedbackDto(saved, { viewer: user });
}

export async function updateOwnFeedback(feedbackId, { topic, text }, user, meta, ctx) {
  const fb = await VendorFeedback.findById(feedbackId).lean();
  if (!fb || String(fb.author) !== String(user._id)) throw ApiError.notFound("Feedback");
  if (fb.status === "hidden") throw ApiError.conflict("This feedback was hidden by our moderators and can't be edited.", "INVALID_STATE");
  await VendorFeedback.updateOne({ _id: feedbackId }, { $set: { text, ...(topic ? { topic } : {}), editedAt: new Date() } });
  await audit("vendor.feedback_edited", { actor: user._id, ip: meta.ip, details: { vendor: String(fb.vendor), feedback: feedbackId } }, ctx.logger);
  const saved = await VendorFeedback.findById(feedbackId).populate("author", "displayName avatar").populate("dish", "name").lean();
  return toFeedbackDto(saved, { viewer: user });
}

export async function deleteOwnFeedback(feedbackId, user, meta, ctx) {
  const fb = await VendorFeedback.findOneAndDelete({ _id: feedbackId, author: user._id }).lean();
  if (!fb) throw ApiError.notFound("Feedback");
  await audit("vendor.feedback_deleted", { actor: user._id, ip: meta.ip, details: { vendor: String(fb.vendor), feedback: feedbackId } }, ctx.logger);
}

/**
 * Reports go to staff. Allergic-reaction reports are high priority. One open report per person per
 * target, so a single user can't flood the queue.
 */
export async function createReport(slug, body, user, meta, ctx) {
  const vendor = await publicVendor(slug);
  await checkDish(vendor._id, body.dish);
  if (body.feedback && !(await VendorFeedback.exists({ _id: body.feedback, vendor: vendor._id }))) {
    throw ApiError.validation([{ location: "body", path: "feedback", message: "That feedback is not on this listing" }]);
  }
  const target = { vendor: vendor._id, dish: body.dish, feedback: body.feedback, reporter: user._id, status: { $in: ["open", "in_review"] } };
  if (await VendorReport.exists(target)) throw ApiError.conflict("You already have an open report about this. Our team will review it.", "DUPLICATE");
  const report = await VendorReport.create({ ...body, vendor: vendor._id, reporter: user._id, priority: body.reason === "allergic_reaction" ? "high" : "normal" });
  await audit("vendor.reported", { actor: user._id, ip: meta.ip, details: { vendor: String(vendor._id), report: String(report._id), reason: body.reason } }, ctx.logger);
  return { id: String(report._id), status: report.status, priority: report.priority };
}
