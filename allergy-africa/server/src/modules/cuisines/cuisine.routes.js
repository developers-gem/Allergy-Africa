import { Router } from "express";
import { z } from "zod";
import { validate } from "../../middleware/validate.js";
import { getCuisine, listCuisines } from "./cuisine.service.js";

export function cuisineRoutes() {
  const router = Router();
  router.get("/", async (_req, res) => res.json({ data: await listCuisines() }));
  router.get("/:slug", validate({ params: { slug: z.string().max(80) } }), async (req, res) => res.json({ data: await getCuisine(req.valid.params.slug) }));
  return router;
}
