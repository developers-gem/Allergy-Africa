import { randomBytes } from "node:crypto";
import { requireOpen } from "../platform/settings.service.js";
import bcrypt from "bcrypt";
import { ApiError } from "../../lib/ApiError.js";
import { audit } from "../audit/audit.model.js";
import { sendInBackground } from "../../services/email/mailer.js";
import { deleteAccountMessage, passwordChangedMessage, resetPasswordMessage, verifyEmailMessage } from "../../services/email/templates.js";
import { eraseUserAccount } from "../users/eraseUser.js";
import { User } from "../users/user.model.js";
import { RefreshToken } from "./refreshToken.model.js";
import { Session } from "./session.model.js";
import { generateOpaqueToken, hashToken, signAccessToken } from "./tokens.js";
import { TOKEN_PURPOSES, UserToken } from "./userToken.model.js";

export const BCRYPT_COST = 12;
export const MAX_FAILED_LOGINS = 5;
export const LOCK_MINUTES = 15;
export const MAX_SESSIONS_PER_USER = 10;
export const VERIFY_EMAIL_HOURS = 24;
export const RESET_PASSWORD_MINUTES = 60;
export const DELETE_ACCOUNT_MINUTES = 60;

// Compared against when the email is unknown, so response timing does not reveal account existence.
let dummyHash;
const getDummyHash = async () => (dummyHash ??= await bcrypt.hash("timing-equaliser-not-a-password", BCRYPT_COST));

export const hashPassword = (password) => bcrypt.hash(password, BCRYPT_COST);
export const verifyPassword = (password, hash) => bcrypt.compare(password, hash);

// ─── Sessions & refresh tokens ────────────────────────────────────────────────────────────────

const refreshExpiry = (config) => new Date(Date.now() + config.REFRESH_TOKEN_TTL_DAYS * 86_400_000);

async function issueRefreshToken(userId, sessionId, expiresAt) {
  const token = generateOpaqueToken();
  await RefreshToken.create({ user: userId, session: sessionId, tokenHash: hashToken(token), expiresAt });
  return token;
}

export async function revokeSessions(filter, reason) {
  const sessions = await Session.find({ ...filter, revokedAt: null }).select("_id").lean();
  if (!sessions.length) return 0;
  const ids = sessions.map((s) => s._id);
  const now = new Date();
  await Promise.all([
    Session.updateMany({ _id: { $in: ids } }, { revokedAt: now, revokedReason: reason }),
    RefreshToken.updateMany({ session: { $in: ids }, revokedAt: null }, { revokedAt: now }),
  ]);
  return ids.length;
}

export const revokeAllSessions = (userId, reason) => revokeSessions({ user: userId }, reason);
export const revokeOtherSessions = (userId, keepSessionId, reason) => revokeSessions({ user: userId, _id: { $ne: keepSessionId } }, reason);

/** Creates a session, enforcing a cap by revoking the least recently used ones. */
export async function startSession(user, meta, config) {
  const expiresAt = refreshExpiry(config);
  const session = await Session.create({ user: user._id, ip: meta.ip, userAgent: meta.userAgent?.slice(0, 300), expiresAt });
  const active = await Session.find({ user: user._id, revokedAt: null }).sort({ lastUsedAt: -1 }).select("_id").lean();
  if (active.length > MAX_SESSIONS_PER_USER) {
    await revokeSessions({ _id: { $in: active.slice(MAX_SESSIONS_PER_USER).map((s) => s._id) } }, "session_limit");
  }
  const refreshToken = await issueRefreshToken(user._id, session._id, expiresAt);
  return { user, sessionId: session._id, accessToken: signAccessToken(user, session._id, config), refreshToken };
}

// ─── Single-use email tokens ──────────────────────────────────────────────────────────────────

export async function createUserToken(userId, purpose, ttlMs, extra = {}) {
  // A new link invalidates earlier unused links for the same purpose.
  await UserToken.updateMany({ user: userId, purpose, usedAt: null }, { usedAt: new Date() });
  const token = generateOpaqueToken();
  await UserToken.create({ user: userId, purpose, tokenHash: hashToken(token), expiresAt: new Date(Date.now() + ttlMs), ...extra });
  return token;
}

/** Atomically marks a valid token as used and returns it; rejects unknown, used or expired tokens. */
export async function consumeUserToken(token, purpose) {
  const record = await UserToken.findOneAndUpdate(
    { tokenHash: hashToken(token), purpose, usedAt: null, expiresAt: { $gt: new Date() } },
    { usedAt: new Date() },
    { new: true },
  ).lean();
  if (!record) throw new ApiError(400, "INVALID_OR_EXPIRED_TOKEN", "This link is invalid or has expired. Request a new one.");
  return record;
}

const link = (config, path, token) => `${config.appUrl}${path}?token=${encodeURIComponent(token)}`;

export async function sendVerificationEmail(user, { config, mailer, logger }) {
  const token = await createUserToken(user._id, TOKEN_PURPOSES.VERIFY_EMAIL, VERIFY_EMAIL_HOURS * 3_600_000);
  sendInBackground(
    mailer,
    verifyEmailMessage({ to: user.email, name: user.displayName, url: link(config, "/verify-email", token), hours: VERIFY_EMAIL_HOURS }),
    logger,
  );
}

// ─── Flows ────────────────────────────────────────────────────────────────────────────────────

export async function register({ email, password, displayName }, meta, ctx) {
  await requireOpen("registrationOpen");
  const exists = await User.exists({ email });
  if (exists) throw ApiError.conflict("An account with this email already exists", "EMAIL_TAKEN");
  const user = (await User.create({ email, displayName, passwordHash: await hashPassword(password), lastLoginAt: new Date() })).toObject();
  await sendVerificationEmail(user, ctx);
  await audit("auth.register", { actor: user._id, target: user._id, ip: meta.ip }, ctx.logger);
  return startSession(user, meta, ctx.config);
}

export async function login({ email, password }, meta, ctx) {
  const user = await User.findOne({ email }).select("+passwordHash +failedLogins +lockUntil").lean();

  if (user?.lockUntil && user.lockUntil > new Date()) {
    const retryAfter = Math.ceil((user.lockUntil - Date.now()) / 1000);
    throw Object.assign(new ApiError(423, "ACCOUNT_LOCKED", "Too many failed attempts. Try again in a few minutes."), { retryAfter });
  }
  const ok = await verifyPassword(password, user?.passwordHash ?? (await getDummyHash()));
  if (!user || !ok) {
    if (user) {
      const failed = (user.failedLogins ?? 0) + 1;
      const locked = failed >= MAX_FAILED_LOGINS;
      await User.updateOne({ _id: user._id }, locked ? { failedLogins: 0, lockUntil: new Date(Date.now() + LOCK_MINUTES * 60_000) } : { failedLogins: failed });
      if (locked) await audit("auth.locked", { target: user._id, ip: meta.ip }, ctx.logger);
    }
    throw new ApiError(401, "INVALID_CREDENTIALS", "Email or password is incorrect");
  }
  // Status is revealed only after the correct password, so it cannot be used to probe accounts.
  if (user.status === "suspended") throw new ApiError(403, "ACCOUNT_SUSPENDED", "This account has been suspended. Contact support if you think this is a mistake.");
  if (user.status === "deactivated") throw new ApiError(403, "ACCOUNT_DEACTIVATED", "This account has been deactivated. Contact support to reactivate it.");
  if (user.status !== "active") throw new ApiError(401, "INVALID_CREDENTIALS", "Email or password is incorrect");

  const { passwordHash: _p, failedLogins: _f, lockUntil: _l, ...safeUser } = user;
  safeUser.lastLoginAt = new Date();
  await User.updateOne({ _id: user._id }, { failedLogins: 0, lockUntil: null, lastLoginAt: safeUser.lastLoginAt });
  await audit("auth.login", { actor: user._id, target: user._id, ip: meta.ip }, ctx.logger);
  return startSession(safeUser, meta, ctx.config);
}

const reused = () => new ApiError(401, "REFRESH_TOKEN_REUSED", "Session ended for security reasons. Please sign in again.");

/**
 * A rotated token presented again within this window continues from its (unused) successor instead
 * of being treated as theft. This covers requests the browser aborted after the server rotated
 * (fast reloads, closed tabs) and two tabs refreshing at once. There is still only one live chain.
 */
export const REFRESH_REUSE_GRACE_MS = 30_000;

/**
 * Rotates a refresh token. Presenting an already-rotated token outside the grace window (or after
 * its successor was used) is treated as theft: the whole session is revoked.
 */
export async function refresh(presentedToken, meta, ctx, attempt = 0) {
  if (!presentedToken) throw new ApiError(401, "NO_SESSION", "No active session");
  let record = await RefreshToken.findOne({ tokenHash: hashToken(presentedToken) }).lean();
  if (!record || record.expiresAt <= new Date()) throw new ApiError(401, "NO_SESSION", "Session expired");

  if (record.revokedAt) {
    const inGrace = record.replacedBy && Date.now() - record.revokedAt.getTime() < REFRESH_REUSE_GRACE_MS;
    const successor = inGrace ? await RefreshToken.findOne({ tokenHash: record.replacedBy, revokedAt: null }).lean() : null;
    if (!successor) {
      const session = await Session.findById(record.session).select("revokedAt").lean();
      // A rotated token replayed while the session is live: likely stolen. Kill the session.
      if (session && !session.revokedAt) {
        await revokeSessions({ _id: record.session }, "refresh_token_reuse");
        await audit("auth.refresh_reuse", { target: record.user, ip: meta.ip }, ctx.logger);
      }
      throw reused();
    }
    record = successor;
  }

  const [user, session] = await Promise.all([User.findById(record.user).lean(), Session.findOne({ _id: record.session, revokedAt: null }).lean()]);
  if (!session || !user || user.status !== "active") {
    await revokeSessions({ _id: record.session }, "invalid");
    throw new ApiError(401, "NO_SESSION", "Session expired");
  }

  const nextToken = await issueRefreshToken(user._id, session._id, session.expiresAt);
  // Conditional update: if two requests race on the same token, only one rotates it.
  const rotated = await RefreshToken.updateOne({ _id: record._id, revokedAt: null }, { revokedAt: new Date(), replacedBy: hashToken(nextToken) });
  if (rotated.modifiedCount !== 1) {
    await RefreshToken.deleteOne({ tokenHash: hashToken(nextToken) }); // never handed out
    // The other request just rotated it, so this is within the grace window: follow the new chain once.
    if (attempt === 0) return refresh(presentedToken, meta, ctx, 1);
    await revokeSessions({ _id: session._id }, "refresh_token_reuse");
    throw reused();
  }
  await Session.updateOne({ _id: session._id }, { lastUsedAt: new Date(), ip: meta.ip, userAgent: meta.userAgent?.slice(0, 300) });
  return { user, sessionId: session._id, accessToken: signAccessToken(user, session._id, ctx.config), refreshToken: nextToken };
}

export async function logout(presentedToken) {
  if (!presentedToken) return;
  const record = await RefreshToken.findOne({ tokenHash: hashToken(presentedToken) }).select("session").lean();
  if (record) await revokeSessions({ _id: record.session }, "logout");
}

export async function logoutEverywhere(userId, meta, ctx) {
  await User.updateOne({ _id: userId }, { $inc: { tokenVersion: 1 } });
  await revokeAllSessions(userId, "logout_all");
  await audit("auth.logout_all", { actor: userId, target: userId, ip: meta.ip }, ctx.logger);
}

export async function verifyEmail(token, meta, ctx) {
  const record = await consumeUserToken(token, TOKEN_PURPOSES.VERIFY_EMAIL);
  const user = await User.findOneAndUpdate({ _id: record.user }, [{ $set: { emailVerifiedAt: { $ifNull: ["$emailVerifiedAt", "$$NOW"] } } }], { new: true }).lean();
  if (!user) throw new ApiError(400, "INVALID_OR_EXPIRED_TOKEN", "This link is invalid or has expired. Request a new one.");
  await audit("auth.email_verified", { actor: user._id, target: user._id, ip: meta.ip }, ctx.logger);
  return user;
}

export async function resendVerification(user, ctx) {
  if (user.emailVerifiedAt) throw ApiError.conflict("Your email address is already confirmed", "ALREADY_VERIFIED");
  await sendVerificationEmail(user, ctx);
}

/** Always succeeds from the caller's point of view, so it cannot be used to discover accounts. */
export async function forgotPassword(email, meta, ctx) {
  const user = await User.findOne({ email, status: "active" }).lean();
  if (!user) return;
  const token = await createUserToken(user._id, TOKEN_PURPOSES.RESET_PASSWORD, RESET_PASSWORD_MINUTES * 60_000);
  sendInBackground(
    ctx.mailer,
    resetPasswordMessage({ to: user.email, name: user.displayName, url: link(ctx.config, "/reset-password", token), minutes: RESET_PASSWORD_MINUTES }),
    ctx.logger,
  );
  await audit("auth.password_reset_requested", { target: user._id, ip: meta.ip }, ctx.logger);
}

export async function resetPassword({ token, password }, meta, ctx) {
  const record = await consumeUserToken(token, TOKEN_PURPOSES.RESET_PASSWORD);
  const user = await User.findOneAndUpdate(
    { _id: record.user, status: "active" },
    [
      {
        $set: {
          // $literal: bcrypt hashes start with "$", which a pipeline would read as a field path.
          passwordHash: { $literal: await hashPassword(password) },
          passwordChangedAt: "$$NOW",
          tokenVersion: { $add: ["$tokenVersion", 1] },
          failedLogins: 0,
          lockUntil: null,
          // Receiving the reset email proves control of the address.
          emailVerifiedAt: { $ifNull: ["$emailVerifiedAt", "$$NOW"] },
        },
      },
    ],
    { new: true },
  ).lean();
  if (!user) throw new ApiError(400, "INVALID_OR_EXPIRED_TOKEN", "This link is invalid or has expired. Request a new one.");
  await UserToken.updateMany({ user: user._id, purpose: TOKEN_PURPOSES.RESET_PASSWORD, usedAt: null }, { usedAt: new Date() });
  await revokeAllSessions(user._id, "password_reset");
  sendInBackground(ctx.mailer, passwordChangedMessage({ to: user.email, name: user.displayName }), ctx.logger);
  await audit("auth.password_reset", { actor: user._id, target: user._id, ip: meta.ip }, ctx.logger);
}

const ownVendorConflict = (n) =>
  `You own ${n} business listing${n === 1 ? "" : "s"}. Remove or reassign ${n === 1 ? "it" : "them"} in your vendor dashboard first.`;

/**
 * Self-service account deletion:
 * - Signed-in owner entering their own email deletes immediately.
 * - Unauthenticated callers receive a single-use email confirmation link (never revealing account existence).
 */
export async function deleteUserAccount({ email, actor }, meta, ctx) {
  if (actor) {
    if (email !== actor.email) {
      throw ApiError.validation([{ location: "body", path: "email", message: "Enter the email address of your signed-in account" }]);
    }
    const { analyses } = await eraseUserAccount(actor, {
      reason: "Deleted by the account owner",
      sessionReason: "deleted_by_user",
      passwordHash: await hashPassword(randomBytes(32).toString("base64url")),
      revokeAllSessions,
      vendorConflictMessage: ownVendorConflict,
      ctx,
    });
    await audit("user.deleted_self", { actor: actor._id, target: actor._id, ip: meta.ip, details: { aiChecksDeleted: analyses } }, ctx.logger);
    return { deleted: true, message: "Your account and personal data have been permanently deleted." };
  }

  const user = await User.findOne({ email, status: { $in: ["active", "deactivated"] } }).lean();
  if (user) {
    const token = await createUserToken(user._id, TOKEN_PURPOSES.DELETE_ACCOUNT, DELETE_ACCOUNT_MINUTES * 60_000);
    sendInBackground(
      ctx.mailer,
      deleteAccountMessage({ to: user.email, name: user.displayName, url: link(ctx.config, "/delete-user", token), minutes: DELETE_ACCOUNT_MINUTES }),
      ctx.logger,
    );
    await audit("auth.delete_requested", { target: user._id, ip: meta.ip }, ctx.logger);
  }
  return { deleted: false, message: "If an account exists for that email, a confirmation link to permanently delete it has been sent." };
}

export async function confirmDeleteUser(token, meta, ctx) {
  const record = await consumeUserToken(token, TOKEN_PURPOSES.DELETE_ACCOUNT);
  const user = await User.findById(record.user).lean();
  if (!user || user.status === "deleted") {
    throw new ApiError(400, "INVALID_OR_EXPIRED_TOKEN", "This link is invalid or has expired. Request a new one.");
  }
  const { analyses } = await eraseUserAccount(user, {
    reason: "Deleted by the account owner via email confirmation",
    sessionReason: "deleted_by_user",
    passwordHash: await hashPassword(randomBytes(32).toString("base64url")),
    revokeAllSessions,
    vendorConflictMessage: ownVendorConflict,
    ctx,
  });
  await audit("user.deleted_self", { actor: user._id, target: user._id, ip: meta.ip, details: { aiChecksDeleted: analyses, via: "email_token" } }, ctx.logger);
  return { deleted: true, message: "Your account and personal data have been permanently deleted." };
}
