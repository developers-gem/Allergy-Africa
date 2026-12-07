import { randomBytes } from "node:crypto";
import { hasPermission, PERMISSIONS, PRIVILEGED_ROLES, ROLE_RANK, ROLES } from "../../config/permissions.js";
import { PERMISSION_INFO, ROLE_INFO } from "../../config/permissionInfo.js";
import { EXPORT_MAX_ROWS } from "../../lib/csv.js";
import { rangeCondition, resolveRange } from "../../lib/dateRange.js";
import { sendInBackground } from "../../services/email/mailer.js";
import { accountInviteMessage } from "../../services/email/templates.js";
import { AiAnalysis, AiUsageLog } from "../ai/ai.model.js";
import { createUserToken, hashPassword } from "../auth/auth.service.js";
import { TOKEN_PURPOSES, UserToken } from "../auth/userToken.model.js";
import { SavedQuestion } from "../community/community.model.js";
import { SiteFeedback } from "../feedback/feedback.model.js";
import { Language } from "../languages/language.model.js";
import { Notification } from "../notifications/notification.model.js";
import { AllergyProfile } from "../personal/allergyProfile.model.js";
import { SavedItem } from "../personal/savedItem.model.js";
import { removeAvatar } from "../users/users.service.js";
import { Vendor } from "../vendors/vendor.model.js";
import { ApiError } from "../../lib/ApiError.js";
import { paginate } from "../../lib/pagination.js";
import { escapeRegex } from "../../lib/text.js";
import { audit } from "../audit/audit.model.js";
import { revokeAllSessions } from "../auth/auth.service.js";
import { Session } from "../auth/session.model.js";
import { personalDataForAdmin } from "../personal/personal.service.js";
import { toAdminUser, User } from "../users/user.model.js";

/**
 * Hierarchy rules for every admin action on another user:
 *  - nobody manages their own account here (use /users/me)
 *  - an actor may only manage users ranked strictly below them (super admins may manage anyone else)
 *  - assigning admin or super_admin requires user:assign_privileged_role (super admins only)
 */
async function loadManageableTarget(actor, targetId) {
  if (String(actor._id) === String(targetId)) throw ApiError.forbidden("You can't change your own account from the admin area");
  const target = await User.findById(targetId).lean();
  if (!target) throw ApiError.notFound("User");
  if (target.status === "deleted") throw ApiError.conflict("This account was deleted and can't be changed.", "ACCOUNT_DELETED");
  if (actor.role !== "super_admin" && ROLE_RANK[target.role] >= ROLE_RANK[actor.role]) {
    throw ApiError.forbidden("You can only manage users with a lower role than yours");
  }
  return target;
}

const SORTS = { newest: { createdAt: -1 }, oldest: { createdAt: 1 }, last_login: { lastLoginAt: -1 }, name: { displayName: 1 } };

function userFilter({ q, role, status, verified, from, to }) {
  const filter = {};
  if (role) filter.role = role;
  // Deleted accounts are shown only when asked for: they hold no personal data any more.
  filter.status = status ?? { $ne: "deleted" };
  if (verified === "true") filter.emailVerifiedAt = { $ne: null };
  if (verified === "false") filter.emailVerifiedAt = null;
  const created = rangeCondition(resolveRange({ from, to }));
  if (created) filter.createdAt = created;
  if (q) {
    const rx = new RegExp(escapeRegex(q), "i");
    filter.$or = [{ email: rx }, { displayName: rx }];
  }
  return filter;
}

export async function listUsers({ page, limit, sort = "newest", ...query }) {
  const result = await paginate(User, userFilter(query), { page, limit, sort: { ...SORTS[sort], _id: -1 } });
  return { ...result, items: result.items.map(toAdminUser) };
}

export async function usersForExport({ sort = "newest", ...query }) {
  const rows = await User.find(userFilter(query)).sort({ ...SORTS[sort], _id: -1 }).limit(EXPORT_MAX_ROWS + 1).lean();
  return rows.map(toAdminUser);
}

export const USER_SORTS = Object.keys(SORTS);

export async function getUser(id) {
  const user = await User.findById(id).lean();
  if (!user) throw ApiError.notFound("User");
  const activeSessions = await Session.countDocuments({ user: id, revokedAt: null, expiresAt: { $gt: new Date() } });
  return { ...toAdminUser(user), activeSessions };
}

export async function changeRole(actor, targetId, role, meta, ctx) {
  const target = await loadManageableTarget(actor, targetId);
  if (PRIVILEGED_ROLES.includes(role) && !hasPermission(actor.role, "user:assign_privileged_role")) {
    throw ApiError.forbidden("Only a super administrator can grant administrator roles");
  }
  if (target.role === role) return toAdminUser(target);
  // tokenVersion bump: existing access tokens carry the old role and must not outlive the change.
  const updated = await User.findByIdAndUpdate(targetId, { role, $inc: { tokenVersion: 1 } }, { new: true }).lean();
  await audit("admin.role_changed", { actor: actor._id, target: target._id, ip: meta.ip, details: { from: target.role, to: role } }, ctx.logger);
  return toAdminUser(updated);
}

export async function changeStatus(actor, targetId, { status, reason }, meta, ctx) {
  const target = await loadManageableTarget(actor, targetId);
  if (target.status === status) return toAdminUser(target);
  const update = { status, statusReason: status === "active" ? null : (reason ?? null), statusChangedAt: new Date() };
  if (status !== "active") update.$inc = { tokenVersion: 1 };
  const updated = await User.findByIdAndUpdate(targetId, update, { new: true }).lean();
  if (status !== "active") await revokeAllSessions(target._id, `status_${status}`);
  await audit("admin.status_changed", { actor: actor._id, target: target._id, ip: meta.ip, details: { from: target.status, to: status, reason } }, ctx.logger);
  return toAdminUser(updated);
}

export async function revokeUserSessions(actor, targetId, meta, ctx) {
  const target = await loadManageableTarget(actor, targetId);
  await User.updateOne({ _id: target._id }, { $inc: { tokenVersion: 1 } });
  const count = await revokeAllSessions(target._id, "revoked_by_admin");
  await audit("admin.sessions_revoked", { actor: actor._id, target: target._id, ip: meta.ip, details: { count } }, ctx.logger);
  return count;
}

/**
 * A member's private personal data (allergy profile with any health details, location, saved
 * counts) for support. Same hierarchy as other admin actions; every view is audited with its reason.
 */
export async function viewPersonalData(actor, targetId, body, meta, ctx) {
  const target = await loadManageableTarget(actor, targetId);
  return personalDataForAdmin(target, actor, body, { ip: meta?.ip, logger: ctx?.logger });
}

// ─── account creation, bulk actions, deletion ───────────────────────────────

const INVITE_HOURS = 72;

/** Can `actor` give `role` to someone? Same rules as changing a role. */
function assertCanGrant(actor, role) {
  if (role !== "user" && !hasPermission(actor.role, "user:assign_role")) throw ApiError.forbidden("You can't assign roles");
  if (PRIVILEGED_ROLES.includes(role) && !hasPermission(actor.role, "user:assign_privileged_role")) {
    throw ApiError.forbidden("Only a super administrator can create administrator accounts");
  }
  if (actor.role !== "super_admin" && ROLE_RANK[role] >= ROLE_RANK[actor.role]) throw ApiError.forbidden("You can only create accounts with a lower role than yours");
}

/**
 * Creates an account for someone (e.g. a new moderator). No password is set: the person gets an
 * email with a single-use link (72 hours) to choose one, which also confirms their address.
 */
export async function createUser(actor, { email, displayName, role, preferredLanguage }, meta, ctx) {
  assertCanGrant(actor, role);
  if (await User.exists({ email })) throw ApiError.conflict("An account with this email already exists", "EMAIL_TAKEN");
  // An unusable random password: the account can only be entered through the invitation link.
  const user = (
    await User.create({ email, displayName, role, preferredLanguage, createdBy: actor._id, passwordHash: await hashPassword(randomBytes(32).toString("base64url")) })
  ).toObject();
  const token = await createUserToken(user._id, TOKEN_PURPOSES.RESET_PASSWORD, INVITE_HOURS * 3_600_000);
  sendInBackground(
    ctx.mailer,
    accountInviteMessage({ to: email, name: displayName, url: `${ctx.config.appUrl}/reset-password?token=${encodeURIComponent(token)}`, hours: INVITE_HOURS, invitedBy: actor.displayName, roleLabel: role === "user" ? null : ROLE_INFO[role]?.label }),
    ctx.logger,
  );
  await audit("admin.user_created", { actor: actor._id, target: user._id, ip: meta.ip, details: { role } }, ctx.logger);
  return toAdminUser(user);
}

/** Sends a new invitation link to an account staff created that has never signed in. */
export async function resendInvite(actor, targetId, meta, ctx) {
  const target = await loadManageableTarget(actor, targetId);
  if (!target.createdBy || target.lastLoginAt) throw ApiError.conflict("Only accounts created by staff that have never signed in can be re-invited. Ask the person to use \u201cForgot password\u201d.", "NOT_INVITED");
  const token = await createUserToken(target._id, TOKEN_PURPOSES.RESET_PASSWORD, INVITE_HOURS * 3_600_000);
  sendInBackground(
    ctx.mailer,
    accountInviteMessage({ to: target.email, name: target.displayName, url: `${ctx.config.appUrl}/reset-password?token=${encodeURIComponent(token)}`, hours: INVITE_HOURS, invitedBy: actor.displayName, roleLabel: target.role === "user" ? null : ROLE_INFO[target.role]?.label }),
    ctx.logger,
  );
  await audit("admin.invite_resent", { actor: actor._id, target: target._id, ip: meta.ip }, ctx.logger);
}

const BULK_ACTIONS = {
  suspend: (actor, id, { reason }, meta, ctx) => changeStatus(actor, id, { status: "suspended", reason }, meta, ctx),
  restore: (actor, id, _body, meta, ctx) => changeStatus(actor, id, { status: "active" }, meta, ctx),
  revoke_sessions: (actor, id, _body, meta, ctx) => revokeUserSessions(actor, id, meta, ctx),
};
export const USER_BULK_ACTIONS = Object.keys(BULK_ACTIONS);

/**
 * Applies one action to many accounts. Each account goes through exactly the same checks as a single
 * action (rank, self, deleted), so a bulk request can never do more than the individual ones.
 */
export async function bulkUsers(actor, { ids, action, reason }, meta, ctx) {
  const results = [];
  for (const id of [...new Set(ids)]) {
    try {
      await BULK_ACTIONS[action](actor, id, { reason }, meta, ctx);
      results.push({ id, ok: true });
    } catch (err) {
      results.push({ id, ok: false, code: err.code ?? "ERROR", message: err.status ? err.message : "Couldn't apply the action" });
    }
  }
  await audit("admin.users_bulk_action", { actor: actor._id, ip: meta.ip, details: { action, reason, requested: ids.length, succeeded: results.filter((r) => r.ok).length } }, ctx.logger);
  return { action, results, succeeded: results.filter((r) => r.ok).length, failed: results.filter((r) => !r.ok).length };
}

/**
 * Permanently deletes an account's personal data (super administrators: user:delete). The person can no
 * longer sign in. Erased: name, email, profile, picture, allergy profile, saved items, AI checks,
 * notifications, sessions and links, language-reviewer assignments. Their community posts stay, shown
 * as "Deleted member"; audit entries keep the account id. Business listings must be handled first.
 */
export async function deleteUser(actor, targetId, { confirmEmail, reason }, meta, ctx) {
  const target = await loadManageableTarget(actor, targetId);
  if (confirmEmail.trim().toLowerCase() !== target.email) throw ApiError.validation([{ location: "body", path: "confirmEmail", message: "Type the account's email address exactly to confirm" }]);
  const listings = await Vendor.countDocuments({ owner: target._id });
  if (listings) throw ApiError.conflict(`This person owns ${listings} business listing${listings === 1 ? "" : "s"}. Remove or reassign ${listings === 1 ? "it" : "them"} in Vendors first.`, "USER_OWNS_VENDORS");

  if (target.avatar?.key) await removeAvatar(target, { storage: ctx.storage, logger: ctx.logger }).catch(() => {});
  const uid = target._id;
  const [analyses] = await Promise.all([
    AiAnalysis.deleteMany({ user: uid }).then((r) => r.deletedCount),
    AiUsageLog.updateMany({ user: uid }, { user: null }),
    AllergyProfile.deleteMany({ user: uid }),
    SavedItem.deleteMany({ user: uid }),
    SavedQuestion.deleteMany({ user: uid }),
    Notification.deleteMany({ user: uid }),
    UserToken.deleteMany({ user: uid }),
    SiteFeedback.updateMany({ user: uid }, { user: null }),
    Language.updateMany({ "reviewers.user": uid }, { $pull: { reviewers: { user: uid } } }),
  ]);
  await User.updateOne(
    { _id: uid },
    {
      $set: {
        email: `deleted-${uid}@deleted.invalid`,
        displayName: "Deleted member",
        passwordHash: await hashPassword(randomBytes(32).toString("base64url")),
        status: "deleted",
        statusReason: reason,
        statusChangedAt: new Date(),
        deletedAt: new Date(),
        role: "user",
        bio: "",
        region: "",
        country: null,
        avatar: null,
        allergenProfile: [],
        mutedNotifications: [],
        emailVerifiedAt: null,
      },
      $inc: { tokenVersion: 1 },
    },
  );
  await revokeAllSessions(uid, "deleted_by_admin");
  await audit("admin.user_deleted", { actor: actor._id, target: uid, ip: meta.ip, details: { reason, role: target.role, aiChecksDeleted: analyses } }, ctx.logger);
  return { id: String(uid), status: "deleted" };
}

// ─── roles ──────────────────────────────────────────────────────────────────

/** Roles, what each may do, how many accounts hold it, and whether the viewer can grant it. */
export async function rolesOverview(actor) {
  const counts = Object.fromEntries((await User.aggregate([{ $match: { status: { $ne: "deleted" } } }, { $group: { _id: "$role", n: { $sum: 1 } } }])).map((r) => [r._id, r.n]));
  const canGrant = (role) => {
    try {
      assertCanGrant(actor, role);
      return true;
    } catch {
      return false;
    }
  };
  return {
    roles: ROLES.map((role) => ({ role, ...ROLE_INFO[role], rank: ROLE_RANK[role], members: counts[role] ?? 0, permissions: PERMISSIONS[role], assignable: canGrant(role) })),
    permissions: Object.entries(PERMISSION_INFO).map(([key, info]) => ({ key, ...info })),
  };
}
