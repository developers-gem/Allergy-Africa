import mongoose from "mongoose";
import { worldCountryDto } from "../../config/countries.js";
import { ApiError } from "../../lib/ApiError.js";
import { AiAnalysis } from "../ai/ai.model.js";
import { resolveAllergenSlugs } from "../allergens/allergen.lookup.js";
import { Allergen } from "../allergens/allergen.model.js";
import { audit } from "../audit/audit.model.js";
import { Answer, Question, SavedQuestion } from "../community/community.model.js";
import { Dish } from "../dishes/dish.model.js";
import { LIST_FIELDS, LIST_POPULATE, toDishDto } from "../dishes/dish.service.js";
import { Ingredient } from "../ingredients/ingredient.model.js";
import { ALLERGENS, toIngredientDto } from "../ingredients/ingredient.service.js";
import { unreadCount } from "../notifications/notification.service.js";
import { User } from "../users/user.model.js";
import { loadDishes, toVendorCardDto } from "../vendors/vendor.dto.js";
import { Vendor } from "../vendors/vendor.model.js";
import { PUBLIC as PUBLIC_VENDOR } from "../vendors/vendor.service.js";
import { AllergyProfile } from "./allergyProfile.model.js";
import { HEALTH_DETAILS_NOTICE, LIMITS, PROFILE_NOTICE } from "./personal.constants.js";
import { compareAllergenList } from "./personal.match.js";
import { SavedItem } from "./savedItem.model.js";

// ─── allergy profile ────────────────────────────────────────────────────────

async function allergenNames() {
  const all = await Allergen.find({ status: "published" }).select("slug name order").sort({ order: 1 }).lean();
  return new Map(all.map((a) => [a.slug, a.name]));
}

/** The stored profile, or an empty one built from User.allergenProfile (accounts from before Phase 9). */
export async function loadProfile(user) {
  const doc = await AllergyProfile.findOne({ user: user._id }).lean();
  if (doc) return doc;
  return { entries: (user.allergenProfile ?? []).map((allergen) => ({ allergen, severity: "not_specified", reactionNotes: "" })), emergencyNotes: "", carriesAdrenaline: null, healthDetailsConsentAt: null, updatedAt: null };
}

function toProfileDto(p, names) {
  return {
    entries: p.entries.map((e) => ({ allergen: e.allergen, name: names.get(e.allergen) ?? e.allergen, severity: e.severity ?? "not_specified", reactionNotes: e.reactionNotes ?? "", addedAt: e.addedAt ?? null })),
    emergencyNotes: p.emergencyNotes ?? "",
    carriesAdrenaline: p.carriesAdrenaline ?? null,
    healthDetailsConsent: Boolean(p.healthDetailsConsentAt),
    healthDetailsConsentAt: p.healthDetailsConsentAt ?? null,
    updatedAt: p.updatedAt ?? null,
    notice: PROFILE_NOTICE,
    healthDetailsNotice: HEALTH_DETAILS_NOTICE,
  };
}

export async function getAllergyProfile(user) {
  const [profile, names] = await Promise.all([loadProfile(user), allergenNames()]);
  return toProfileDto(profile, names);
}

const hasHealthDetails = ({ entries, emergencyNotes, carriesAdrenaline }) =>
  entries.some((e) => (e.severity && e.severity !== "not_specified") || e.reactionNotes) || Boolean(emergencyNotes) || carriesAdrenaline !== null;

/**
 * Replaces the profile. Health details (severity, notes, adrenaline) are stored only with the
 * member's explicit consent; withdrawing consent removes them and keeps the allergen list.
 */
export async function putAllergyProfile(user, body, ctx = {}) {
  const slugs = body.entries.map((e) => e.allergen);
  if (new Set(slugs).size !== slugs.length) throw ApiError.validation([{ location: "body", path: "entries", message: "Each allergen can be listed once." }]);
  await resolveAllergenSlugs(slugs, { location: "body", path: "entries" });
  const previous = await AllergyProfile.findOne({ user: user._id }).lean();
  const consent = body.healthDetailsConsent;
  let next = {
    entries: body.entries.map((e) => ({
      allergen: e.allergen,
      severity: e.severity ?? "not_specified",
      reactionNotes: e.reactionNotes ?? "",
      addedAt: previous?.entries.find((p) => p.allergen === e.allergen)?.addedAt ?? new Date(),
    })),
    emergencyNotes: body.emergencyNotes ?? "",
    carriesAdrenaline: body.carriesAdrenaline ?? null,
  };
  if (!consent) {
    if (hasHealthDetails(next) && !previous?.healthDetailsConsentAt) {
      throw new ApiError(422, "CONSENT_REQUIRED", "Tick the box to agree to us storing your reaction details, or leave them empty.", [{ location: "body", path: "healthDetailsConsent", message: "Agree to store reaction details, or leave them empty" }]);
    }
    if (consent === false) next = { entries: next.entries.map((e) => ({ ...e, severity: "not_specified", reactionNotes: "" })), emergencyNotes: "", carriesAdrenaline: null };
  }
  const consentAt = consent === false ? null : consent ? (previous?.healthDetailsConsentAt ?? new Date()) : (previous?.healthDetailsConsentAt ?? null);
  const doc = await AllergyProfile.findOneAndUpdate(
    { user: user._id },
    { ...next, healthDetailsConsentAt: consentAt },
    { upsert: true, new: true, runValidators: true, setDefaultsOnInsert: true },
  ).lean();
  await User.updateOne({ _id: user._id }, { allergenProfile: slugs });
  if (consent === false && previous?.healthDetailsConsentAt) await audit("user.health_details_withdrawn", { actor: user._id, target: user._id, ip: ctx.ip }, ctx.logger);
  return toProfileDto(doc, await allergenNames());
}

/** Deletes the whole profile: allergens and health details. */
export async function deleteAllergyProfile(user, ctx = {}) {
  await AllergyProfile.deleteOne({ user: user._id });
  await User.updateOne({ _id: user._id }, { allergenProfile: [] });
  await audit("user.allergy_profile_deleted", { actor: user._id, target: user._id, ip: ctx.ip }, ctx.logger);
}

/** Keeps the detailed profile in step when the allergen list is edited through PATCH /users/me. */
export async function syncProfileSlugs(userId, slugs) {
  const doc = await AllergyProfile.findOne({ user: userId }).lean();
  if (!doc) return;
  const kept = new Map(doc.entries.map((e) => [e.allergen, e]));
  const entries = slugs.map((s) => kept.get(s) ?? { allergen: s, severity: "not_specified", reactionNotes: "", addedAt: new Date() });
  await AllergyProfile.updateOne({ _id: doc._id }, { entries });
}

// ─── saved items ────────────────────────────────────────────────────────────

const TARGETS = {
  dish: { model: Dish, filter: { status: "published" } },
  ingredient: { model: Ingredient, filter: { status: "published" } },
  vendor: { model: Vendor, filter: PUBLIC_VENDOR },
};
const NOUN = { dish: "Dish", ingredient: "Ingredient", vendor: "Vendor" };

export async function saveItem(user, type, id) {
  const { model, filter } = TARGETS[type];
  if (!(await model.exists({ _id: id, ...filter }))) throw ApiError.notFound(NOUN[type]);
  await SavedItem.updateOne({ user: user._id, type, target: id }, { $setOnInsert: { user: user._id, type, target: id } }, { upsert: true });
  return { saved: true };
}

export async function unsaveItem(user, type, id) {
  await SavedItem.deleteOne({ user: user._id, type, target: id });
  return { saved: false };
}

/** Ids of everything of one type the member saved, so pages can show "Saved" on cards. */
export async function savedIds(user, type) {
  const rows = await SavedItem.find({ user: user._id, type }).sort({ createdAt: -1 }).limit(LIMITS.savedIdsPerType).select("target").lean();
  return rows.map((r) => String(r.target));
}

/**
 * Saved items, newest first, with matches against the member's allergy profile. Items that are no
 * longer public (unpublished dish, suspended vendor) are listed as unavailable so they can be removed.
 */
export async function listSaved(user, { type, page, limit }) {
  const filter = { user: user._id, type };
  const [rows, total] = await Promise.all([SavedItem.find(filter).sort({ createdAt: -1, _id: -1 }).skip((page - 1) * limit).limit(limit).lean(), SavedItem.countDocuments(filter)]);
  const ids = rows.map((r) => r.target);
  const slugs = user.allergenProfile ?? [];
  const { model, filter: visible } = TARGETS[type];
  let docs;
  if (type === "dish") docs = await model.find({ _id: { $in: ids }, ...visible }).select(LIST_FIELDS).populate(LIST_POPULATE).lean();
  else if (type === "ingredient") docs = await model.find({ _id: { $in: ids }, ...visible }).select("-searchTerms").populate(ALLERGENS).lean();
  else docs = await model.find({ _id: { $in: ids }, ...visible }).lean();
  const byId = new Map(docs.map((d) => [String(d._id), d]));
  const vendorDishes = type === "vendor" ? await loadDishes(docs.map((d) => d._id), { availableOnly: true }) : null;

  const items = rows.map((r) => {
    const d = byId.get(String(r.target));
    const base = { id: String(r.target), type, savedAt: r.createdAt, available: Boolean(d) };
    if (!d) return { ...base, item: null, profileMatches: [] };
    if (type === "dish") {
      const dto = toDishDto(d);
      return { ...base, item: dto, profileMatches: compareAllergenList(dto.allergens, slugs) };
    }
    if (type === "ingredient") {
      const dto = toIngredientDto(d);
      return { ...base, item: dto, profileMatches: compareAllergenList(dto.allergens, slugs) };
    }
    const card = toVendorCardDto(d, vendorDishes.get(String(d._id)) ?? [], { avoid: slugs });
    return { ...base, item: card, profileMatches: [] };
  });
  return { items, meta: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) } };
}

// ─── dashboard ──────────────────────────────────────────────────────────────

/** Counts and recent activity for /account. Everything is scoped to the signed-in member. */
export async function dashboard(user) {
  const uid = user._id;
  const savedCounts = await SavedItem.aggregate([{ $match: { user: new mongoose.Types.ObjectId(String(uid)) } }, { $group: { _id: "$type", n: { $sum: 1 } } }]);
  const saved = Object.fromEntries(["dish", "ingredient", "vendor"].map((t) => [t, savedCounts.find((c) => c._id === t)?.n ?? 0]));
  const [profile, aiChecks, recentChecks, questions, answers, savedDiscussions, unread, recentQuestions] = await Promise.all([
    loadProfile(user),
    AiAnalysis.countDocuments({ user: uid }),
    AiAnalysis.find({ user: uid }).sort({ createdAt: -1 }).limit(3).select("text createdAt result.identifiedDish result.emergency").lean(),
    Question.countDocuments({ author: uid, status: { $ne: "deleted" } }),
    Answer.countDocuments({ author: uid, status: { $ne: "deleted" } }),
    SavedQuestion.countDocuments({ user: uid }),
    unreadCount(user),
    Question.find({ author: uid, status: { $ne: "deleted" } }).sort({ createdAt: -1 }).limit(3).select("title status answerCount createdAt").lean(),
  ]);
  return {
    profile: {
      allergens: profile.entries.length,
      withSeverity: profile.entries.filter((e) => e.severity && e.severity !== "not_specified").length,
      country: worldCountryDto(user.country),
      region: user.region ?? "",
      preferredLanguage: user.preferredLanguage,
    },
    saved,
    aiChecks,
    recentChecks: recentChecks.map((c) => ({ id: String(c._id), text: c.text.length > 120 ? `${c.text.slice(0, 117)}…` : c.text, identifiedDish: c.result?.identifiedDish ?? "", emergency: Boolean(c.result?.emergency), createdAt: c.createdAt })),
    community: { questions, answers, savedDiscussions },
    recentQuestions: recentQuestions.map((q) => ({ id: String(q._id), title: q.title, status: q.status, answerCount: q.answerCount ?? 0, createdAt: q.createdAt })),
    unreadNotifications: unread,
  };
}

// ─── administrators ─────────────────────────────────────────────────────────

/**
 * A member's personal data for support (user:manage, users ranked below the admin). The reason is
 * required and recorded in the audit log with every view. AI check texts are not included.
 */
export async function personalDataForAdmin(target, actor, { reason }, ctx = {}) {
  const [profile, savedCounts, aiChecks] = await Promise.all([
    getAllergyProfile(target),
    SavedItem.aggregate([{ $match: { user: target._id } }, { $group: { _id: "$type", n: { $sum: 1 } } }]),
    AiAnalysis.countDocuments({ user: target._id }),
  ]);
  await audit("admin.personal_data_viewed", { actor: actor._id, target: target._id, ip: ctx.ip, details: { reason } }, ctx.logger);
  return {
    user: { id: String(target._id), displayName: target.displayName, email: target.email, preferredLanguage: target.preferredLanguage, country: worldCountryDto(target.country), region: target.region ?? "" },
    allergyProfile: profile,
    saved: Object.fromEntries(["dish", "ingredient", "vendor"].map((t) => [t, savedCounts.find((c) => c._id === t)?.n ?? 0])),
    aiChecks,
  };
}
