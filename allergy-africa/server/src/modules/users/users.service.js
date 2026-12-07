import { randomUUID } from "node:crypto";
import { ApiError } from "../../lib/ApiError.js";
import { audit } from "../audit/audit.model.js";
import { resolveAllergenSlugs } from "../allergens/allergen.service.js";
import { getActiveLanguage } from "../languages/language.service.js";
import {
  consumeUserToken,
  createUserToken,
  hashPassword,
  revokeAllSessions,
  revokeOtherSessions,
  revokeSessions,
  verifyPassword,
} from "../auth/auth.service.js";
import { Session } from "../auth/session.model.js";
import { signAccessToken } from "../auth/tokens.js";
import { TOKEN_PURPOSES } from "../auth/userToken.model.js";
import { sendInBackground } from "../../services/email/mailer.js";
import {
  accountDeactivatedMessage,
  changeEmailMessage,
  emailChangeRequestedNotice,
  passwordChangedMessage,
} from "../../services/email/templates.js";
import { processAvatar } from "../../services/storage/image.js";
import { syncProfileSlugs } from "../personal/personal.service.js";
import { User } from "./user.model.js";

const CHANGE_EMAIL_HOURS = 24;

async function requirePassword(userId, password) {
  const user = await User.findById(userId).select("+passwordHash").lean();
  if (!user || !(await verifyPassword(password, user.passwordHash))) {
    throw new ApiError(400, "INVALID_PASSWORD", "Your current password is incorrect", [{ location: "body", path: "currentPassword", message: "Incorrect password" }]);
  }
  return user;
}

export async function updateProfile(userId, changes) {
  const update = {};
  if (changes.displayName !== undefined) update.displayName = changes.displayName;
  if (changes.bio !== undefined) update.bio = changes.bio;
  if (changes.country !== undefined) update.country = changes.country;
  if (changes.region !== undefined) update.region = changes.region;
  if (changes.preferredLanguage !== undefined) {
    if (!(await getActiveLanguage(changes.preferredLanguage))) {
      throw ApiError.validation([{ location: "body", path: "preferredLanguage", message: "Unknown or inactive language" }]);
    }
    update.preferredLanguage = changes.preferredLanguage;
  }
  if (changes.allergenProfile !== undefined) {
    await resolveAllergenSlugs(changes.allergenProfile); // throws on unknown slugs
    update.allergenProfile = [...new Set(changes.allergenProfile)]; // keep the user's order
    await syncProfileSlugs(userId, update.allergenProfile); // keep severity details for allergens still listed
  }
  return User.findByIdAndUpdate(userId, update, { new: true, runValidators: true }).lean();
}

export async function setAvatar(user, file, { storage, logger }) {
  if (!file) throw ApiError.validation([{ location: "body", path: "avatar", message: "Choose an image to upload" }]);
  const image = await processAvatar(file.buffer);
  // A fresh key per upload avoids stale CDN/browser caches.
  const stored = await storage.put(image, { key: `avatars/${user._id}-${randomUUID().slice(0, 8)}.webp`, contentType: "image/webp" });
  const previous = user.avatar;
  const updated = await User.findByIdAndUpdate(user._id, { avatar: stored }, { new: true }).lean();
  if (previous?.key) await removeStored(storage, previous, logger);
  return updated;
}

export async function removeAvatar(user, { storage, logger }) {
  if (user.avatar?.key) await removeStored(storage, user.avatar, logger);
  return User.findByIdAndUpdate(user._id, { avatar: null }, { new: true }).lean();
}

async function removeStored(storage, avatar, logger) {
  if (avatar.driver !== storage.driver) return; // stored with a driver no longer configured
  try {
    await storage.remove(avatar.key);
  } catch (err) {
    logger?.warn({ err: err.message }, "Could not delete previous avatar");
  }
}

/** Changes the password, signs out every other session and returns a fresh access token for this one. */
export async function changePassword(user, sessionId, { currentPassword, newPassword }, meta, ctx) {
  await requirePassword(user._id, currentPassword);
  if (currentPassword === newPassword) {
    throw ApiError.validation([{ location: "body", path: "newPassword", message: "Choose a password different from your current one" }]);
  }
  const updated = await User.findByIdAndUpdate(
    user._id,
    { passwordHash: await hashPassword(newPassword), passwordChangedAt: new Date(), $inc: { tokenVersion: 1 } },
    { new: true },
  ).lean();
  await revokeOtherSessions(user._id, sessionId, "password_changed");
  sendInBackground(ctx.mailer, passwordChangedMessage({ to: updated.email, name: updated.displayName }), ctx.logger);
  await audit("user.password_changed", { actor: user._id, target: user._id, ip: meta.ip }, ctx.logger);
  return { user: updated, accessToken: signAccessToken(updated, sessionId, ctx.config) };
}

export async function requestEmailChange(user, { newEmail, currentPassword }, meta, ctx) {
  await requirePassword(user._id, currentPassword);
  if (newEmail === user.email) throw ApiError.validation([{ location: "body", path: "newEmail", message: "This is already your email address" }]);
  if (await User.exists({ email: newEmail })) throw ApiError.conflict("An account with this email already exists", "EMAIL_TAKEN");
  const token = await createUserToken(user._id, TOKEN_PURPOSES.CHANGE_EMAIL, CHANGE_EMAIL_HOURS * 3_600_000, { email: newEmail });
  const url = `${ctx.config.appUrl}/confirm-email?token=${encodeURIComponent(token)}`;
  sendInBackground(ctx.mailer, changeEmailMessage({ to: newEmail, name: user.displayName, url, hours: CHANGE_EMAIL_HOURS }), ctx.logger);
  sendInBackground(ctx.mailer, emailChangeRequestedNotice({ to: user.email, name: user.displayName, newEmail }), ctx.logger);
  await audit("user.email_change_requested", { actor: user._id, target: user._id, ip: meta.ip }, ctx.logger);
}

export async function confirmEmailChange(token, meta, ctx) {
  const record = await consumeUserToken(token, TOKEN_PURPOSES.CHANGE_EMAIL);
  if (await User.exists({ email: record.email, _id: { $ne: record.user } })) {
    throw ApiError.conflict("An account with this email already exists", "EMAIL_TAKEN");
  }
  const user = await User.findOneAndUpdate({ _id: record.user, status: "active" }, { email: record.email, emailVerifiedAt: new Date() }, { new: true }).lean();
  if (!user) throw new ApiError(400, "INVALID_OR_EXPIRED_TOKEN", "This link is invalid or has expired.");
  await audit("user.email_changed", { actor: user._id, target: user._id, ip: meta.ip }, ctx.logger);
  return user;
}

export async function deactivate(user, { currentPassword, reason }, meta, ctx) {
  await requirePassword(user._id, currentPassword);
  if (user.role === "super_admin" && (await User.countDocuments({ role: "super_admin", status: "active" })) <= 1) {
    throw ApiError.conflict("You are the only active super administrator. Promote someone else first.", "LAST_SUPER_ADMIN");
  }
  await User.updateOne(
    { _id: user._id },
    { status: "deactivated", statusReason: reason ?? "Deactivated by the account owner", statusChangedAt: new Date(), $inc: { tokenVersion: 1 } },
  );
  await revokeAllSessions(user._id, "deactivated");
  sendInBackground(ctx.mailer, accountDeactivatedMessage({ to: user.email, name: user.displayName }), ctx.logger);
  await audit("user.deactivated", { actor: user._id, target: user._id, ip: meta.ip }, ctx.logger);
}

export async function listSessions(userId, currentSessionId) {
  const sessions = await Session.find({ user: userId, revokedAt: null, expiresAt: { $gt: new Date() } }).sort({ lastUsedAt: -1 }).lean();
  return sessions.map((s) => ({
    id: String(s._id),
    userAgent: s.userAgent ?? null,
    ip: s.ip ?? null,
    createdAt: s.createdAt,
    lastUsedAt: s.lastUsedAt,
    current: String(s._id) === String(currentSessionId),
  }));
}

export async function revokeSession(userId, sessionId, meta, ctx) {
  const count = await revokeSessions({ _id: sessionId, user: userId }, "revoked_by_user");
  if (!count) throw ApiError.notFound("Session");
  await audit("user.session_revoked", { actor: userId, target: userId, ip: meta.ip }, ctx.logger);
}

export async function revokeOthers(userId, currentSessionId, meta, ctx) {
  const count = await revokeOtherSessions(userId, currentSessionId, "revoked_by_user");
  await audit("user.sessions_revoked", { actor: userId, target: userId, ip: meta.ip, details: { count } }, ctx.logger);
  return count;
}
