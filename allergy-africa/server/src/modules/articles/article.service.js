import { ApiError } from "../../lib/ApiError.js";
import { paginate } from "../../lib/pagination.js";
import { escapeRegex, normalizeText } from "../../lib/text.js";
import { resolveAllergenSlugs } from "../allergens/allergen.lookup.js";
import { compact } from "../content/dto.js";
import { toVerificationDto } from "../content/verification.js";
import { EducationalArticle } from "./article.model.js";

const PUBLISHED = { status: "published" };
const REFS = [
  { path: "allergens", select: "slug name status", match: PUBLISHED },
  { path: "dishes", select: "slug name status", match: PUBLISHED },
  { path: "ingredients", select: "slug name status", match: PUBLISHED },
];

const toArticleDto = (a, { withBody = false } = {}) => ({
  id: String(a._id),
  slug: a.slug,
  title: a.title,
  summary: a.summary ?? "",
  category: a.category,
  language: a.language,
  authorName: a.authorName || null,
  publishedAt: a.publishedAt,
  updatedAt: a.updatedAt,
  allergens: compact(a.allergens),
  ...(withBody ? { body: a.body, dishes: compact(a.dishes), ingredients: compact(a.ingredients) } : {}),
  verification: toVerificationDto(a.verification),
});

export function buildArticleSearchText(a) {
  return normalizeText([a.title, a.summary, a.body].join(" "));
}

export async function listArticles({ q, category, allergen = [], page, limit }) {
  const and = [PUBLISHED];
  if (q) and.push({ searchText: { $regex: escapeRegex(normalizeText(q)) } });
  if (category) and.push({ category });
  if (allergen.length) and.push({ allergens: { $in: (await resolveAllergenSlugs(allergen, { location: "query", path: "allergen" })).map((a) => a._id) } });
  const { items, meta } = await paginate(EducationalArticle, { $and: and }, { page, limit, sort: { publishedAt: -1, _id: 1 }, select: "-body -searchText", populate: REFS[0] });
  return { items: items.map((a) => toArticleDto(a)), meta };
}

export async function getArticle(slug) {
  const a = await EducationalArticle.findOne({ slug, ...PUBLISHED }).select("-searchText").populate(REFS).lean();
  if (!a) throw ApiError.notFound("Article");
  return toArticleDto(a, { withBody: true });
}
