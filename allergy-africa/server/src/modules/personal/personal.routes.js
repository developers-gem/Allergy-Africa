import { Router } from "express";
import { authenticateUser, authorizePermission } from "../../middleware/auth.js";
import { validate } from "../../middleware/validate.js";
import { context as baseContext } from "../auth/auth.controller.js";
import * as service from "./personal.service.js";
import { allergyProfileBody, savedIdsQuery, savedListQuery, savedParams } from "./personal.validation.js";

const context = (req) => ({ ...baseContext(req), ip: req.ip });

/**
 * /api/v1/users/me/…: the member's personal dashboard data. Every route works on the signed-in
 * member's own records only (the user id comes from the session, never from the request).
 */
export function personalRoutes({ limiters }) {
  const router = Router();
  // Per route rather than router.use: this router shares /users/me with the account routes.
  const own = [
    authenticateUser,
    authorizePermission("profile:manage_own"),
    (_req, res, next) => {
      res.set("Cache-Control", "no-store");
      next();
    },
  ];

  router.get("/dashboard", ...own, async (req, res) => res.json({ data: await service.dashboard(req.user) }));

  router.get("/allergy-profile", ...own, async (req, res) => res.json({ data: await service.getAllergyProfile(req.user) }));
  router.put("/allergy-profile", ...own, limiters.writes, validate({ body: allergyProfileBody }), async (req, res) =>
    res.json({ data: await service.putAllergyProfile(req.user, req.valid.body, context(req)) }),
  );
  router.delete("/allergy-profile", ...own, async (req, res) => {
    await service.deleteAllergyProfile(req.user, context(req));
    res.status(204).end();
  });

  router.get("/saved", ...own, validate({ query: savedListQuery }), async (req, res) => {
    const { items, meta } = await service.listSaved(req.user, req.valid.query);
    res.json({ data: items, meta });
  });
  router.get("/saved/ids", ...own, validate({ query: savedIdsQuery }), async (req, res) => res.json({ data: await service.savedIds(req.user, req.valid.query.type) }));
  router.put("/saved/:type/:id", ...own, limiters.writes, validate({ params: savedParams }), async (req, res) =>
    res.json({ data: await service.saveItem(req.user, req.valid.params.type, req.valid.params.id) }),
  );
  router.delete("/saved/:type/:id", ...own, validate({ params: savedParams }), async (req, res) =>
    res.json({ data: await service.unsaveItem(req.user, req.valid.params.type, req.valid.params.id) }),
  );
  return router;
}
