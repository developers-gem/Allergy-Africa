import { regionsFor } from "../../config/africa.js";
import { hasPermission } from "../../config/permissions.js";
import { ApiError } from "../../lib/ApiError.js";
import { normalizeText, slugify } from "../../lib/text.js";
import { clearGroundingCache } from "../ai/ai.grounding.js";
import { audit } from "../audit/audit.model.js";
import { refreshIngredients } from "../content/recompute.js";
import { flag } from "../content/verification.js";
import { Dish } from "../dishes/dish.model.js";
import { Ingredient } from "../ingredients/ingredient.model.js";
import { IngredientSynonym, TRANSLATION_SYNONYM_KINDS } from "../ingredients/synonym.model.js";
import { User } from "../users/user.model.js";
import { AllergyPhrase, toPhraseDto } from "./allergyPhrase.model.js";
import { Dialect, toDialectDto } from "./dialect.model.js";
import { DishTranslation } from "./dishTranslation.model.js";
import { Language, toLanguageDto } from "./language.model.js";
import { dialectSearchText, languageSearchText } from "./language.service.js";
import { syncDishLocalNames } from "./language.sync.js";
import { Translation } from "./translation.model.js";
import { RESET_REVIEW, toAdminReviewDto } from "./translation.review.js";

const REVIEW_POPULATE = [
  { path: "review.reviewedBy", select: "displayName" },
  { path: "review.nativeSpeaker.by", select: "displayName" },
  { path: "textBy", select: "displayName" },
];

const logAudit = (action, actor, meta, ctx, details) => audit(`language.${action}`, { actor: actor._id, ip: meta?.ip, details }, ctx?.logger);

function duplicate(err, message) {
  if (err?.code === 11000) throw ApiError.conflict(message, "DUPLICATE");
  throw err;
}

async function findLanguage(code) {
  const language = await Language.findOne({ code }).lean();
  if (!language) throw ApiError.notFound("Language");
  return language;
}

// ─── coverage ────────────────────────────────────────────────────────────────

/** Per-language counts of translated, approved, native-verified, AI-unreviewed and missing items. */
async function coverage(codes) {
  const group = (model, match, target) =>
    model.aggregate([
      { $match: { language: { $in: codes }, ...match } },
      {
        $group: {
          _id: { language: "$language", target },
          live: { $max: { $cond: [{ $ne: ["$review.status", "rejected"] }, 1, 0] } },
          approved: { $max: { $cond: [{ $eq: ["$review.status", "approved"] }, 1, 0] } },
          native: { $max: { $cond: [{ $and: [{ $eq: ["$review.status", "approved"] }, "$review.nativeSpeaker.verified"] }, 1, 0] } },
          unreviewed: { $sum: { $cond: [{ $eq: ["$review.status", "unreviewed"] }, 1, 0] } },
          ai: { $sum: { $cond: [{ $and: [{ $eq: ["$origin", "ai_generated"] }, { $in: ["$review.status", ["unreviewed", "needs_revision"]] }] }, 1, 0] } },
          revision: { $sum: { $cond: [{ $eq: ["$review.status", "needs_revision"] }, 1, 0] } },
        },
      },
      { $group: { _id: "$_id.language", translated: { $sum: "$live" }, approved: { $sum: "$approved" }, nativeVerified: { $sum: "$native" }, unreviewed: { $sum: "$unreviewed" }, aiUnreviewed: { $sum: "$ai" }, needsRevision: { $sum: "$revision" } } },
    ]);
  const [phraseTotal, ingredientTotal, dishTotal, phrases, ingredients, dishes] = await Promise.all([
    AllergyPhrase.countDocuments({ isActive: true }),
    Ingredient.countDocuments({ status: { $ne: "archived" } }),
    Dish.countDocuments({ status: { $ne: "archived" } }),
    group(Translation, { entityType: "phrase" }, "$key"),
    group(IngredientSynonym, { kind: { $in: TRANSLATION_SYNONYM_KINDS } }, "$ingredient"),
    group(DishTranslation, { field: "name" }, "$dish"),
  ]);
  const index = (rows) => new Map(rows.map((r) => [r._id, r]));
  const [p, i, d] = [index(phrases), index(ingredients), index(dishes)];
  const block = (row, total) => {
    const { translated = 0, approved = 0, nativeVerified = 0, unreviewed = 0, aiUnreviewed = 0, needsRevision = 0 } = row ?? {};
    return { total, translated, missing: Math.max(0, total - translated), approved, nativeVerified, unreviewed, aiUnreviewed, needsRevision };
  };
  return (code) => ({ phrases: block(p.get(code), phraseTotal), ingredients: block(i.get(code), ingredientTotal), dishes: block(d.get(code), dishTotal) });
}

// ─── languages ───────────────────────────────────────────────────────────────

const adminLanguageDto = (l, dialects, cov) => ({
  ...toLanguageDto(l, dialects),
  aiPromptHint: l.aiPromptHint ?? "",
  notes: l.notes ?? "",
  order: l.order ?? 100,
  isActive: l.isActive !== false,
  reviewerCount: l.reviewers?.length ?? 0,
  coverage: cov,
  version: l.__v ?? 0,
  updatedAt: l.updatedAt,
});

export async function adminListLanguages() {
  const languages = await Language.find().sort({ order: 1, name: 1 }).lean();
  const codes = languages.map((l) => l.code);
  const [dialects, cov] = await Promise.all([Dialect.find({ language: { $in: codes } }).sort({ order: 1, name: 1 }).lean(), coverage(codes)]);
  return languages.map((l) => adminLanguageDto(l, dialects.filter((d) => d.language === l.code), cov(l.code)));
}

export async function adminGetLanguage(code) {
  const language = await Language.findOne({ code }).populate({ path: "reviewers.user", select: "displayName email role status" }).lean();
  if (!language) throw ApiError.notFound("Language");
  const [dialects, cov] = await Promise.all([Dialect.find({ language: code }).sort({ order: 1, name: 1 }).lean(), coverage([code])]);
  const reviewed = await reviewCounts(code);
  return {
    ...adminLanguageDto(language, dialects, cov(code)),
    dialects: dialects.map((d) => ({ ...toDialectDto(d), isActive: d.isActive !== false, order: d.order, source: d.source })),
    reviewers: (language.reviewers ?? [])
      .filter((r) => r.user)
      .map((r) => ({
        user: { id: String(r.user._id), displayName: r.user.displayName, email: r.user.email, role: r.user.role, status: r.user.status },
        canReview: hasPermission(r.user.role, "translation:verify") && r.user.status === "active",
        nativeSpeaker: r.nativeSpeaker,
        dialects: (r.dialects ?? []).map(String),
        notes: r.notes ?? "",
        addedAt: r.addedAt,
        reviews: reviewed.get(String(r.user._id)) ?? { approved: 0, nativeVerified: 0 },
      })),
  };
}

/** How many translations each person approved and native-verified in this language. */
async function reviewCounts(code) {
  const counts = new Map();
  for (const model of [Translation, IngredientSynonym, DishTranslation]) {
    const rows = await model.aggregate([
      { $match: { language: code, "review.status": "approved" } },
      { $group: { _id: "$review.reviewedBy", approved: { $sum: 1 } } },
    ]);
    const native = await model.aggregate([
      { $match: { language: code, "review.status": "approved", "review.nativeSpeaker.verified": true } },
      { $group: { _id: "$review.nativeSpeaker.by", n: { $sum: 1 } } },
    ]);
    for (const r of rows) {
      const c = counts.get(String(r._id)) ?? { approved: 0, nativeVerified: 0 };
      counts.set(String(r._id), { ...c, approved: c.approved + r.approved });
    }
    for (const r of native) {
      const c = counts.get(String(r._id)) ?? { approved: 0, nativeVerified: 0 };
      counts.set(String(r._id), { ...c, nativeVerified: c.nativeVerified + r.n });
    }
  }
  return counts;
}

const languageData = (input) => {
  const data = { ...input, regions: regionsFor(input.countries, []) };
  return { ...data, searchText: languageSearchText(data) };
};

export async function createLanguage(input, actor, meta, ctx) {
  await Language.create({ ...languageData(input), createdBy: actor._id, updatedBy: actor._id }).catch((err) => duplicate(err, `A language with code "${input.code}" already exists.`));
  await logAudit("created", actor, meta, ctx, { code: input.code, name: input.name });
  return adminGetLanguage(input.code);
}

export async function updateLanguage(code, { version, ...input }, actor, meta, ctx) {
  const previous = await findLanguage(code);
  if (code === "en" && (!input.isActive || !input.flags.aiAnswers)) {
    throw ApiError.conflict("English is the fallback language for AI answers and can't be deactivated or removed from AI answers.", "LANGUAGE_REQUIRED");
  }
  const result = await Language.updateOne({ code, __v: version }, { $set: { ...languageData(input), updatedBy: actor._id }, $inc: { __v: 1 } }, { runValidators: true });
  if (!result.matchedCount) throw ApiError.conflict("Someone else changed this language since you opened it. Reload and apply your changes again.", "VERSION_CONFLICT");
  const changed = Object.keys(input).filter((k) => JSON.stringify(input[k]) !== JSON.stringify(previous[k]));
  await logAudit("updated", actor, meta, ctx, { code, changed });
  return adminGetLanguage(code);
}

// ─── dialects ────────────────────────────────────────────────────────────────

const dialectData = (code, input) => {
  const data = { ...input, language: code, regions: regionsFor(input.countries, []) };
  return { ...data, searchText: dialectSearchText(data) };
};

export async function createDialect(code, input, actor, meta, ctx) {
  await findLanguage(code);
  const slug = input.slug || slugify(input.name);
  const doc = await Dialect.create({ ...dialectData(code, input), slug, source: "editor", createdBy: actor._id, updatedBy: actor._id }).catch((err) =>
    duplicate(err, `This language already has a dialect "${slug}".`),
  );
  await logAudit("dialect_created", actor, meta, ctx, { code, dialect: slug });
  return toDialectDto(doc.toObject());
}

export async function updateDialect(id, input, actor, meta, ctx) {
  const dialect = await Dialect.findById(id).lean();
  if (!dialect) throw ApiError.notFound("Dialect");
  await Dialect.updateOne({ _id: id }, { $set: { ...dialectData(dialect.language, input), updatedBy: actor._id } }, { runValidators: true });
  await logAudit("dialect_updated", actor, meta, ctx, { code: dialect.language, dialect: dialect.slug });
  return toDialectDto(await Dialect.findById(id).lean());
}

/** Dialects that translations use can't be deleted; deactivate them instead. */
export async function deleteDialect(id, actor, meta, ctx) {
  const dialect = await Dialect.findById(id).lean();
  if (!dialect) throw ApiError.notFound("Dialect");
  const used = (await Promise.all([Translation, IngredientSynonym, DishTranslation].map((m) => m.countDocuments({ dialect: id })))).reduce((a, b) => a + b, 0);
  if (used) throw ApiError.conflict(`${used} translation(s) are marked as ${dialect.name}. Change them or deactivate the dialect instead.`, "IN_USE");
  await Dialect.deleteOne({ _id: id });
  await Language.updateMany({ code: dialect.language }, { $pull: { "reviewers.$[].dialects": dialect._id } });
  await logAudit("dialect_deleted", actor, meta, ctx, { code: dialect.language, dialect: dialect.slug });
}

// ─── reviewers ───────────────────────────────────────────────────────────────

/** Assigns (or updates) a language reviewer. They must already have a role that can verify translations. */
export async function setReviewer(code, userId, { nativeSpeaker, dialects, notes }, actor, meta, ctx) {
  await findLanguage(code);
  const user = await User.findById(userId).select("displayName role status").lean();
  if (!user) throw ApiError.notFound("User");
  if (!hasPermission(user.role, "translation:verify")) {
    throw ApiError.conflict(`${user.displayName} can't review translations with their current role. Give them the Language reviewer (or Content editor) role first.`, "ROLE_REQUIRED");
  }
  if (dialects.length && (await Dialect.countDocuments({ _id: { $in: dialects }, language: code })) !== dialects.length) {
    throw ApiError.validation([{ location: "body", path: "dialects", message: "Unknown dialect for this language" }]);
  }
  const entry = { user: user._id, nativeSpeaker, dialects, notes, addedBy: actor._id, addedAt: new Date() };
  const updated = await Language.updateOne({ code, "reviewers.user": user._id }, { $set: { "reviewers.$.nativeSpeaker": nativeSpeaker, "reviewers.$.dialects": dialects, "reviewers.$.notes": notes } });
  if (!updated.matchedCount) await Language.updateOne({ code }, { $push: { reviewers: entry } });
  await logAudit("reviewer_set", actor, meta, ctx, { code, user: String(user._id), nativeSpeaker });
  return adminGetLanguage(code);
}

export async function removeReviewer(code, userId, actor, meta, ctx) {
  await findLanguage(code);
  await Language.updateOne({ code }, { $pull: { reviewers: { user: userId } } });
  await logAudit("reviewer_removed", actor, meta, ctx, { code, user: String(userId) });
  return adminGetLanguage(code);
}

/** Users who could be assigned as reviewers (their role can verify translations). */
export async function reviewerCandidates(q) {
  const roles = ["content_editor", "language_reviewer", "admin", "super_admin"].filter((r) => hasPermission(r, "translation:verify"));
  const filter = { role: { $in: roles }, status: "active" };
  if (q) filter.$or = [{ displayName: { $regex: q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), $options: "i" } }, { email: q.toLowerCase() }];
  const users = await User.find(filter).select("displayName email role").sort({ displayName: 1 }).limit(20).lean();
  return users.map((u) => ({ id: String(u._id), displayName: u.displayName, email: u.email, role: u.role }));
}

// ─── allergy phrases ─────────────────────────────────────────────────────────

export async function adminListPhrases() {
  const phrases = await AllergyPhrase.find().sort({ order: 1, key: 1 }).lean();
  const counts = await Translation.aggregate([{ $match: { entityType: "phrase", "review.status": { $ne: "rejected" } } }, { $group: { _id: "$key", languages: { $addToSet: "$language" } } }]);
  const byKey = new Map(counts.map((c) => [c._id, c.languages.length]));
  return phrases.map((p) => ({ ...toPhraseDto(p), translatedLanguages: byKey.get(p.key) ?? 0, version: p.__v ?? 0 }));
}

export async function createPhrase(input, actor, meta, ctx) {
  await AllergyPhrase.create({ ...input, createdBy: actor._id, updatedBy: actor._id }).catch((err) => duplicate(err, `A phrase with key "${input.key}" already exists.`));
  await logAudit("phrase_created", actor, meta, ctx, { key: input.key });
  return toPhraseDto(await AllergyPhrase.findOne({ key: input.key }).lean());
}

/**
 * Changing a phrase's English text changes what every translation of it must say, so all its
 * translations go back to "unreviewed" (they are kept so translators can adjust them).
 */
export async function updatePhrase(key, { version, ...input }, actor, meta, ctx) {
  const previous = await AllergyPhrase.findOne({ key }).lean();
  if (!previous) throw ApiError.notFound("Phrase");
  const result = await AllergyPhrase.updateOne({ key, __v: version }, { $set: { ...input, updatedBy: actor._id }, $inc: { __v: 1 } }, { runValidators: true });
  if (!result.matchedCount) throw ApiError.conflict("Someone else changed this phrase since you opened it. Reload and apply your changes again.", "VERSION_CONFLICT");
  let reset = 0;
  if (previous.english !== input.english) {
    reset = (await Translation.updateMany({ entityType: "phrase", key, "review.status": { $in: ["approved", "needs_revision"] } }, { $set: { ...RESET_REVIEW, "review.notes": `The English phrase changed from "${previous.english}". Check the translation still matches.` } })).modifiedCount;
  }
  await logAudit("phrase_updated", actor, meta, ctx, { key, englishChanged: previous.english !== input.english, translationsSentForReview: reset });
  return { ...toPhraseDto(await AllergyPhrase.findOne({ key }).lean()), translationsSentForReview: reset };
}

export async function deletePhrase(key, actor, meta, ctx) {
  const phrase = await AllergyPhrase.findOne({ key }).lean();
  if (!phrase) throw ApiError.notFound("Phrase");
  const used = await Translation.countDocuments({ entityType: "phrase", key });
  if (used) throw ApiError.conflict(`This phrase has ${used} translation(s). Deactivate it instead, or delete its translations first.`, "IN_USE");
  await AllergyPhrase.deleteOne({ key });
  await logAudit("phrase_deleted", actor, meta, ctx, { key });
}

// ─── translations ────────────────────────────────────────────────────────────

/**
 * The three translation stores behind one admin API:
 *  phrase      Translation (entityType "phrase")
 *  ingredient  IngredientSynonym (local names, translations and spellings: the AI checker matches these)
 *  dish        DishTranslation (names sync to Dish.localNames)
 */
const KINDS = {
  phrase: { model: Translation, textField: "text", label: "phrase translation", after: async () => {} },
  ingredient: {
    model: IngredientSynonym,
    textField: "term",
    label: "ingredient name",
    after: async (doc) => {
      await refreshIngredients([doc.ingredient]);
      clearGroundingCache();
    },
  },
  dish: { model: DishTranslation, textField: "text", label: "dish translation", after: async (doc) => (doc.field === "name" ? syncDishLocalNames(doc.dish) : undefined) },
};

function adminTranslationDto(kind, t, dialects) {
  const d = t.dialect ? dialects.get(String(t.dialect._id ?? t.dialect)) : null;
  return {
    id: String(t._id),
    kind,
    language: t.language,
    text: kind === "ingredient" ? t.term : t.text,
    backTranslation: t.backTranslation || "",
    dialect: d ? { id: String(d._id), slug: d.slug, name: d.name } : null,
    ...(kind === "dish" ? { field: t.field, label: t.label ?? null } : {}),
    ...(kind === "ingredient" ? { synonymKind: t.kind, contentStatus: t.status } : {}),
    ...toAdminReviewDto(t),
  };
}

function matchesState(state, translations) {
  const live = translations.filter((t) => t.reviewStatus !== "rejected");
  switch (state) {
    case "missing":
      return live.length === 0;
    case "unreviewed":
      return translations.some((t) => t.reviewStatus === "unreviewed");
    case "ai_unreviewed":
      return translations.some((t) => t.aiUnreviewed && t.reviewStatus !== "rejected");
    case "needs_revision":
      return translations.some((t) => t.reviewStatus === "needs_revision");
    case "approved":
      return translations.some((t) => t.reviewStatus === "approved");
    case "native_verified":
      return translations.some((t) => t.nativeSpeakerVerified);
    case "rejected":
      return translations.some((t) => t.reviewStatus === "rejected");
    default:
      return true;
  }
}

async function loadTargets(kind) {
  if (kind === "phrase") {
    const phrases = await AllergyPhrase.find().sort({ order: 1, key: 1 }).lean();
    return phrases.map((p) => ({ id: p.key, key: p.key, label: p.english, category: p.category, context: p.context ?? "", active: p.isActive !== false }));
  }
  const model = kind === "ingredient" ? Ingredient : Dish;
  const docs = await model.find({ status: { $ne: "archived" } }).select("slug name status").sort({ name: 1 }).lean();
  return docs.map((d) => ({ id: String(d._id), slug: d.slug, label: d.name, contentStatus: d.status, active: true }));
}

async function loadTranslations(kind, code) {
  const { model } = KINDS[kind];
  const filter = kind === "phrase" ? { entityType: "phrase", language: code } : kind === "ingredient" ? { language: code, kind: { $in: TRANSLATION_SYNONYM_KINDS } } : { language: code };
  return model.find(filter).populate(REVIEW_POPULATE).sort({ createdAt: 1 }).lean();
}

const targetOf = (kind, t) => (kind === "phrase" ? t.key : String(kind === "ingredient" ? t.ingredient : t.dish));

/** Every target (phrase, ingredient or dish) with its translations in one language, including missing ones. */
export async function listTranslationRows(code, { kind, state, q, page, limit }) {
  await findLanguage(code);
  const [targets, translations, dialects] = await Promise.all([loadTargets(kind), loadTranslations(kind, code), Dialect.find({ language: code }).lean()]);
  const byDialect = new Map(dialects.map((d) => [String(d._id), d]));
  const grouped = new Map();
  for (const t of translations) grouped.set(targetOf(kind, t), [...(grouped.get(targetOf(kind, t)) ?? []), adminTranslationDto(kind, t, byDialect)]);
  const n = q ? normalizeText(q) : "";
  const rows = targets
    .filter((t) => t.active || grouped.has(t.id))
    .map((t) => ({ target: { kind, ...t }, translations: grouped.get(t.id) ?? [] }))
    .filter((r) => matchesState(state, r.translations))
    .filter((r) => !n || normalizeText(r.target.label).includes(n) || r.translations.some((t) => normalizeText(t.text).includes(n)));
  const total = rows.length;
  return { items: rows.slice((page - 1) * limit, page * limit), meta: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) } };
}

async function checkDialect(code, dialect) {
  if (dialect && !(await Dialect.exists({ _id: dialect, language: code }))) {
    throw ApiError.validation([{ location: "body", path: "dialect", message: "That dialect does not belong to this language" }]);
  }
}

async function getTranslation(kind, id) {
  const doc = await KINDS[kind].model.findById(id).populate(REVIEW_POPULATE).lean();
  if (!doc || (kind === "phrase" && doc.entityType !== "phrase") || (kind === "ingredient" && !TRANSLATION_SYNONYM_KINDS.includes(doc.kind))) throw ApiError.notFound("Translation");
  return doc;
}

async function translationDto(kind, id) {
  const doc = await getTranslation(kind, id);
  const dialects = new Map((await Dialect.find({ language: doc.language }).lean()).map((d) => [String(d._id), d]));
  return adminTranslationDto(kind, doc, dialects);
}

/** Adds a translation written by a person. AI drafts go through draftPhraseTranslations. */
export async function createTranslation(input, actor, meta, ctx) {
  const { kind, target, language: code, dialect, text, backTranslation } = input;
  await findLanguage(code);
  await checkDialect(code, dialect);
  const base = { language: code, dialect, backTranslation, origin: "human", textBy: actor._id, createdBy: actor._id, updatedBy: actor._id };
  let doc;
  if (kind === "phrase") {
    if (!(await AllergyPhrase.exists({ key: target }))) throw ApiError.notFound("Phrase");
    doc = await Translation.create({ ...base, entityType: "phrase", key: target, text }).catch((err) =>
      duplicate(err, dialect ? "This phrase already has a translation for that dialect. Edit it instead." : "This phrase already has a general translation in this language. Edit it, or add a dialect version."),
    );
  } else if (kind === "ingredient") {
    if (!(await Ingredient.exists({ _id: target }))) throw ApiError.notFound("Ingredient");
    // Ingredient names change what the AI checker matches, so they go live only when a content editor publishes them.
    const status = hasPermission(actor.role, "content:publish") ? "published" : "in_review";
    doc = await IngredientSynonym.create({
      ...base,
      ingredient: target,
      term: text,
      normalized: normalizeText(text),
      kind: input.synonymKind,
      status,
      verification: { status: "unverified", flags: [flag("language_hub", "Added from the language hub; a food expert should confirm it names this ingredient.")] },
    }).catch((err) => duplicate(err, "This ingredient already has that name in this language."));
  } else {
    if (!(await Dish.exists({ _id: target }))) throw ApiError.notFound("Dish");
    if (input.field === "description" && (await DishTranslation.exists({ dish: target, language: code, dialect, field: "description" }))) {
      throw ApiError.conflict("This dish already has a description in this language (and dialect). Edit it instead.", "DUPLICATE");
    }
    doc = await DishTranslation.create({ ...base, dish: target, field: input.field, text, normalized: normalizeText(text), label: input.label }).catch((err) =>
      duplicate(err, "This dish already has that name in this language."),
    );
  }
  await KINDS[kind].after(doc.toObject());
  await logAudit("translation_created", actor, meta, ctx, { kind, language: code, target, id: String(doc._id) });
  return translationDto(kind, doc._id);
}

/** Edits the text. Any change sends the translation back to "unreviewed" and clears native-speaker verification. */
export async function updateTranslation(kind, id, { version, text, backTranslation, dialect, label }, actor, meta, ctx) {
  const doc = await getTranslation(kind, id);
  await checkDialect(doc.language, dialect);
  const { model, textField } = KINDS[kind];
  const textChanged = doc[textField] !== text || (doc.backTranslation ?? "") !== backTranslation || String(doc.dialect?._id ?? doc.dialect ?? null) !== String(dialect ?? null);
  const set = { [textField]: text, backTranslation, dialect, updatedBy: actor._id };
  if (kind !== "phrase") set.normalized = normalizeText(text);
  if (kind === "dish" && label !== undefined) set.label = label;
  if (textChanged) Object.assign(set, RESET_REVIEW, { textBy: actor._id });
  const update = { $set: set, $inc: { __v: 1 } };
  if (kind === "ingredient" && textChanged) {
    if (!hasPermission(actor.role, "content:publish") && doc.status === "published") set.status = "in_review";
    if (doc.verification?.status === "verified") {
      set["verification.status"] = "needs_review";
      update.$push = { "verification.flags": flag("edited_after_verification", "Name changed in the language hub after verification; needs a fresh review.") };
    }
  }
  const result = await model.updateOne({ _id: id, __v: version }, update, { runValidators: true }).catch((err) => duplicate(err, "That text already exists for this item in this language."));
  if (!result.matchedCount) throw ApiError.conflict("Someone else changed this translation since you opened it. Reload and apply your changes again.", "VERSION_CONFLICT");
  const fresh = await model.findById(id).lean();
  await KINDS[kind].after(fresh);
  await logAudit("translation_updated", actor, meta, ctx, { kind, language: doc.language, id: String(id), textChanged, wasApproved: doc.review?.status === "approved" });
  return translationDto(kind, id);
}

/**
 * Language review. Only reviewers assigned to the translation's language may review it; only those
 * recorded as native speakers may record native-speaker verification; nobody approves text they wrote.
 */
export async function reviewTranslation(kind, id, { action, nativeSpeakerVerified, notes }, actor, meta, ctx) {
  const doc = await getTranslation(kind, id);
  const language = await findLanguage(doc.language);
  const reviewer = (language.reviewers ?? []).find((r) => String(r.user) === String(actor._id));
  if (!reviewer) {
    throw ApiError.forbidden(`Only reviewers assigned to ${language.name} can review ${language.name} translations. An administrator can assign you under Languages → ${language.name} → Reviewers.`);
  }
  if (nativeSpeakerVerified && !reviewer.nativeSpeaker) {
    throw ApiError.forbidden("Only reviewers recorded as native speakers of this language can record native-speaker verification.");
  }
  if (action === "approve" && doc.textBy && String(doc.textBy._id ?? doc.textBy) === String(actor._id)) {
    throw ApiError.forbidden("You wrote this text, so another reviewer needs to approve it.");
  }
  const now = new Date();
  const set = { "review.notes": notes, "review.reviewedBy": actor._id, "review.reviewedAt": now };
  if (action === "approve") {
    set["review.status"] = "approved";
    if (nativeSpeakerVerified) set["review.nativeSpeaker"] = { verified: true, by: actor._id, at: now };
    else if (nativeSpeakerVerified === false) set["review.nativeSpeaker"] = { verified: false, by: null, at: null };
  } else {
    set["review.status"] = action === "request_changes" ? "needs_revision" : action === "reject" ? "rejected" : "unreviewed";
    set["review.nativeSpeaker"] = { verified: false, by: null, at: null };
  }
  await KINDS[kind].model.updateOne({ _id: id }, { $set: set, $inc: { __v: 1 } });
  await KINDS[kind].after(await KINDS[kind].model.findById(id).lean());
  await logAudit("translation_reviewed", actor, meta, ctx, { kind, language: doc.language, id: String(id), action, from: doc.review?.status ?? "unreviewed", nativeSpeakerVerified: Boolean(nativeSpeakerVerified), origin: doc.origin });
  return translationDto(kind, id);
}

export async function deleteTranslation(kind, id, actor, meta, ctx) {
  const doc = await getTranslation(kind, id);
  await KINDS[kind].model.deleteOne({ _id: id });
  await KINDS[kind].after(doc);
  await logAudit("translation_deleted", actor, meta, ctx, { kind, language: doc.language, id: String(id), text: kind === "ingredient" ? doc.term : doc.text });
}

/** Phrases with no general translation in this language (the targets an AI draft may fill). */
export async function missingPhraseKeys(code, keys) {
  const phrases = await AllergyPhrase.find({ isActive: true, ...(keys?.length ? { key: { $in: keys } } : {}) }).sort({ order: 1 }).lean();
  const existing = new Set(await Translation.distinct("key", { entityType: "phrase", language: code, dialect: null }));
  return phrases.filter((p) => !existing.has(p.key));
}
