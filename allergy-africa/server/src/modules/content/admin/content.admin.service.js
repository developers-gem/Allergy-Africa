import mongoose from "mongoose";
import { ApiError } from "../../../lib/ApiError.js";
import { EXPORT_MAX_ROWS } from "../../../lib/csv.js";
import { paginate } from "../../../lib/pagination.js";
import { escapeRegex } from "../../../lib/text.js";
import { clearGroundingCache } from "../../ai/ai.grounding.js";
import { audit } from "../../audit/audit.model.js";
import { flag, toAdminVerificationDto } from "../verification.js";
import { entity, POPULATE_SELECT } from "./entities.js";

const { ObjectId } = mongoose.Types;

/** Values at a dotted path, flattening arrays ("ingredients.ingredient" → every link's ingredient). */
function valuesAt(obj, path) {
  const [head, ...rest] = path.split(".");
  const value = obj?.[head];
  if (value === undefined || value === null) return [];
  const items = Array.isArray(value) ? value : [value];
  return rest.length ? items.flatMap((v) => valuesAt(v, rest.join("."))) : items;
}

/** Replaces populated documents at a path with { id, label } for the editor UI. */
function labelRefs(obj, path) {
  const [head, ...rest] = path.split(".");
  if (!obj || obj[head] === undefined || obj[head] === null) return;
  const toRef = (v) => (v && typeof v === "object" && v._id ? { id: String(v._id), label: v.name ?? v.title ?? v.term ?? v.slug, slug: v.slug ?? null, status: v.status ?? null } : v ? { id: String(v), label: "(missing)", slug: null, status: null } : null);
  if (!rest.length) obj[head] = Array.isArray(obj[head]) ? obj[head].map(toRef) : toRef(obj[head]);
  else for (const item of Array.isArray(obj[head]) ? obj[head] : [obj[head]]) labelRefs(item, rest.join("."));
}

/** Converts ObjectIds to strings (and subdocument `_id` to `id`) throughout a lean document. */
function plain(value) {
  if (value instanceof ObjectId) return String(value);
  if (value instanceof Date || value === null || typeof value !== "object") return value;
  if (Array.isArray(value)) return value.map(plain);
  return Object.fromEntries(Object.entries(value).map(([k, v]) => [k === "_id" ? "id" : k, plain(v)]));
}

function toAdminDto(def, doc) {
  for (const path of def.populate) labelRefs(doc, path);
  const { _id, __v, searchText: _s, verification, createdBy: _c, updatedBy: _u, ...rest } = doc;
  return { id: String(_id), version: __v ?? 0, ...plain(rest), verification: toAdminVerificationDto(verification) };
}

const populateSpec = (def) => def.populate.map((path) => ({ path, select: `${POPULATE_SELECT} status` }));

async function checkRefs(def, data) {
  const details = [];
  for (const [path, model] of def.refs) {
    const ids = [...new Set(valuesAt(data, path).filter(Boolean).map(String))];
    if (!ids.length) continue;
    const found = new Set((await model.find({ _id: { $in: ids } }).select("_id").lean()).map((d) => String(d._id)));
    for (const id of ids) if (!found.has(id)) details.push({ location: "body", path, message: `Unknown reference ${id}` });
  }
  if (details.length) throw ApiError.validation(details);
}

// Every content write goes through here, so this also drops the AI checker's cached term index
// (new or renamed dishes and ingredients are matched at once).
function auditContent(action, def, doc, actor, meta, ctx, details = {}) {
  clearGroundingCache();
  return audit(`content.${action}`, { actor: actor._id, ip: meta.ip, details: { entity: def.label, id: String(doc._id), title: doc[def.titleField], ...details } }, ctx.logger);
}

async function findOrThrow(def, id, select) {
  const doc = await def.model.findById(id).select(select ?? "").lean();
  if (!doc) throw ApiError.notFound(def.label);
  return doc;
}

function listFilter(def, { q, status, verification, ...extra }) {
  const and = [def.listFilters?.(extra) ?? {}];
  if (q) {
    const rx = { $regex: escapeRegex(q), $options: "i" };
    and.push({ $or: def.search.map((field) => ({ [field]: rx })) });
  }
  if (status) and.push({ status });
  if (verification) and.push({ "verification.status": verification });
  return { $and: and };
}

export async function listRecords(name, { page, limit, sort, ...query }) {
  const def = entity(name);
  const { items, meta } = await paginate(def.model, listFilter(def, query), {
    page,
    limit,
    sort: { ...(sort ?? def.defaultSort ?? { [def.titleField]: 1 }), _id: 1 },
    select: def.listSelect,
    populate: def.populate.filter((p) => def.listSelect.split(" ").includes(p.split(".")[0])).map((path) => ({ path, select: POPULATE_SELECT })),
  });
  return {
    items: items.map((doc) => {
      const dto = toAdminDto(def, doc);
      if (doc.allergenReview) dto.allergenReview = doc.allergenReview.length; // count only in lists
      if (doc.images) dto.images = doc.images.length;
      return dto;
    }),
    meta,
  };
}

/** Flat rows for CSV export: identity, status, verification and dates (not the full record). */
export async function recordsForExport(name, { sort, ...query }) {
  const def = entity(name);
  const docs = await def.model
    .find(listFilter(def, query))
    .sort({ ...(sort ?? def.defaultSort ?? { [def.titleField]: 1 }), _id: 1 })
    .limit(EXPORT_MAX_ROWS + 1)
    .select(`${def.titleField} slug status verification.status verification.reviewedAt createdAt updatedAt`)
    .lean();
  return docs.map((d) => ({
    id: String(d._id),
    title: d[def.titleField],
    slug: d.slug ?? "",
    status: d.status,
    verification: d.verification?.status ?? "unverified",
    reviewedAt: d.verification?.reviewedAt ?? null,
    createdAt: d.createdAt,
    updatedAt: d.updatedAt,
  }));
}

/**
 * Sets the status of many records. Each record goes through setRecordStatus (same permission checks
 * and audit entry as one at a time); failures are reported per record.
 */
export async function bulkSetStatus(name, { ids, status }, actor, meta, ctx, opts) {
  const results = [];
  for (const id of [...new Set(ids)]) {
    try {
      await setRecordStatus(name, id, status, actor, meta, ctx, opts);
      results.push({ id, ok: true });
    } catch (err) {
      results.push({ id, ok: false, code: err.code ?? "ERROR", message: err.status ? err.message : "Couldn't change the status" });
    }
  }
  return { results, succeeded: results.filter((r) => r.ok).length, failed: results.filter((r) => !r.ok).length };
}

export async function getRecord(name, id) {
  const def = entity(name);
  const doc = await def.model.findById(id).select("+searchText").populate(populateSpec(def)).populate({ path: "verification.reviewedBy", select: "displayName" }).lean();
  if (!doc) throw ApiError.notFound(def.label);
  return toAdminDto(def, doc);
}

/** New records start as drafts and unverified, whatever the request says. */
export async function createRecord(name, input, actor, meta, ctx) {
  const def = entity(name);
  await checkRefs(def, input);
  const data = def.prepare(input);
  const doc = await def.model.create({ ...data, status: "draft", verification: { status: "unverified" }, createdBy: actor._id, updatedBy: actor._id });
  await def.afterWrite?.(doc.toObject(), null, actor);
  await auditContent("created", def, doc, actor, meta, ctx);
  return getRecord(name, doc._id);
}

/**
 * Replaces a record's editable fields. `version` must match (optimistic concurrency), so two editors
 * cannot silently overwrite each other. Editing a verified record sends it back for review.
 */
export async function updateRecord(name, id, { version, ...input }, actor, meta, ctx) {
  const def = entity(name);
  const previous = await findOrThrow(def, id);
  await checkRefs(def, input);
  const data = def.prepare(input);
  const update = { $set: { ...data, updatedBy: actor._id }, $inc: { __v: 1 } };
  if (previous.verification?.status === "verified") {
    update.$set["verification.status"] = "needs_review";
    update.$push = { "verification.flags": flag("edited_after_verification", `Edited by ${actor.displayName ?? "an editor"} after verification; needs a fresh review.`) };
  }
  const result = await def.model.updateOne({ _id: id, __v: version }, update, { runValidators: true });
  if (!result.matchedCount) {
    throw ApiError.conflict("Someone else changed this record since you opened it. Reload to see their changes, then apply yours again.", "VERSION_CONFLICT");
  }
  const doc = await findOrThrow(def, id);
  await def.afterWrite?.(doc, previous, actor);
  await auditContent("updated", def, doc, actor, meta, ctx);
  return getRecord(name, id);
}

const PUBLISH_TRANSITIONS = new Set(["published", "archived"]);

/** draft ↔ in_review needs content:write; publishing, unpublishing and archiving need content:publish. */
export async function setRecordStatus(name, id, status, actor, meta, ctx, { canPublish }) {
  const def = entity(name);
  const previous = await findOrThrow(def, id);
  if ((PUBLISH_TRANSITIONS.has(status) || PUBLISH_TRANSITIONS.has(previous.status)) && !canPublish) {
    throw ApiError.forbidden("Publishing, unpublishing and archiving need the content:publish permission.");
  }
  const set = { status, updatedBy: actor._id };
  if (status === "published" && "publishedAt" in def.model.schema.paths && !previous.publishedAt) set.publishedAt = new Date();
  await def.model.updateOne({ _id: id }, { $set: set, $inc: { __v: 1 } });
  const doc = await findOrThrow(def, id);
  await def.afterWrite?.(doc, previous, actor);
  await auditContent("status_changed", def, doc, actor, meta, ctx, { from: previous.status, to: status });
  return getRecord(name, id);
}

/**
 * Records expert review. A record can only be marked verified when it has no open flags (resolve them in
 * the same request) and, for dishes, when declared allergens and ingredient data agree.
 */
export async function setRecordVerification(name, id, { status, notes, resolveFlags = [], addFlags = [] }, actor, meta, ctx) {
  const def = entity(name);
  const doc = await def.model.findById(id);
  if (!doc) throw ApiError.notFound(def.label);
  const v = doc.verification;
  const now = new Date();
  for (const flagId of resolveFlags) {
    const f = v.flags.id(flagId);
    if (!f) throw ApiError.validation([{ location: "body", path: "resolveFlags", message: `Unknown flag ${flagId}` }]);
    if (!f.resolvedAt) Object.assign(f, { resolvedAt: now, resolvedBy: actor._id });
  }
  for (const f of addFlags) v.flags.push({ ...f, field: f.field ?? null, createdAt: now, createdBy: actor._id });

  const next = status ?? (addFlags.length ? "needs_review" : v.status);
  if (next === "verified") {
    const open = v.flags.filter((f) => !f.resolvedAt);
    if (open.length) throw ApiError.conflict(`Resolve the ${open.length} open flag(s) before marking this verified.`, "OPEN_FLAGS");
    if (doc.allergenReview?.length) {
      throw ApiError.conflict("The declared allergens disagree with the ingredient data. Reconcile them (edit the dish) before marking it verified.", "ALLERGEN_REVIEW_PENDING");
    }
  }
  const from = v.status;
  v.status = next;
  if (notes !== undefined) v.notes = notes;
  if (next === "verified" || (status && status !== from)) Object.assign(v, { reviewedBy: actor._id, reviewedAt: now });
  doc.markModified("verification");
  await doc.save({ timestamps: false });
  await auditContent("verification_changed", def, doc, actor, meta, ctx, { from, to: next, resolved: resolveFlags.length, added: addFlags.length });
  return getRecord(name, id);
}

/** Permanent deletion. Records still referenced elsewhere must be archived instead. */
export async function deleteRecord(name, id, actor, meta, ctx) {
  const def = entity(name);
  const doc = await findOrThrow(def, id);
  for (const [what, model, filter] of def.blockers?.(doc) ?? []) {
    const count = await model.countDocuments(filter);
    if (count) throw ApiError.conflict(`This ${def.label.toLowerCase()} is still used by ${count} ${what}. Remove those references or archive it instead.`, "IN_USE");
  }
  await def.model.deleteOne({ _id: id });
  await def.afterDelete?.(doc, ctx);
  await auditContent("deleted", def, doc, actor, meta, ctx);
}
