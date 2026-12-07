import { Router } from "express";
import { z } from "zod";
import { validate } from "../../middleware/validate.js";
import { getAllergen, listAllergens } from "./allergen.service.js";

export function allergenRoutes() {
  const router = Router();
  router.get("/", async (_req, res) => res.json({ data: await listAllergens() }));
  router.get("/:slug", validate({ params: { slug: z.string().max(60) } }), async (req, res) => res.json({ data: await getAllergen(req.valid.params.slug) }));
  return router;
}
