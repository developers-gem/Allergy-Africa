import { Router } from "express";
import { Allergen } from "../allergens/allergen.model.js";
import { EducationalArticle } from "../articles/article.model.js";
import { Question } from "../community/community.model.js";
import { Dish } from "../dishes/dish.model.js";
import { Ingredient } from "../ingredients/ingredient.model.js";
import { Language } from "../languages/language.model.js";
import { PUBLIC as PUBLIC_VENDOR } from "../vendors/vendor.service.js";
import { Vendor } from "../vendors/vendor.model.js";

const STATIC_PATHS = ["/", "/checker", "/dishes", "/ingredients", "/allergens", "/learn", "/languages", "/vendors", "/community", "/privacy", "/terms"];
// The sitemap protocol allows 50,000 URLs per file; well beyond the current catalogue.
const LIMIT_PER_TYPE = 10_000;
const CACHE_SECONDS = 3600;

const xmlEscape = (s) => String(s).replace(/[<>&'"]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", "'": "&apos;", '"': "&quot;" })[c]);
const day = (d) => (d instanceof Date && !Number.isNaN(d.valueOf()) ? d.toISOString().slice(0, 10) : null);

/** Every public page: published reference content, approved vendors and visible community threads. */
export async function buildSitemap(appUrl) {
  const find = (model, filter, field) => model.find(filter).select(`${field} updatedAt`).sort({ _id: 1 }).limit(LIMIT_PER_TYPE).lean();
  const published = { status: "published" };
  const [dishes, ingredients, allergens, articles, languages, vendors, questions] = await Promise.all([
    find(Dish, published, "slug"),
    find(Ingredient, published, "slug"),
    find(Allergen, published, "slug"),
    find(EducationalArticle, published, "slug"),
    find(Language, { isActive: true }, "code"),
    find(Vendor, PUBLIC_VENDOR, "slug"),
    Question.find(published).select("_id lastActivityAt updatedAt").sort({ lastActivityAt: -1 }).limit(LIMIT_PER_TYPE).lean(),
  ]);
  const entries = [
    ...STATIC_PATHS.map((p) => ({ loc: p })),
    ...dishes.map((d) => ({ loc: `/dishes/${d.slug}`, lastmod: d.updatedAt })),
    ...ingredients.map((d) => ({ loc: `/ingredients/${d.slug}`, lastmod: d.updatedAt })),
    ...allergens.map((d) => ({ loc: `/allergens/${d.slug}`, lastmod: d.updatedAt })),
    ...articles.map((d) => ({ loc: `/learn/${d.slug}`, lastmod: d.updatedAt })),
    ...languages.map((d) => ({ loc: `/languages/${d.code}`, lastmod: d.updatedAt })),
    ...vendors.map((d) => ({ loc: `/vendors/${d.slug}`, lastmod: d.updatedAt })),
    ...questions.map((d) => ({ loc: `/community/questions/${d._id}`, lastmod: d.lastActivityAt ?? d.updatedAt })),
  ];
  const urls = entries.map(({ loc, lastmod }) => {
    const mod = day(lastmod);
    return `  <url><loc>${xmlEscape(appUrl + loc)}</loc>${mod ? `<lastmod>${mod}</lastmod>` : ""}</url>`;
  });
  return { xml: `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join("\n")}\n</urlset>\n`, count: entries.length };
}

export function sitemapRoutes({ config }) {
  const router = Router();
  let cached = null;
  router.get("/sitemap.xml", async (_req, res, next) => {
    try {
      if (!cached || cached.expires < Date.now()) {
        const { xml } = await buildSitemap(config.appUrl);
        cached = { xml, expires: Date.now() + CACHE_SECONDS * 1000 };
      }
      res.set("Cache-Control", `public, max-age=${CACHE_SECONDS}`).type("application/xml").send(cached.xml);
    } catch (err) {
      next(err);
    }
  });
  return router;
}
