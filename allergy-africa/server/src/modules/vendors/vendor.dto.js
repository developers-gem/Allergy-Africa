import { worldCountryDto } from "../../config/countries.js";
import { normalizeText } from "../../lib/text.js";
import { DEFINITE_RELATIONS } from "../ingredients/ingredient.model.js";
import { toAuthor } from "../users/user.model.js";
import { ALLERGEN_NOTICE, CLAIMS_NOTICE, IDENTITY_NOTICE } from "./vendor.constants.js";
import { Vendor, VendorDish } from "./vendor.model.js";

const id = (v) => (v ? String(v._id ?? v) : null);
const allergenRef = (a) => (a?.slug ? { slug: a.slug, name: a.name } : null);

/** Populates what dish disclosures need: allergen names, linked knowledge-base dish and ingredients. */
export function populateDishes(query) {
  return query
    .populate("allergens.allergen", "slug name")
    .populate({ path: "dish", select: "slug name status allergenSummary", populate: { path: "allergenSummary.allergen", select: "slug name" } })
    .populate({ path: "ingredients.ingredient", select: "slug name status allergens", populate: { path: "allergens.allergen", select: "slug name" } });
}

export async function loadDishes(vendorIds, { availableOnly = false } = {}) {
  const filter = { vendor: { $in: vendorIds }, ...(availableOnly ? { available: true } : {}) };
  const dishes = await populateDishes(VendorDish.find(filter).sort({ order: 1, createdAt: 1 })).lean();
  const grouped = new Map();
  for (const d of dishes) grouped.set(String(d.vendor), [...(grouped.get(String(d.vendor)) ?? []), d]);
  return grouped;
}

/**
 * Allergens the knowledge base associates with this dish that the vendor has not declared:
 * from the linked dish's computed summary ("contains" only) and from linked ingredients with a
 * definite relation. These are prompts to ask the vendor, never corrections of their statement.
 */
export function knowledgeGaps(d) {
  const declared = new Set((d.allergens ?? []).map((a) => a.allergen?.slug).filter(Boolean));
  const gaps = new Map();
  const add = (allergen, source, via) => {
    if (!allergen?.slug || declared.has(allergen.slug)) return;
    const gap = gaps.get(allergen.slug) ?? { allergen: allergenRef(allergen), sources: [], via: [] };
    if (!gap.sources.includes(source)) gap.sources.push(source);
    if (via && !gap.via.includes(via)) gap.via.push(via);
    gaps.set(allergen.slug, gap);
  };
  if (d.dish?.status === "published") {
    for (const s of d.dish.allergenSummary ?? []) if (s.level === "contains") add(s.allergen, "typical_dish", d.dish.name);
  }
  for (const i of d.ingredients ?? []) {
    if (i.ingredient?.status !== "published") continue;
    for (const rel of i.ingredient.allergens ?? []) if (DEFINITE_RELATIONS.includes(rel.relation)) add(rel.allergen, "ingredient", i.ingredient.name);
  }
  return [...gaps.values()];
}

function claimsDto(c = {}) {
  const status = c.status ?? "vendor_declared";
  return {
    status,
    method: status === "verified" ? c.method : null,
    checkedAt: status === "verified" ? c.at : null,
    publicNote: status === "disputed" ? c.publicNote : "",
    notice: CLAIMS_NOTICE,
  };
}

/**
 * How a dish relates to the allergens a visitor avoids. Never "safe": the best case is that the
 * vendor did not declare them, which is shown as exactly that.
 */
function avoidAssessment(d, gaps, avoid) {
  if (!avoid?.length) return null;
  const declared = (d.allergens ?? []).filter((a) => avoid.includes(a.allergen?.slug)).map((a) => ({ ...allergenRef(a.allergen), level: a.level }));
  const usual = gaps.filter((g) => avoid.includes(g.allergen.slug)).map((g) => ({ ...g.allergen, sources: g.sources, via: g.via }));
  let status = "not_declared";
  if (declared.some((a) => a.level === "contains")) status = "declared_contains";
  else if (declared.length) status = "declared_may_contain";
  else if (d.allergenDeclaration !== "declared") status = "not_provided";
  else if (usual.length) status = "usually_contains";
  return { status, declared, usual };
}

export function toPublicDishDto(d, { avoid } = {}) {
  const gaps = knowledgeGaps(d);
  return {
    id: id(d),
    name: d.name,
    description: d.description,
    section: d.section,
    price: d.price,
    available: d.available,
    image: d.image ? { id: id(d.image), url: d.image.url, alt: d.image.alt, width: d.image.width, height: d.image.height } : null,
    knowledgeDish: d.dish?.status === "published" ? { slug: d.dish.slug, name: d.dish.name } : null,
    ingredients: (d.ingredients ?? []).map((i) => ({
      name: i.name,
      notes: i.notes,
      ingredient: i.ingredient?.status === "published" ? { slug: i.ingredient.slug, name: i.ingredient.name } : null,
    })),
    ingredientListComplete: d.ingredientListComplete,
    allergenDeclaration: d.allergenDeclaration,
    allergens: (d.allergens ?? []).filter((a) => a.allergen?.slug).map((a) => ({ ...allergenRef(a.allergen), level: a.level, note: a.note })),
    allergenNotes: d.allergenNotes,
    crossContactNotes: d.crossContactNotes,
    declaredAt: d.declaredAt,
    knowledgeGaps: gaps,
    source: "vendor",
    claims: claimsDto(d.claims),
    avoid: avoidAssessment(d, gaps, avoid),
    updatedAt: d.updatedAt,
  };
}

/** The owner sees everything about their dish except staff-only notes. */
export function toOwnerDishDto(d) {
  return {
    ...toPublicDishDto(d),
    version: d.__v,
    order: d.order,
    dishId: d.dish ? id(d.dish) : null,
    ingredients: (d.ingredients ?? []).map((i) => ({ name: i.name, notes: i.notes, ingredient: i.ingredient ? { id: id(i.ingredient), slug: i.ingredient.slug, name: i.ingredient.name } : null })),
    knowledgeDish: d.dish ? { id: id(d.dish), slug: d.dish.slug, name: d.dish.name } : null,
    claims: { ...claimsDto(d.claims), publicNote: d.claims?.publicNote ?? "", checkRequestedAt: d.claims?.checkRequestedAt ?? null, changedAfterCheck: Boolean(d.claims?.changedAfterCheck) },
  };
}

export function toAdminDishDto(d) {
  return { ...toOwnerDishDto(d), claims: { ...toOwnerDishDto(d).claims, staffNotes: d.claims?.staffNotes ?? "", by: d.claims?.by ? id(d.claims.by) : null } };
}

const isFeatured = (v, now = new Date()) => Boolean(v.featured?.active && (!v.featured.until || v.featured.until > now));

function identityPublic(v) {
  const verified = v.identity?.status === "verified";
  return { status: verified ? "verified" : "not_verified", method: verified ? v.identity.method : null, verifiedAt: verified ? v.identity.decidedAt : null, notice: IDENTITY_NOTICE };
}

function baseVendor(v) {
  return {
    id: id(v),
    slug: v.slug,
    name: v.name,
    type: v.type,
    tagline: v.tagline,
    country: worldCountryDto(v.country),
    city: v.city,
    area: v.address?.area ?? "",
    cover: v.images?.[0] ? { url: v.images[0].url, alt: v.images[0].alt, width: v.images[0].width, height: v.images[0].height } : null,
    identity: identityPublic(v),
    featured: isFeatured(v),
    dishCount: v.dishCount ?? 0,
    checkedDishCount: v.checkedDishCount ?? 0,
    updatedAt: v.updatedAt,
  };
}

function avoidSummary(dishes) {
  const counts = { declared_contains: 0, declared_may_contain: 0, usually_contains: 0, not_provided: 0, not_declared: 0 };
  for (const d of dishes) if (d.avoid) counts[d.avoid.status] += 1;
  return counts;
}

/** Directory card: summary only, with the dish names and (when the visitor avoids allergens) counts. */
export function toVendorCardDto(v, dishes = [], { avoid } = {}) {
  const shown = dishes.map((d) => toPublicDishDto(d, { avoid }));
  return {
    ...baseVendor(v),
    dishNames: shown.slice(0, 6).map((d) => d.name),
    avoidSummary: avoid?.length ? avoidSummary(shown) : null,
  };
}

function detailFields(v) {
  return {
    description: v.description,
    cuisines: v.cuisines ?? [],
    services: v.services ?? [],
    address: v.showAddress ? v.address : { line1: "", line2: "", area: v.address?.area ?? "", postalCode: "", directions: "" },
    addressHidden: !v.showAddress,
    contact: v.contact,
    links: v.links ?? [],
    hours: v.hours ?? [],
    hoursNote: v.hoursNote,
    kitchen: {
      allergensHandled: (v.kitchen?.allergensHandled ?? []).map(allergenRef).filter(Boolean),
      sharedEquipment: v.kitchen?.sharedEquipment ?? [],
      crossContactNotes: v.kitchen?.crossContactNotes ?? "",
      allergyPractices: v.kitchen?.allergyPractices ?? "",
    },
    images: (v.images ?? []).map((i) => ({ id: id(i), url: i.url, alt: i.alt, width: i.width, height: i.height })),
  };
}

export function toPublicVendorDto(v, dishes = [], { avoid, user, preview = false } = {}) {
  const shown = dishes.map((d) => toPublicDishDto(d, { avoid }));
  return {
    ...baseVendor(v),
    ...detailFields(v),
    dishes: shown,
    avoidSummary: avoid?.length ? avoidSummary(shown) : null,
    allergenNotice: ALLERGEN_NOTICE,
    isOwner: Boolean(user && String(v.owner?._id ?? v.owner) === String(user._id)),
    preview: preview ? { status: v.listing?.status } : null,
    createdAt: v.createdAt,
  };
}

/** Listing and identity details the owner needs, without staff-only notes. */
export function ownerStatus(v) {
  return {
    listing: {
      status: v.listing?.status,
      reason: v.listing?.reason ?? "",
      submittedAt: v.listing?.submittedAt,
      reviewedAt: v.listing?.reviewedAt,
      approvedAt: v.listing?.approvedAt,
      termsAcceptedAt: v.listing?.termsAcceptedAt,
      migrationNote: v.listing?.migrationNote ?? "",
    },
    identity: {
      status: v.identity?.status,
      legalName: v.identity?.legalName ?? "",
      registrationNumber: v.identity?.registrationNumber ?? "",
      registrationAuthority: v.identity?.registrationAuthority ?? "",
      contactName: v.identity?.contactName ?? "",
      contactRole: v.identity?.contactRole ?? "",
      applicantNotes: v.identity?.applicantNotes ?? "",
      requestedAt: v.identity?.requestedAt,
      method: v.identity?.status === "verified" ? v.identity.method : null,
      decidedAt: v.identity?.decidedAt,
      reason: v.identity?.reason ?? "",
    },
  };
}

export function toOwnerVendorDto(v, dishes = []) {
  return {
    ...baseVendor(v),
    ...detailFields(v),
    address: v.address,
    showAddress: v.showAddress,
    kitchen: { ...detailFields(v).kitchen },
    version: v.__v,
    ...ownerStatus(v),
    featuredUntil: isFeatured(v) ? v.featured.until : null,
    dishes: dishes.map(toOwnerDishDto),
    createdAt: v.createdAt,
  };
}

export function toAdminVendorDto(v, dishes = []) {
  return {
    ...toOwnerVendorDto(v, []),
    owner: toAuthor(v.owner),
    identity: { ...ownerStatus(v).identity, method: v.identity?.method ?? null, staffNotes: v.identity?.staffNotes ?? "", decidedBy: v.identity?.decidedBy ? toAuthor(v.identity.decidedBy) : null },
    listing: { ...ownerStatus(v).listing, reviewedBy: v.listing?.reviewedBy ? toAuthor(v.listing.reviewedBy) : null },
    featuredSettings: { active: Boolean(v.featured?.active), live: isFeatured(v), order: v.featured?.order ?? 0, until: v.featured?.until ?? null, note: v.featured?.note ?? "" },
    staffNotes: v.staffNotes ?? "",
    dishes: dishes.map(toAdminDishDto),
  };
}

/** Recomputes the vendor's denormalised dish data (search text, counts). Call after any dish change. */
export async function refreshVendorIndex(vendorId, session) {
  const vendor = await Vendor.findById(vendorId).select("name tagline description city address cuisines").session(session ?? null).lean();
  if (!vendor) return;
  const dishes = await VendorDish.find({ vendor: vendorId }).select("name section available claims.status dish").populate("dish", "name").session(session ?? null).lean();
  const live = dishes.filter((d) => d.available);
  const dishText = normalizeText(live.flatMap((d) => [d.name, d.dish?.name ?? ""]).join(" | "));
  const searchText = normalizeText([vendor.name, vendor.tagline, vendor.description, vendor.city, vendor.address?.area, ...(vendor.cuisines ?? []), dishText].join(" | "));
  await Vendor.updateOne(
    { _id: vendorId },
    { $set: { dishText, searchText, dishCount: live.length, checkedDishCount: live.filter((d) => d.claims?.status === "verified").length } },
    { session, timestamps: false },
  );
}
