import { ApiError } from "../lib/ApiError.js";
import { hasPermission, ROLES } from "../config/permissions.js";
import { Session } from "../modules/auth/session.model.js";
import { verifyAccessToken } from "../modules/auth/tokens.js";
import { User } from "../modules/users/user.model.js";

/**
 * Resolves the bearer token to a user. A token is only accepted when its signature, issuer,
 * audience and expiry are valid, the user is still active, the user's tokenVersion matches
 * (bumped on password change / sign-out everywhere / role change) and its session is not revoked.
 */
async function resolveUser(req) {
  const header = req.get("authorization") ?? "";
  if (!header) return null;
  const match = /^Bearer ([A-Za-z0-9._-]+)$/.exec(header);
  if (!match) throw ApiError.unauthorized("Malformed Authorization header");
  let claims;
  try {
    claims = verifyAccessToken(match[1], req.app.locals.config);
  } catch (err) {
    if (err.name === "TokenExpiredError") throw new ApiError(401, "TOKEN_EXPIRED", "Your session has expired. Please sign in again.");
    throw new ApiError(401, "TOKEN_INVALID", "Invalid access token. Please sign in again.");
  }
  const [user, session] = await Promise.all([
    User.findById(claims.sub).lean(),
    claims.sid ? Session.findOne({ _id: claims.sid, user: claims.sub, revokedAt: null }).select("_id expiresAt").lean() : null,
  ]);
  if (!user || user.status !== "active" || user.tokenVersion !== claims.tv || !session || session.expiresAt <= new Date()) {
    throw new ApiError(401, "SESSION_INVALID", "Your session is no longer valid. Please sign in again.");
  }
  req.sessionId = String(session._id);
  return user;
}

/** Requires a valid access token; attaches req.user and req.sessionId. */
export async function authenticateUser(req, _res, next) {
  const user = await resolveUser(req);
  if (!user) throw ApiError.unauthorized();
  req.user = user;
  next();
}

/** Attaches req.user when a valid token is present; guests continue with req.user = null. Invalid tokens still fail. */
export async function optionalAuthentication(req, _res, next) {
  req.user = (await resolveUser(req)) ?? null;
  next();
}

/** Allows only the listed roles. Use after authenticateUser. Prefer authorizePermission for feature checks. */
export function authorizeRole(...roles) {
  const unknown = roles.filter((r) => !ROLES.includes(r));
  if (unknown.length || !roles.length) throw new Error(`authorizeRole: unknown roles ${unknown.join(", ")}`);
  return (req, _res, next) => {
    if (!req.user) return next(ApiError.unauthorized());
    if (!roles.includes(req.user.role)) return next(ApiError.forbidden());
    next();
  };
}

/** Requires the user's role to grant the permission (config/permissions.js). Use after authenticateUser. */
export function authorizePermission(permission) {
  return (req, _res, next) => {
    if (!req.user) return next(ApiError.unauthorized());
    if (!hasPermission(req.user.role, permission)) return next(ApiError.forbidden());
    next();
  };
}

/** Requires at least one of the permissions (e.g. any staff permission for a shared admin page). */
export function authorizeAnyPermission(...permissions) {
  return (req, _res, next) => {
    if (!req.user) return next(ApiError.unauthorized());
    if (!permissions.some((p) => hasPermission(req.user.role, p))) return next(ApiError.forbidden());
    next();
  };
}

/** Blocks content creation until the email address is confirmed (when REQUIRE_EMAIL_VERIFICATION is on). */
export function requireVerifiedEmail(req, _res, next) {
  if (!req.user) return next(ApiError.unauthorized());
  if (req.app.locals.config.REQUIRE_EMAIL_VERIFICATION && !req.user.emailVerifiedAt) {
    return next(new ApiError(403, "EMAIL_NOT_VERIFIED", "Please confirm your email address first. Check your inbox or request a new link from your account page."));
  }
  next();
}

/** Owner of the resource, or a user holding the override permission. */
export function canModify(user, ownerId, overridePermission) {
  if (!user) return false;
  if (ownerId && String(ownerId) === String(user._id)) return true;
  return Boolean(overridePermission && hasPermission(user.role, overridePermission));
}
