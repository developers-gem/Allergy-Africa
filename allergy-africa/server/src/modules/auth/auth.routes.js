import { Router } from "express";
import { ApiError } from "../../lib/ApiError.js";
import { authenticateUser, optionalAuthentication } from "../../middleware/auth.js";
import { validate } from "../../middleware/validate.js";
import { confirmEmailChange } from "../users/users.service.js";
import { toPublicUser } from "../users/user.model.js";
import * as controller from "./auth.controller.js";
import { emailBody, loginBody, refreshTokenBody, registerBody, resetPasswordBody, tokenBody } from "./auth.validation.js";

/**
 * Cookie-authenticated endpoints (refresh/logout) are protected against cross-site requests by
 * SameSite=Strict, an Origin allowlist and a custom header that cross-site forms cannot set.
 */
export function cookieRequestGuard(req, _res, next) {
  const { corsOrigins } = req.app.locals.config;
  const origin = req.get("origin");
  if (origin && !corsOrigins.includes(origin)) return next(ApiError.forbidden("Origin not allowed"));
  if (req.get("x-requested-with") !== "XMLHttpRequest") {
    return next(ApiError.badRequest("Missing X-Requested-With header"));
  }
  next();
}

export function authRoutes({ limiters }) {
  const router = Router();
  router.post("/register", limiters.register, validate({ body: registerBody }), controller.register);
  router.post("/login", limiters.auth, limiters.loginPerAccount, validate({ body: loginBody }), controller.login);
  router.post("/refresh", cookieRequestGuard, controller.refresh);
  router.post("/logout", cookieRequestGuard, controller.logout);
  router.post("/logout-all", authenticateUser, controller.logoutAll);
  router.post("/delete-user", limiters.emailIp, limiters.emailPerAddress, optionalAuthentication, validate({ body: emailBody }), controller.deleteUser);
  router.post("/confirm-delete-user", limiters.tokenRedeem, validate({ body: tokenBody }), controller.confirmDeleteUser);

  // Mobile app: the same accounts and sessions, with the refresh token in the body instead of a cookie.
  router.post("/mobile/register", limiters.register, validate({ body: registerBody }), controller.mobileRegister);
  router.post("/mobile/login", limiters.auth, limiters.loginPerAccount, validate({ body: loginBody }), controller.mobileLogin);
  // No sign-in limiter here: every app refreshes about every 15 minutes, and many phones share a carrier IP.
  router.post("/mobile/refresh", validate({ body: refreshTokenBody }), controller.mobileRefresh);
  router.post("/mobile/logout", validate({ body: refreshTokenBody }), controller.mobileLogout);
  router.get("/me", authenticateUser, controller.me);

  router.post("/verify-email", limiters.tokenRedeem, validate({ body: tokenBody }), controller.verifyEmail);
  router.post("/resend-verification", authenticateUser, limiters.resendVerification, controller.resendVerification);
  router.post("/forgot-password", limiters.emailIp, limiters.emailPerAddress, validate({ body: emailBody }), controller.forgotPassword);
  router.post("/reset-password", limiters.tokenRedeem, validate({ body: resetPasswordBody }), controller.resetPassword);
  router.post("/confirm-email-change", limiters.tokenRedeem, validate({ body: tokenBody }), async (req, res) => {
    const user = await confirmEmailChange(req.valid.body.token, controller.requestMeta(req), controller.context(req));
    res.json({ data: { user: toPublicUser(user) } });
  });
  return router;
}
