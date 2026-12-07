import { Router } from "express";
import { Dish } from "../dishes/dish.model.js";
import { getDish } from "../dishes/dish.service.js";
import { Ingredient } from "../ingredients/ingredient.model.js";
import { getIngredient } from "../ingredients/ingredient.service.js";
import { listAllergens } from "../allergens/allergen.service.js";
import { getLanguageDetail, listLanguages } from "../languages/language.service.js";

const PUBLISHED = { status: "published" };
export const PACK_TTL_MS = 10 * 60 * 1000;

/**
 * Everything the mobile app needs to work offline, in one response: published dishes and ingredients
 * (the same detail objects as /dishes/{slug} and /ingredients/{slug}), allergens, and the language
 * hub with its phrases. One request instead of hundreds keeps phones well inside the rate limits.
 * Built at most every 10 minutes; Express adds an ETag so an unchanged pack costs a 304.
 */
export async function buildOfflinePack() {
  const [dishSlugs, ingredientSlugs, allergens, languages] = await Promise.all([
    Dish.find(PUBLISHED).sort({ name: 1 }).select("slug").lean(),
    Ingredient.find(PUBLISHED).sort({ name: 1 }).select("slug").lean(),
    listAllergens(),
    listLanguages({ flag: "hub" }),
  ]);
  const settle = async (items, load) => (await Promise.allSettled(items.map(load))).filter((r) => r.status === "fulfilled").map((r) => r.value);
  const [dishes, ingredients, languageDetails] = await Promise.all([
    settle(dishSlugs, (d) => getDish(d.slug)),
    settle(ingredientSlugs, (i) => getIngredient(i.slug)),
    settle(languages, (l) => getLanguageDetail(l.code)),
  ]);
  return {
    generatedAt: new Date().toISOString(),
    notice: "Saved for offline use. Recipes vary by cook and records change: check again when you are online, and always confirm with the cook.",
    allergens,
    languages,
    languageDetails,
    dishes,
    ingredients,
  };
}

export function offlineRoutes() {
  const router = Router();
  let cache = null;
  router.get("/pack", async (_req, res) => {
    if (!cache || Date.now() - cache.at > PACK_TTL_MS) cache = { at: Date.now(), pack: await buildOfflinePack() };
    res.set("Cache-Control", "public, max-age=600").json({ data: cache.pack });
  });
  return router;
}
