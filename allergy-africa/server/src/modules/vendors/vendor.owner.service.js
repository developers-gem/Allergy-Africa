import { requireOpen } from "../platform/settings.service.js";
import { randomBytes } from "node:crypto";
import mongoose from "mongoose";
import { hasPermission } from "../../config/permissions.js";
import { ApiError } from "../../lib/ApiError.js";
import { normalizeText, slugify } from "../../lib/text.js";
import { processContentImage } from "../../services/storage/image.js";
import { resolveAllergenSlugs } from "../allergens/allergen.service.js";
import { audit } from "../audit/audit.model.js";
import { Dish } from "../dishes/dish.model.js";
import { Ingredient } from "../ingredients/ingredient.model.js";
import { toAuthor } from "../users/user.model.js";
import { MAX_DISHES_PER_VENDOR, MAX_VENDOR_IMAGES, MAX_VENDORS_PER_OWNER, VENDOR_TERMS_VERSION } from "./vendor.constants.js";
import { loadDishes, ownerStatus, populateDishes, refreshVendorIndex, toOwnerDishDto, toOwnerVendorDto, toVendorCardDto } from "./vendor.dto.js";
import { Vendor, VendorDish } from "./vendor.model.js";
import { VendorFeedback, VendorReport } from "./vendorFeedback.model.js";

export const log = (action, vendor, actor, meta, ctx, details) =>
  audit(`vendor.${action}`, { actor: actor?._id ?? null, ip: meta?.ip, details: { vendor: String(vendor._id), name: vendor.name, ...details } }, ctx?.logger);

const conflict = (what) => ApiError.conflict(`Someone else changed this ${what} since you opened it. Reload and apply your changes again.`, "VERSION_CONFLICT");

/** Loads a vendor the user may manage: its owner, or staff with vendor:manage_any. */
export async function loadManageable(id, user) {
  const vendor = await Vendor.findById(id).lean();
  if (!vendor) throw ApiError.notFound("Vendor");
  if (String(vendor.owner) !== String(user._id) && !hasPermission(user.role, "vendor:manage_any")) throw ApiError.forbidden();
  return vendor;
}

async function uniqueSlug(name) {
  const base = slugify(name) || "vendor";
  for (let i = 0; i < 20; i++) {
    const candidate = i === 0 ? base : `${base}-${randomBytes(3).toString("hex")}`;
    if (!(await Vendor.exists({ slug: candidate }))) return candidate;
  }
  throw ApiError.conflict("Could not generate a unique link for this business. Try a different name.");
}

export async function myVendors(user) {
  const vendors = await Vendor.find({ owner: user._id }).sort({ createdAt: -1 }).lean();
  const [feedback, dishes] = await Promise.all([
    VendorFeedback.aggregate([
      { $match: { vendor: { $in: vendors.map((v) => v._id) }, status: "published", "response.text": "" } },
      { $group: { _id: "$vendor", count: { $sum: 1 } } },
    ]),
    loadDishes(vendors.map((v) => v._id)),
  ]);
  const awaiting = new Map(feedback.map((f) => [String(f._id), f.count]));
  return vendors.map((v) => ({
    ...toVendorCardDto(v, dishes.get(String(v._id)) ?? []),
    ...ownerStatus(v),
    totalDishes: (dishes.get(String(v._id)) ?? []).length,
    feedbackAwaitingResponse: awaiting.get(String(v._id)) ?? 0,
  }));
}

export async function getOwnVendor(id, user) {
  await loadManageable(id, user);
  const vendor = await Vendor.findById(id).populate("kitchen.allergensHandled", "slug name").lean();
  const dishes = await loadDishes([vendor._id]);
  return toOwnerVendorDto(vendor, dishes.get(String(vendor._id)) ?? []);
}

/** Registration creates a private draft. Nothing is public until staff approve it. */
export async function registerVendor(body, user, meta, ctx) {
  await requireOpen("vendorRegistrationOpen", { bypass: hasPermission(user.role, "vendor:manage_any") });
  if ((await Vendor.countDocuments({ owner: user._id })) >= MAX_VENDORS_PER_OWNER) {
    throw ApiError.conflict(`One account can register at most ${MAX_VENDORS_PER_OWNER} businesses. Contact us if you need more.`, "TOO_MANY_VENDORS");
  }
  const vendor = await Vendor.create({
    ...body,
    owner: user._id,
    slug: await uniqueSlug(body.name),
    cityKey: normalizeText(body.city),
    showAddress: body.type !== "home_cook",
    listing: { status: "draft" },
  });
  await refreshVendorIndex(vendor._id);
  await log("registered", vendor, user, meta, ctx, { type: body.type });
  return getOwnVendor(vendor._id, user);
}

export async function updateDetails(id, { version, ...input }, user, meta, ctx) {
  const vendor = await loadManageable(id, user);
  const set = {};
  for (const [key, value] of Object.entries(input)) {
    if (value === undefined) continue;
    if (key === "kitchen") {
      const allergens = await resolveAllergenSlugs(value.allergensHandled, { path: "kitchen.allergensHandled" });
      set.kitchen = { ...value, allergensHandled: allergens.map((a) => a._id) };
    } else set[key] = value;
  }
  if (set.city) set.cityKey = normalizeText(set.city);
  const changes = [];
  // A verified identity belongs to a named business: renaming it needs a fresh check.
  if (set.name && set.name !== vendor.name && ["verified", "pending"].includes(vendor.identity?.status)) {
    set["identity.status"] = "pending";
    set["identity.reason"] = "";
    set["identity.staffNotes"] = `${vendor.identity.staffNotes ? `${vendor.identity.staffNotes}\n` : ""}Business renamed from "${vendor.name}" to "${set.name}" on ${new Date().toISOString().slice(0, 10)}; identity needs checking again.`;
    changes.push("identity_recheck");
  }
  const result = await Vendor.updateOne({ _id: id, __v: version }, { $set: set, $inc: { __v: 1 } }, { runValidators: true });
  if (!result.matchedCount) throw conflict("listing");
  await refreshVendorIndex(id);
  await log("details_updated", vendor, user, meta, ctx, { fields: Object.keys(input).filter((k) => input[k] !== undefined), changes });
  return getOwnVendor(id, user);
}

/** What still blocks submission. Empty when the listing can be reviewed. */
export async function readinessIssues(vendor) {
  const issues = [];
  if (!vendor.country) issues.push({ path: "country", message: "Choose the country you trade in" });
  if ((vendor.description ?? "").length < 30) issues.push({ path: "description", message: "Describe the business in at least 30 characters" });
  const c = vendor.contact ?? {};
  if (!c.phone && !c.whatsapp && !c.email && !(vendor.links ?? []).length) issues.push({ path: "contact", message: "Add at least one way for customers to contact you" });
  const dishes = await VendorDish.find({ vendor: vendor._id, available: true }).select("name allergenDeclaration").lean();
  if (!dishes.length) issues.push({ path: "dishes", message: "Add at least one available dish or product" });
  for (const d of dishes.filter((x) => x.allergenDeclaration !== "declared")) {
    issues.push({ path: `dishes.${d._id}`, message: `State the allergens in "${d.name}" (an empty list is allowed if you have checked it)` });
  }
  return issues;
}

export async function submitForReview(id, _body, user, meta, ctx) {
  const vendor = await loadManageable(id, user);
  if (!["draft", "rejected"].includes(vendor.listing.status)) {
    const why = {
      pending: "This listing is already waiting for review.",
      approved: "This listing is already approved.",
      suspended: "This listing is suspended. Contact our team to have it reviewed again.",
    }[vendor.listing.status];
    throw ApiError.conflict(why, "INVALID_STATE");
  }
  const issues = await readinessIssues(vendor);
  if (issues.length) throw new ApiError(422, "LISTING_INCOMPLETE", "Complete these items before submitting.", issues.map((i) => ({ location: "listing", ...i })));
  const now = new Date();
  await Vendor.updateOne(
    { _id: id, "listing.status": vendor.listing.status },
    { $set: { "listing.status": "pending", "listing.reason": "", "listing.submittedAt": now, "listing.termsVersion": VENDOR_TERMS_VERSION, "listing.termsAcceptedAt": now }, $inc: { __v: 1 } },
  );
  await log("submitted", vendor, user, meta, ctx, { termsVersion: VENDOR_TERMS_VERSION });
  return getOwnVendor(id, user);
}

/** Takes a pending or approved listing out of public view (back to draft). */
export async function withdrawListing(id, user, meta, ctx) {
  const vendor = await loadManageable(id, user);
  if (!["pending", "approved"].includes(vendor.listing.status)) throw ApiError.conflict("Only a pending or published listing can be withdrawn.", "INVALID_STATE");
  await Vendor.updateOne({ _id: id }, { $set: { "listing.status": "draft", "featured.active": false }, $inc: { __v: 1 } });
  await log("withdrawn", vendor, user, meta, ctx, { from: vendor.listing.status });
  return getOwnVendor(id, user);
}

export async function deleteVendor(id, user, meta, ctx) {
  const vendor = await loadManageable(id, user);
  const dishes = await VendorDish.find({ vendor: id }).select("image").lean();
  await mongoose.connection.transaction(async (session) => {
    await VendorDish.deleteMany({ vendor: id }, { session });
    await VendorFeedback.deleteMany({ vendor: id }, { session });
    await VendorReport.updateMany({ vendor: id, status: { $in: ["open", "in_review"] } }, { $set: { status: "dismissed", "resolution.notes": "Listing deleted by its owner", "resolution.at": new Date() } }, { session });
    await Vendor.deleteOne({ _id: id }, { session });
  });
  const keys = [...(vendor.images ?? []).map((i) => i.key), ...dishes.map((d) => d.image?.key).filter(Boolean)];
  await Promise.all(keys.map((k) => ctx.storage.remove(k).catch((err) => ctx.logger?.warn({ err }, "Could not delete vendor image"))));
  await log("deleted", vendor, user, meta, ctx);
}

export async function requestIdentityCheck(id, body, user, meta, ctx) {
  const vendor = await loadManageable(id, user);
  const set = Object.fromEntries(Object.entries(body).map(([k, v]) => [`identity.${k}`, v]));
  await Vendor.updateOne(
    { _id: id },
    { $set: { ...set, "identity.status": "pending", "identity.requestedAt": new Date(), "identity.reason": "", "identity.decidedAt": null, "identity.method": null }, $inc: { __v: 1 } },
  );
  await log("identity_requested", vendor, user, meta, ctx, { from: vendor.identity?.status });
  return getOwnVendor(id, user);
}

// ─── Dishes ────────────────────────────────────────────────────────────────

const CLAIM_FIELDS = ["name", "dish", "ingredients", "ingredientListComplete", "allergenDeclaration", "allergens", "allergenNotes", "crossContactNotes"];
const ALLERGEN_FIELDS = ["allergenDeclaration", "allergens"];

async function resolveDishInput(input) {
  const out = { ...input };
  if (input.allergens) {
    const found = await resolveAllergenSlugs(input.allergens.map((a) => a.slug), { path: "allergens" });
    const byslug = new Map(found.map((a) => [a.slug, a._id]));
    out.allergens = input.allergens.map((a) => ({ allergen: byslug.get(a.slug), level: a.level, note: a.note }));
  }
  if (input.dish) {
    if (!(await Dish.exists({ _id: input.dish, status: "published" }))) throw ApiError.validation([{ location: "body", path: "dish", message: "Choose a dish from the Allergy Africa database, or leave it empty" }]);
  }
  if (input.ingredients) {
    const ids = [...new Set(input.ingredients.map((i) => i.ingredient).filter(Boolean))];
    const known = await Ingredient.countDocuments({ _id: { $in: ids }, status: "published" });
    if (known !== ids.length) throw ApiError.validation([{ location: "body", path: "ingredients", message: "One of the linked ingredients is not in the Allergy Africa database" }]);
  }
  return out;
}

async function getDish(id, dishId) {
  const dish = await populateDishes(VendorDish.findOne({ _id: dishId, vendor: id })).lean();
  if (!dish) throw ApiError.notFound("Dish");
  return toOwnerDishDto(dish);
}

export async function createDish(id, input, user, meta, ctx) {
  const vendor = await loadManageable(id, user);
  const count = await VendorDish.countDocuments({ vendor: id });
  if (count >= MAX_DISHES_PER_VENDOR) throw ApiError.conflict(`A listing can have at most ${MAX_DISHES_PER_VENDOR} dishes and products.`, "TOO_MANY_DISHES");
  const data = await resolveDishInput(input);
  const dish = await VendorDish.create({
    ...data,
    vendor: id,
    order: input.order ?? count,
    ...(data.allergenDeclaration === "declared" ? { declaredAt: new Date(), declaredBy: user._id } : {}),
  });
  await refreshVendorIndex(id);
  await log("dish_created", vendor, user, meta, ctx, { dish: String(dish._id), dishName: dish.name });
  return getDish(id, dish._id);
}

/**
 * Updates a dish. Any change to what it contains (name, linked dish, ingredients, allergens, notes)
 * returns a staff-checked or disputed statement to "vendor declared": the old check no longer applies.
 */
export async function updateDish(id, dishId, { version, ...input }, user, meta, ctx) {
  const vendor = await loadManageable(id, user);
  const before = await VendorDish.findOne({ _id: dishId, vendor: id }).lean();
  if (!before) throw ApiError.notFound("Dish");
  const data = await resolveDishInput(input);
  const set = Object.fromEntries(Object.entries(data).filter(([, v]) => v !== undefined));
  const declaration = set.allergenDeclaration ?? before.allergenDeclaration;
  if (declaration === "not_provided" && (set.allergens ?? before.allergens).length) {
    throw ApiError.validation([{ location: "body", path: "allergenDeclaration", message: "Mark the allergen information as provided, or remove the allergens" }]);
  }
  const changed = (k) => k in set && JSON.stringify(set[k] ?? null) !== JSON.stringify(before[k] ?? null);
  const claimChanged = CLAIM_FIELDS.some(changed);
  if (ALLERGEN_FIELDS.some(changed) && declaration === "declared") Object.assign(set, { declaredAt: new Date(), declaredBy: user._id });
  if (claimChanged && before.claims?.status !== "vendor_declared") {
    Object.assign(set, { "claims.status": "vendor_declared", "claims.method": null, "claims.publicNote": "", "claims.changedAfterCheck": true });
  }
  const result = await VendorDish.updateOne({ _id: dishId, vendor: id, __v: version }, { $set: set, $inc: { __v: 1 } }, { runValidators: true });
  if (!result.matchedCount) throw conflict("dish");
  await refreshVendorIndex(id);
  await log("dish_updated", vendor, user, meta, ctx, {
    dish: dishId,
    dishName: set.name ?? before.name,
    fields: Object.keys(input).filter((k) => input[k] !== undefined),
    ...(claimChanged && before.claims?.status !== "vendor_declared" ? { claimsReset: before.claims.status } : {}),
  });
  return getDish(id, dishId);
}

export async function deleteDish(id, dishId, user, meta, ctx) {
  const vendor = await loadManageable(id, user);
  const dish = await VendorDish.findOneAndDelete({ _id: dishId, vendor: id }).lean();
  if (!dish) throw ApiError.notFound("Dish");
  if (dish.image?.key) await ctx.storage.remove(dish.image.key).catch(() => {});
  await refreshVendorIndex(id);
  await log("dish_deleted", vendor, user, meta, ctx, { dish: dishId, dishName: dish.name });
}

/** Asks staff to check the dish's ingredient and allergen statement. */
export async function requestClaimsCheck(id, dishId, user, meta, ctx) {
  const vendor = await loadManageable(id, user);
  if (vendor.listing.status !== "approved") throw ApiError.conflict("Checks can be requested once the listing is approved.", "INVALID_STATE");
  const dish = await VendorDish.findOne({ _id: dishId, vendor: id }).lean();
  if (!dish) throw ApiError.notFound("Dish");
  if (dish.allergenDeclaration !== "declared") throw ApiError.conflict("State the dish's allergens before asking for a check.", "INVALID_STATE");
  if (dish.claims?.status === "verified") throw ApiError.conflict("This dish's information has already been checked.", "INVALID_STATE");
  await VendorDish.updateOne({ _id: dishId }, { $set: { "claims.checkRequestedAt": new Date() } });
  await log("claims_check_requested", vendor, user, meta, ctx, { dish: dishId, dishName: dish.name });
  return getDish(id, dishId);
}

// ─── Images ────────────────────────────────────────────────────────────────

async function storeImage(file, prefix, ctx) {
  if (!file) throw ApiError.validation([{ location: "body", path: "image", message: "Attach an image in the \"image\" field" }]);
  const { buffer, width, height } = await processContentImage(file.buffer);
  const stored = await ctx.storage.put(buffer, { key: `${prefix}/${randomBytes(12).toString("hex")}.webp`, contentType: "image/webp" });
  return { url: stored.url, key: stored.key, width, height };
}

export async function addImage(id, file, { alt }, user, meta, ctx) {
  const vendor = await loadManageable(id, user);
  if ((vendor.images ?? []).length >= MAX_VENDOR_IMAGES) throw ApiError.conflict(`A listing can have at most ${MAX_VENDOR_IMAGES} images.`, "TOO_MANY_IMAGES");
  const image = await storeImage(file, `vendors/${id}`, ctx);
  const result = await Vendor.updateOne({ _id: id, [`images.${MAX_VENDOR_IMAGES - 1}`]: { $exists: false } }, { $push: { images: { ...image, alt } }, $inc: { __v: 1 } });
  if (!result.modifiedCount) {
    await ctx.storage.remove(image.key).catch(() => {});
    throw ApiError.conflict(`A listing can have at most ${MAX_VENDOR_IMAGES} images.`, "TOO_MANY_IMAGES");
  }
  await log("image_added", vendor, user, meta, ctx, { key: image.key });
  return getOwnVendor(id, user);
}

/** Edits alt text; `cover: true` moves the image first (the first image is the cover). */
export async function updateImage(id, imageId, { alt, cover }, user, meta, ctx) {
  await loadManageable(id, user);
  const vendor = await Vendor.findById(id);
  const image = vendor.images.id(imageId);
  if (!image) throw ApiError.notFound("Image");
  if (alt !== undefined) image.alt = alt;
  if (cover) {
    const copy = image.toObject();
    vendor.images.pull(imageId);
    vendor.images.unshift(copy);
  }
  vendor.increment();
  await vendor.save();
  await log("image_updated", vendor, user, meta, ctx, { imageId, cover: Boolean(cover) });
  return getOwnVendor(id, user);
}

export async function removeImage(id, imageId, user, meta, ctx) {
  const vendor = await loadManageable(id, user);
  const image = (vendor.images ?? []).find((i) => String(i._id) === imageId);
  if (!image) throw ApiError.notFound("Image");
  await Vendor.updateOne({ _id: id }, { $pull: { images: { _id: image._id } }, $inc: { __v: 1 } });
  await ctx.storage.remove(image.key).catch((err) => ctx.logger?.warn({ err }, "Could not delete vendor image"));
  await log("image_removed", vendor, user, meta, ctx, { key: image.key });
  return getOwnVendor(id, user);
}

export async function setDishImage(id, dishId, file, { alt }, user, meta, ctx) {
  const vendor = await loadManageable(id, user);
  const dish = await VendorDish.findOne({ _id: dishId, vendor: id }).lean();
  if (!dish) throw ApiError.notFound("Dish");
  const image = await storeImage(file, `vendors/${id}/dishes`, ctx);
  await VendorDish.updateOne({ _id: dishId }, { $set: { image: { ...image, alt } }, $inc: { __v: 1 } });
  if (dish.image?.key) await ctx.storage.remove(dish.image.key).catch(() => {});
  await log("dish_image_set", vendor, user, meta, ctx, { dish: dishId, key: image.key });
  return getDish(id, dishId);
}

export async function removeDishImage(id, dishId, user, meta, ctx) {
  const vendor = await loadManageable(id, user);
  const dish = await VendorDish.findOne({ _id: dishId, vendor: id }).lean();
  if (!dish?.image) throw ApiError.notFound("Image");
  await VendorDish.updateOne({ _id: dishId }, { $set: { image: null }, $inc: { __v: 1 } });
  await ctx.storage.remove(dish.image.key).catch(() => {});
  await log("dish_image_removed", vendor, user, meta, ctx, { dish: dishId });
  return getDish(id, dishId);
}

// ─── Feedback ──────────────────────────────────────────────────────────────

export function toFeedbackDto(f, { staff = false, viewer } = {}) {
  return {
    id: String(f._id),
    topic: f.topic,
    text: f.text,
    author: toAuthor(f.author),
    dish: f.dish ? { id: String(f.dish._id ?? f.dish), name: f.dish.name ?? null } : null,
    createdAt: f.createdAt,
    editedAt: f.editedAt,
    status: f.status,
    ...(f.status === "hidden" ? { moderationReason: f.moderation?.reason ?? "" } : {}),
    response: f.response?.text ? { text: f.response.text, at: f.response.at, editedAt: f.response.editedAt } : null,
    isMine: Boolean(viewer && String(f.author?._id ?? f.author) === String(viewer._id)),
    ...(staff ? { vendor: f.vendor?.slug ? { id: String(f.vendor._id), slug: f.vendor.slug, name: f.vendor.name } : String(f.vendor) } : {}),
  };
}

export async function ownerFeedback(id, user, { page, limit, awaiting }) {
  await loadManageable(id, user);
  const filter = { vendor: id, ...(awaiting ? { status: "published", "response.text": "" } : {}) };
  const [items, total] = await Promise.all([
    VendorFeedback.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).populate("author", "displayName avatar").populate("dish", "name").lean(),
    VendorFeedback.countDocuments(filter),
  ]);
  return { items: items.map((f) => toFeedbackDto(f)), meta: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) } };
}

export async function respondToFeedback(id, feedbackId, { text }, user, meta, ctx) {
  const vendor = await loadManageable(id, user);
  const fb = await VendorFeedback.findOne({ _id: feedbackId, vendor: id }).lean();
  if (!fb) throw ApiError.notFound("Feedback");
  if (fb.status !== "published") throw ApiError.conflict("This feedback was hidden by our moderators and can't be answered.", "INVALID_STATE");
  const now = new Date();
  const set = fb.response?.text ? { "response.text": text, "response.editedAt": now, "response.by": user._id } : { "response.text": text, "response.at": now, "response.by": user._id };
  await VendorFeedback.updateOne({ _id: feedbackId }, { $set: set });
  await log(fb.response?.text ? "feedback_response_edited" : "feedback_responded", vendor, user, meta, ctx, { feedback: feedbackId });
  const saved = await VendorFeedback.findById(feedbackId).populate("author", "displayName avatar").populate("dish", "name").lean();
  return toFeedbackDto(saved);
}

export async function deleteFeedbackResponse(id, feedbackId, user, meta, ctx) {
  const vendor = await loadManageable(id, user);
  const result = await VendorFeedback.updateOne({ _id: feedbackId, vendor: id }, { $set: { response: { text: "", by: null, at: null, editedAt: null } } });
  if (!result.matchedCount) throw ApiError.notFound("Feedback");
  await log("feedback_response_deleted", vendor, user, meta, ctx, { feedback: feedbackId });
}
