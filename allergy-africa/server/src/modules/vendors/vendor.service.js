import { hasPermission } from "../../config/permissions.js";
import { worldCountryDto } from "../../config/countries.js";
import { ApiError } from "../../lib/ApiError.js";
import { escapeRegex, normalizeText } from "../../lib/text.js";
import { resolveAllergenSlugs } from "../allergens/allergen.service.js";
import { loadDishes, toPublicVendorDto, toVendorCardDto } from "./vendor.dto.js";
import { Vendor, VendorDish } from "./vendor.model.js";

export const PUBLIC = { "listing.status": "approved" };
const featuredNow = () => ({ "featured.active": true, $or: [{ "featured.until": null }, { "featured.until": { $gt: new Date() } }] });

const SORTS = {
  recommended: { "featured.active": -1, checkedDishCount: -1, updatedAt: -1 },
  name: { name: 1 },
  updated: { updatedAt: -1 },
};

/**
 * Public directory. Filters: text, dish name, type, country, city, identity verification, dishes with
 * checked claims, featured. `avoid` annotates every dish against the visitor's allergens; with
 * `hideDeclaring`, vendors are kept only if at least one available dish does not declare any of them
 * (such dishes are NOT confirmed free of them; the UI says so).
 */
export async function listVendors({ q, dish, type, country, city, avoid, hideDeclaring, identity, claims, featured, sort, page, limit }) {
  const and = [PUBLIC];
  if (q) and.push({ searchText: { $regex: escapeRegex(normalizeText(q)) } });
  if (dish) and.push({ dishText: { $regex: escapeRegex(normalizeText(dish)) } });
  if (type) and.push({ type });
  if (country) and.push({ country });
  if (city) and.push({ cityKey: normalizeText(city) });
  if (identity === "verified") and.push({ "identity.status": "verified" });
  if (identity === "not_verified") and.push({ "identity.status": { $ne: "verified" } });
  if (claims === "checked") and.push({ checkedDishCount: { $gt: 0 } });
  if (featured) and.push(featuredNow());

  const avoidRefs = avoid.length ? await resolveAllergenSlugs(avoid, { location: "query", path: "avoid" }) : [];
  if (hideDeclaring && avoidRefs.length) {
    const ids = await VendorDish.distinct("vendor", { available: true, "allergens.allergen": { $nin: avoidRefs.map((a) => a._id) } });
    and.push({ _id: { $in: ids } });
  }

  const filter = { $and: and };
  const [items, total] = await Promise.all([
    Vendor.find(filter).sort({ ...SORTS[sort], _id: 1 }).skip((page - 1) * limit).limit(limit).lean(),
    Vendor.countDocuments(filter),
  ]);
  const dishes = await loadDishes(items.map((v) => v._id), { availableOnly: true });
  const slugs = avoidRefs.map((a) => a.slug);
  return {
    items: items.map((v) => {
      let list = dishes.get(String(v._id)) ?? [];
      if (hideDeclaring && slugs.length) list = list.filter((d) => !d.allergens.some((a) => slugs.includes(a.allergen?.slug)));
      return toVendorCardDto(v, list, { avoid: slugs });
    }),
    meta: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)), avoid: avoidRefs.map((a) => ({ slug: a.slug, name: a.name })) },
  };
}

/** Countries, cities and types that have public listings, with counts (for the filter controls). */
export async function vendorFacets({ country }) {
  const [countries, types, cities] = await Promise.all([
    Vendor.aggregate([{ $match: PUBLIC }, { $group: { _id: "$country", count: { $sum: 1 } } }, { $sort: { count: -1 } }]),
    Vendor.aggregate([{ $match: PUBLIC }, { $group: { _id: "$type", count: { $sum: 1 } } }]),
    country
      ? Vendor.aggregate([{ $match: { ...PUBLIC, country } }, { $group: { _id: "$cityKey", name: { $first: "$city" }, count: { $sum: 1 } } }, { $sort: { name: 1 } }])
      : [],
  ]);
  return {
    countries: countries.filter((c) => c._id).map((c) => ({ ...worldCountryDto(c._id), count: c.count })),
    types: types.map((t) => ({ type: t._id, count: t.count })),
    cities: cities.map((c) => ({ name: c.name, count: c.count })),
  };
}

/**
 * One listing. Approved listings are public; the owner and staff may preview any other state
 * (the response says it is a preview).
 */
export async function getVendor(slug, { avoid = [], user } = {}) {
  const vendor = await Vendor.findOne({ slug }).lean();
  if (!vendor) throw ApiError.notFound("Vendor");
  const isOwner = user && String(vendor.owner) === String(user._id);
  const isStaff = user && ["vendor:verify", "vendor:verify_claims", "vendor:manage_any"].some((p) => hasPermission(user.role, p));
  const preview = vendor.listing.status !== "approved";
  if (preview && !isOwner && !isStaff) throw ApiError.notFound("Vendor");
  const avoidRefs = avoid.length ? await resolveAllergenSlugs(avoid, { location: "query", path: "avoid" }) : [];
  const dishes = await loadDishes([vendor._id], { availableOnly: !preview });
  const [hydrated] = await Vendor.populate([vendor], { path: "kitchen.allergensHandled", select: "slug name" });
  return toPublicVendorDto(hydrated, dishes.get(String(vendor._id)) ?? [], { avoid: avoidRefs.map((a) => a.slug), user, preview });
}
