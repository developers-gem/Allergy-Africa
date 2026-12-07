import { Router } from "express";
import { z } from "zod";
import { COUNTRY_CODES, REGION_CODES } from "../../config/africa.js";
import { paginationQuery, sortQuery } from "../../lib/pagination.js";
import { enumList, slugList } from "../../lib/queryLists.js";
import { validate } from "../../middleware/validate.js";
import { VERIFICATION_STATUSES } from "../content/verification.js";
import { dishFacets, getDish, listDishes } from "./dish.service.js";

const listQuery = {
  q: z.string().trim().max(100).optional(),
  country: enumList(COUNTRY_CODES, { upper: true }),
  region: enumList(REGION_CODES),
  cuisine: slugList(),
  ingredient: z.string().trim().toLowerCase().max(80).regex(/^[a-z0-9-]+$/).optional(),
  exclude: slugList(),
  contains: slugList(),
  verification: z.enum(VERIFICATION_STATUSES).optional(),
  sort: sortQuery(["name", "createdAt", "updatedAt"], "name"),
  ...paginationQuery,
};

export function dishRoutes() {
  const router = Router();
  router.get("/", validate({ query: listQuery }), async (req, res) => {
    const { items, meta } = await listDishes(req.valid.query);
    res.json({ data: items, meta });
  });
  router.get("/facets", async (_req, res) => res.json({ data: await dishFacets() }));
  router.get("/:slug", validate({ params: { slug: z.string().max(80) } }), async (req, res) => res.json({ data: await getDish(req.valid.params.slug) }));
  return router;
}
