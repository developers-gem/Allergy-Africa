import { Router } from "express";
import { z } from "zod";
import { paginationQuery, sortQuery } from "../../lib/pagination.js";
import { slugList } from "../../lib/queryLists.js";
import { validate } from "../../middleware/validate.js";
import { INGREDIENT_CATEGORIES } from "./ingredient.model.js";
import { getIngredient, listIngredients } from "./ingredient.service.js";

export function ingredientRoutes() {
  const router = Router();
  router.get(
    "/",
    validate({ query: { q: z.string().trim().max(100).optional(), allergen: slugList(), category: z.enum(INGREDIENT_CATEGORIES).optional(), sort: sortQuery(["name", "updatedAt"], "name"), ...paginationQuery } }),
    async (req, res) => {
      const { items, meta } = await listIngredients(req.valid.query);
      res.json({ data: items, meta });
    },
  );
  router.get("/:slug", validate({ params: { slug: z.string().max(80) } }), async (req, res) => res.json({ data: await getIngredient(req.valid.params.slug) }));
  return router;
}
