import { ApiError } from "../../lib/ApiError.js";
import { audit } from "../audit/audit.model.js";
import { toAuthor } from "../users/user.model.js";
import { PlatformSettings } from "./settings.model.js";

const DEFAULTS = Object.freeze({
  registrationOpen: true,
  vendorRegistrationOpen: true,
  communityPostingOpen: true,
  aiChecksEnabled: true,
  aiDailyCostLimit: null,
  announcement: { active: false, message: "", tone: "info", link: "" },
});
export const SETTING_KEYS = Object.freeze(Object.keys(DEFAULTS));

// Short cache: settings are read on hot paths (registration, posting, every AI call). Updates clear it
// in this process; other processes pick changes up within CACHE_MS.
const CACHE_MS = 5_000;
let cache = null;

function shape(doc) {
  const s = { ...DEFAULTS, ...(doc ?? {}) };
  return {
    registrationOpen: s.registrationOpen,
    vendorRegistrationOpen: s.vendorRegistrationOpen,
    communityPostingOpen: s.communityPostingOpen,
    aiChecksEnabled: s.aiChecksEnabled,
    aiDailyCostLimit: s.aiDailyCostLimit ?? null,
    announcement: { ...DEFAULTS.announcement, ...(s.announcement ?? {}) },
  };
}

export async function getSettings() {
  if (cache && Date.now() - cache.at < CACHE_MS) return cache.value;
  const doc = await PlatformSettings.findById("platform").lean();
  const value = shape(doc);
  cache = { at: Date.now(), value };
  return value;
}

export function clearSettingsCache() {
  cache = null;
}

/** What every visitor may know: the banner and which features are open. */
export async function publicSettings() {
  const s = await getSettings();
  return {
    announcement: s.announcement.active && s.announcement.message ? { message: s.announcement.message, tone: s.announcement.tone, link: s.announcement.link || null } : null,
    registrationOpen: s.registrationOpen,
    vendorRegistrationOpen: s.vendorRegistrationOpen,
    communityPostingOpen: s.communityPostingOpen,
    aiChecksEnabled: s.aiChecksEnabled,
  };
}

/** Full settings for staff, with who changed them last and the server's own AI limit for context. */
export async function adminSettings(config) {
  const doc = await PlatformSettings.findById("platform").populate({ path: "updatedBy", select: "displayName avatar" }).lean();
  return {
    ...shape(doc),
    version: doc?.version ?? 0,
    updatedAt: doc?.updatedAt ?? null,
    updatedBy: doc?.updatedBy ? toAuthor(doc.updatedBy) : null,
    serverDefaults: { aiDailyCostLimit: config.ai.dailyCostLimit || 0, aiCostCurrency: config.ai.pricing?.currency ?? null },
  };
}

/** Partial update with optimistic concurrency; audited with a field-by-field diff. */
export async function updateSettings(actor, { version, ...patch }, meta, ctx) {
  const before = shape(await PlatformSettings.findById("platform").lean());
  const set = {};
  for (const [key, value] of Object.entries(patch)) {
    if (key === "announcement") for (const [k, v] of Object.entries(value)) set[`announcement.${k}`] = v;
    else set[key] = value;
  }
  // With a version, a stale copy matches nothing; the upsert then collides with the existing document.
  const filter = version !== undefined ? { _id: "platform", version } : { _id: "platform" };
  try {
    const res = await PlatformSettings.updateOne(filter, { $set: { ...set, updatedBy: actor._id }, $inc: { version: 1 } }, { upsert: true, runValidators: true });
    if (!res.matchedCount && !res.upsertedCount) throw ApiError.conflict("Someone else changed the settings since you opened them. Reload and try again.", "VERSION_CONFLICT");
  } catch (err) {
    if (err?.code === 11000) throw ApiError.conflict("Someone else changed the settings since you opened them. Reload and try again.", "VERSION_CONFLICT");
    throw err;
  }
  clearSettingsCache();
  const after = shape(await PlatformSettings.findById("platform").lean());
  const changes = {};
  for (const key of SETTING_KEYS) {
    if (JSON.stringify(before[key]) !== JSON.stringify(after[key])) changes[key] = { from: before[key], to: after[key] };
  }
  if (Object.keys(changes).length) await audit("platform.settings_updated", { actor: actor._id, ip: meta.ip, details: { changes } }, ctx.logger);
  return adminSettings(ctx.config);
}

/** Throws when a switched-off feature is used. Staff (who keep working during a pause) pass `bypass`. */
export async function requireOpen(key, { bypass = false } = {}) {
  if (bypass) return;
  const s = await getSettings();
  if (s[key]) return;
  const errors = {
    registrationOpen: [403, "REGISTRATION_CLOSED", "New sign-ups are paused at the moment. Please try again later."],
    vendorRegistrationOpen: [403, "VENDOR_REGISTRATION_CLOSED", "New vendor registrations are paused at the moment. Please try again later."],
    communityPostingOpen: [403, "COMMUNITY_POSTING_PAUSED", "Posting in the community is paused at the moment. You can still read and save discussions."],
  };
  const [status, code, message] = errors[key];
  throw new ApiError(status, code, message);
}
