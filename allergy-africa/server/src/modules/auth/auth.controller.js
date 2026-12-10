import { toPublicUser } from "../users/user.model.js";
import * as auth from "./auth.service.js";
import { REFRESH_COOKIE, REFRESH_COOKIE_PATH } from "./tokens.js";

export function cookieOptions(config) {
  return {
    httpOnly: true,
    secure: config.cookieSecure,
    sameSite: "strict",
    path: REFRESH_COOKIE_PATH,
    maxAge: config.REFRESH_TOKEN_TTL_DAYS * 86_400_000,
  };
}

export const requestMeta = (req) => ({ ip: req.ip, userAgent: req.get("user-agent") });
export const context = (req) => ({ config: req.app.locals.config, mailer: req.app.locals.mailer, storage: req.app.locals.storage, logger: req.log });

function sendSession(res, status, session, config) {
  res.cookie(REFRESH_COOKIE, session.refreshToken, cookieOptions(config));
  res.set("Cache-Control", "no-store");
  res.status(status).json({ data: { user: toPublicUser(session.user), accessToken: session.accessToken } });
}

/**
 * Native apps can't keep an httpOnly cookie safely across launches, so the /auth/mobile/* endpoints
 * return the refresh token in the body instead (the app stores it in the platform keychain/keystore).
 * Same sessions, rotation, reuse detection and revocation as the web: one backend, two transports.
 * No cookie is set, so these endpoints carry no ambient credential and need no CSRF guard.
 */
function sendMobileSession(res, status, session) {
  res.set("Cache-Control", "no-store");
  res.status(status).json({ data: { user: toPublicUser(session.user), accessToken: session.accessToken, refreshToken: session.refreshToken } });
}

export async function mobileRegister(req, res) {
  sendMobileSession(res, 201, await auth.register(req.valid.body, requestMeta(req), context(req)));
}

export async function mobileLogin(req, res) {
  sendMobileSession(res, 200, await auth.login(req.valid.body, requestMeta(req), context(req)));
}

export async function mobileRefresh(req, res) {
  sendMobileSession(res, 200, await auth.refresh(req.valid.body.refreshToken, requestMeta(req), context(req)));
}

export async function mobileLogout(req, res) {
  await auth.logout(req.valid.body.refreshToken);
  res.status(204).end();
}

export function clearRefreshCookie(res, config) {
  const { maxAge: _maxAge, ...opts } = cookieOptions(config);
  res.clearCookie(REFRESH_COOKIE, opts);
}

export async function register(req, res) {
  sendSession(res, 201, await auth.register(req.valid.body, requestMeta(req), context(req)), req.app.locals.config);
}

export async function login(req, res) {
  sendSession(res, 200, await auth.login(req.valid.body, requestMeta(req), context(req)), req.app.locals.config);
}

export async function refresh(req, res) {
  const config = req.app.locals.config;
  try {
    sendSession(res, 200, await auth.refresh(req.cookies?.[REFRESH_COOKIE], requestMeta(req), context(req)), config);
  } catch (err) {
    clearRefreshCookie(res, config);
    throw err;
  }
}

export async function logout(req, res) {
  await auth.logout(req.cookies?.[REFRESH_COOKIE]);
  clearRefreshCookie(res, req.app.locals.config);
  res.status(204).end();
}

export async function logoutAll(req, res) {
  await auth.logoutEverywhere(req.user._id, requestMeta(req), context(req));
  clearRefreshCookie(res, req.app.locals.config);
  res.status(204).end();
}

export async function me(req, res) {
  res.set("Cache-Control", "no-store");
  res.json({ data: { user: toPublicUser(req.user) } });
}

export async function verifyEmail(req, res) {
  const user = await auth.verifyEmail(req.valid.body.token, requestMeta(req), context(req));
  res.json({ data: { user: toPublicUser(user) } });
}

export async function resendVerification(req, res) {
  await auth.resendVerification(req.user, context(req));
  res.status(202).json({ data: { message: "If your address is valid, a new confirmation link is on its way." } });
}

export async function forgotPassword(req, res) {
  await auth.forgotPassword(req.valid.body.email, requestMeta(req), context(req));
  res.status(202).json({ data: { message: "If an account exists for that email, a reset link is on its way." } });
}

export async function resetPassword(req, res) {
  await auth.resetPassword(req.valid.body, requestMeta(req), context(req));
  clearRefreshCookie(res, req.app.locals.config);
  res.json({ data: { message: "Password updated. Please sign in with your new password." } });
}


export async function deleteUser(req, res) {
  const result = await auth.deleteUserAccount({ email: req.valid.body.email, actor: req.user }, requestMeta(req), context(req));
  if (result.deleted) {
    clearRefreshCookie(res, req.app.locals.config);
    return res.json({ data: result });
  }
  return res.status(202).json({ data: result });
}

export async function confirmDeleteUser(req, res) {
  const result = await auth.confirmDeleteUser(req.valid.body.token, requestMeta(req), context(req));
  clearRefreshCookie(res, req.app.locals.config);
  return res.json({ data: result });
}