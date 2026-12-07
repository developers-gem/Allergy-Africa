import { Router } from "express";
import { AFRICAN_COUNTRIES, AFRICAN_REGIONS } from "../../config/africa.js";
import { WORLD_COUNTRIES } from "../../config/countries.js";
import { INGREDIENT_CATEGORIES } from "../ingredients/ingredient.model.js";
import { SYNONYM_KINDS } from "../ingredients/synonym.model.js";
import { PREPARATION_METHODS } from "../dishes/dish.model.js";
import { ARTICLE_CATEGORIES } from "../articles/article.model.js";
import { CONTENT_SOURCES, CONTENT_STATUSES, VERIFICATION_STATUSES } from "./verification.js";
import { ALLERGEN_RELATIONS } from "../ingredients/ingredient.model.js";

/** Reference vocabularies (countries, regions and the enums used by food-knowledge records). */
export function referenceRoutes() {
  const router = Router();
  const body = {
    data: {
      regions: AFRICAN_REGIONS,
      countries: AFRICAN_COUNTRIES,
      // Every country, African ones first: vendors of African food trade worldwide.
      worldCountries: WORLD_COUNTRIES.map(({ code, name, africa }) => ({ code, name, africa })),
      ingredientCategories: INGREDIENT_CATEGORIES,
      allergenRelations: ALLERGEN_RELATIONS,
      synonymKinds: SYNONYM_KINDS,
      preparationMethods: PREPARATION_METHODS,
      articleCategories: ARTICLE_CATEGORIES,
      contentStatuses: CONTENT_STATUSES,
      verificationStatuses: VERIFICATION_STATUSES,
      contentSources: CONTENT_SOURCES,
    },
  };
  router.get("/", (_req, res) => res.set("Cache-Control", "public, max-age=3600").json(body));
  return router;
}
