import { ApiError } from "../../lib/ApiError.js";
import { Allergen } from "./allergen.model.js";

/**
 * Resolves allergen slugs to ids. Unknown slugs are a validation error, never silently ignored:
 * dropping a misspelt "exclude" allergen would show someone dishes they asked to hide.
 */
export async function resolveAllergenSlugs(slugs, { location = "body", path = "allergens" } = {}) {
  const unique = [...new Set(slugs)];
  if (!unique.length) return [];
  const found = await Allergen.find({ slug: { $in: unique }, status: "published" }).select("_id slug name").lean();
  const missing = unique.filter((s) => !found.some((f) => f.slug === s));
  if (missing.length) throw ApiError.validation(missing.map((s) => ({ location, path, message: `Unknown allergen "${s}"` })));
  return found;
}
