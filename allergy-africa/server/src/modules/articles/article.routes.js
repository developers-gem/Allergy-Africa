import { Router } from "express";
import { z } from "zod";
import { paginationQuery } from "../../lib/pagination.js";
import { slugList } from "../../lib/queryLists.js";
import { validate } from "../../middleware/validate.js";
import { ARTICLE_CATEGORIES } from "./article.model.js";
import { getArticle, listArticles } from "./article.service.js";

export function articleRoutes() {
  const router = Router();
  router.get(
    "/",
    validate({ query: { q: z.string().trim().max(100).optional(), category: z.enum(ARTICLE_CATEGORIES).optional(), allergen: slugList(), ...paginationQuery } }),
    async (req, res) => {
      const { items, meta } = await listArticles(req.valid.query);
      res.json({ data: items, meta });
    },
  );
  router.get("/:slug", validate({ params: { slug: z.string().max(100) } }), async (req, res) => res.json({ data: await getArticle(req.valid.params.slug) }));
  return router;
}
