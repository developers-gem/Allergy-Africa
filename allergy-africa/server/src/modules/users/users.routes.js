import { Router } from "express";
import multer from "multer";
import { ApiError } from "../../lib/ApiError.js";
import { authenticateUser, authorizePermission } from "../../middleware/auth.js";
import { validate } from "../../middleware/validate.js";
import { clearRefreshCookie, context, requestMeta } from "../auth/auth.controller.js";
import * as users from "./users.service.js";
import { toPublicUser } from "./user.model.js";
import { changeEmailBody, changePasswordBody, deactivateBody, sessionParams, updateProfileBody } from "./users.validation.js";

export const AVATAR_MAX_BYTES = 2 * 1024 * 1024;

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: AVATAR_MAX_BYTES, files: 1, fields: 0, parts: 2 },
  fileFilter: (_req, file, cb) =>
    /^image\/(jpeg|png|webp)$/.test(file.mimetype) ? cb(null, true) : cb(new ApiError(415, "UNSUPPORTED_IMAGE", "Use a JPEG, PNG or WebP image.")),
});

/** Runs multer and converts its errors into API errors. */
function avatarUpload(req, res, next) {
  upload.single("avatar")(req, res, (err) => {
    if (!err) return next();
    if (err instanceof ApiError) return next(err);
    if (err.code === "LIMIT_FILE_SIZE") return next(new ApiError(413, "FILE_TOO_LARGE", "Images must be 2 MB or smaller."));
    if (err.name === "MulterError") return next(ApiError.badRequest(`Upload rejected: ${err.message}. Send one file in the "avatar" field.`));
    next(err);
  });
}

const sendUser = (res, user) => {
  res.set("Cache-Control", "no-store");
  res.json({ data: { user: toPublicUser(user) } });
};

/** The signed-in user's own account: /api/v1/users/me… */
export function userRoutes({ limiters }) {
  const router = Router();
  router.use(authenticateUser, authorizePermission("profile:manage_own"));

  router.get("/me", (req, res) => sendUser(res, req.user));
  router.patch("/me", validate({ body: updateProfileBody }), async (req, res) => sendUser(res, await users.updateProfile(req.user._id, req.valid.body)));

  router.put("/me/avatar", limiters.uploads, avatarUpload, async (req, res) => sendUser(res, await users.setAvatar(req.user, req.file, context(req))));
  router.delete("/me/avatar", async (req, res) => sendUser(res, await users.removeAvatar(req.user, context(req))));

  router.post("/me/password", limiters.sensitive, validate({ body: changePasswordBody }), async (req, res) => {
    const result = await users.changePassword(req.user, req.sessionId, req.valid.body, requestMeta(req), context(req));
    res.set("Cache-Control", "no-store");
    res.json({ data: { user: toPublicUser(result.user), accessToken: result.accessToken } });
  });
  router.post("/me/email", limiters.sensitive, validate({ body: changeEmailBody }), async (req, res) => {
    await users.requestEmailChange(req.user, req.valid.body, requestMeta(req), context(req));
    res.status(202).json({ data: { message: "Check your new inbox for a confirmation link." } });
  });
  router.post("/me/deactivate", limiters.sensitive, validate({ body: deactivateBody }), async (req, res) => {
    await users.deactivate(req.user, req.valid.body, requestMeta(req), context(req));
    clearRefreshCookie(res, req.app.locals.config);
    res.status(204).end();
  });

  router.get("/me/sessions", async (req, res) => {
    res.set("Cache-Control", "no-store");
    res.json({ data: await users.listSessions(req.user._id, req.sessionId) });
  });
  router.post("/me/sessions/revoke-others", async (req, res) => {
    res.json({ data: { revoked: await users.revokeOthers(req.user._id, req.sessionId, requestMeta(req), context(req)) } });
  });
  router.delete("/me/sessions/:id", validate({ params: sessionParams }), async (req, res) => {
    await users.revokeSession(req.user._id, req.valid.params.id, requestMeta(req), context(req));
    if (req.valid.params.id === req.sessionId) clearRefreshCookie(res, req.app.locals.config);
    res.status(204).end();
  });
  return router;
}
