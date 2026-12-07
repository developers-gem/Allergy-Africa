import { Router } from "express";
import { optionalAuthentication } from "../../middleware/auth.js";
import { validate } from "../../middleware/validate.js";
import { submitFeedback } from "../feedback/feedback.service.js";
import { submitBody } from "../feedback/feedback.validation.js";
import { publicSettings } from "./settings.service.js";

/** Public: the site-wide announcement and feature switches, and the feedback form. */
export function platformRoutes({ limiters }) {
  const router = Router();
  router.get("/settings/public", async (_req, res) => {
    // Revalidated on every load so a banner or switch change shows at once (the server caches the settings for 5 s).
    res.set("Cache-Control", "no-cache");
    res.json({ data: await publicSettings() });
  });
  router.post("/feedback", optionalAuthentication, limiters.writes, validate({ body: submitBody }), async (req, res) =>
    res.status(201).json({ data: await submitFeedback(req.valid.body, req.user ?? null) }),
  );
  return router;
}
