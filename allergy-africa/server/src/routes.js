import express, { Router } from "express";
import swaggerUi from "swagger-ui-express";
import { buildOpenApiSpec } from "./docs/openapi.js";
import { aiAdminRoutes, aiRoutes } from "./modules/ai/ai.routes.js";
import { allergenRoutes } from "./modules/allergens/allergen.routes.js";
import { articleRoutes } from "./modules/articles/article.routes.js";
import { contentAdminRoutes } from "./modules/content/admin/content.admin.routes.js";
import { referenceRoutes } from "./modules/content/reference.routes.js";
import { cuisineRoutes } from "./modules/cuisines/cuisine.routes.js";
import { ingredientRoutes } from "./modules/ingredients/ingredient.routes.js";
import { adminRoutes } from "./modules/admin/admin.routes.js";
import { platformAdminRoutes } from "./modules/admin/platform.routes.js";
import { platformRoutes } from "./modules/platform/platform.routes.js";
import { authRoutes } from "./modules/auth/auth.routes.js";
import { userRoutes } from "./modules/users/users.routes.js";
import { personalRoutes } from "./modules/personal/personal.routes.js";
import { answerRoutes, commentRoutes, communityAdminRoutes, communityRoutes, questionRoutes } from "./modules/community/community.routes.js";
import { notificationRoutes } from "./modules/notifications/notification.routes.js";
import { offlineRoutes } from "./modules/offline/offline.routes.js";
import { dishRoutes } from "./modules/dishes/dish.routes.js";
import { healthRoutes } from "./modules/health/health.routes.js";
import { sitemapRoutes } from "./modules/seo/sitemap.routes.js";
import { dialectRoutes, languageAdminRoutes, languageRoutes, phraseRoutes } from "./modules/languages/language.routes.js";
import { vendorAdminRoutes, vendorDashboardRoutes, vendorRoutes } from "./modules/vendors/vendor.routes.js";

/** Version 1 of the public REST API, mounted at /api/v1. */
export function apiV1(deps) {
  const v1 = Router();
  v1.use(healthRoutes(deps));
  v1.use(sitemapRoutes(deps));
  v1.use("/auth", authRoutes(deps));
  v1.use("/users/me", personalRoutes(deps));
  v1.use("/users", userRoutes(deps));
  // Content CMS (content editors and admins) is mounted before the admin-only router.
  v1.use("/admin/content", contentAdminRoutes(deps));
  v1.use("/admin/ai", aiAdminRoutes(deps));
  v1.use("/admin/languages", languageAdminRoutes(deps));
  v1.use("/admin/vendors", vendorAdminRoutes(deps));
  v1.use("/admin/community", communityAdminRoutes(deps));
  // Shared staff pages (dashboard, reports, feedback, announcements, settings), then administrators only.
  v1.use("/admin", platformAdminRoutes(deps));
  v1.use("/admin", adminRoutes(deps));
  if (deps.storage?.driver === "local") {
    // Uploaded files (local driver). Keys are unique per upload, so they can be cached forever.
    v1.use("/media", express.static(deps.storage.rootDir, { index: false, dotfiles: "deny", fallthrough: false, immutable: true, maxAge: "365d" }));
  }
  v1.use("/allergens", allergenRoutes(deps));
  v1.use("/dishes", dishRoutes(deps));
  v1.use("/ingredients", ingredientRoutes(deps));
  v1.use("/cuisines", cuisineRoutes(deps));
  v1.use("/articles", articleRoutes(deps));
  v1.use("/reference", referenceRoutes(deps));
  v1.use("/languages", languageRoutes(deps));
  v1.use("/dialects", dialectRoutes(deps));
  v1.use("/phrases", phraseRoutes(deps));
  v1.use("/offline", offlineRoutes(deps));
  v1.use("/vendors", vendorRoutes(deps));
  v1.use("/vendor-dashboard", vendorDashboardRoutes(deps));
  v1.use("/questions", questionRoutes(deps));
  v1.use("/answers", answerRoutes(deps));
  v1.use("/comments", commentRoutes(deps));
  v1.use("/community", communityRoutes(deps));
  v1.use("/notifications", notificationRoutes(deps));
  v1.use("/ai", aiRoutes(deps));
  v1.use(platformRoutes(deps));

  const spec = buildOpenApiSpec();
  v1.get("/docs/openapi.json", (_req, res) => res.json(spec));
  v1.use("/docs", swaggerUi.serve, swaggerUi.setup(spec, { customSiteTitle: "Allergy Africa API" }));
  return v1;
}
