import { ApiError } from "../../lib/ApiError.js";
import { countryDto, regionDto } from "../content/dto.js";
import { toVerificationDto } from "../content/verification.js";
import { Dish } from "../dishes/dish.model.js";
import { RegionalCuisine } from "./cuisine.model.js";

const toCuisineDto = (c) => ({
  id: String(c._id),
  slug: c.slug,
  name: c.name,
  description: c.description ?? "",
  regions: (c.regions ?? []).map(regionDto),
  countries: (c.countries ?? []).map(countryDto),
  staples: c.staples ?? [],
  allergenNotes: (c.allergenNotes ?? []).filter((n) => n.allergen?.slug).map((n) => ({ slug: n.allergen.slug, name: n.allergen.name, note: n.note })),
  verification: toVerificationDto(c.verification),
});
const POPULATE = { path: "allergenNotes.allergen", select: "slug name" };

export async function listCuisines() {
  const items = await RegionalCuisine.find({ status: "published" }).sort({ name: 1 }).populate(POPULATE).lean();
  return items.map(toCuisineDto);
}

export async function getCuisine(slug) {
  const c = await RegionalCuisine.findOne({ slug, status: "published" }).populate(POPULATE).lean();
  if (!c) throw ApiError.notFound("Cuisine");
  const dishes = await Dish.find({ status: "published", cuisines: c._id }).select("slug name originLabel").sort({ name: 1 }).limit(200).lean();
  return { ...toCuisineDto(c), dishes: dishes.map((d) => ({ slug: d.slug, name: d.name, originLabel: d.originLabel ?? "" })) };
}
