import { sendCsv } from "../../lib/csv.js";
import { Router } from "express";
import multer from "multer";
import { z } from "zod";
import { hasPermission } from "../../config/permissions.js";
import { ApiError } from "../../lib/ApiError.js";
import { paginationQuery } from "../../lib/pagination.js";
import { authenticateUser, authorizePermission, optionalAuthentication, requireVerifiedEmail } from "../../middleware/auth.js";
import { objectId, validate } from "../../middleware/validate.js";
import { context, requestMeta } from "../auth/auth.controller.js";
import * as admin from "./vendor.admin.service.js";
import { VENDOR_IMAGE_MAX_BYTES } from "./vendor.constants.js";
import * as feedback from "./vendor.feedback.service.js";
import * as owner from "./vendor.owner.service.js";
import { getVendor, listVendors, vendorFacets } from "./vendor.service.js";
import * as v from "./vendor.validation.js";

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: VENDOR_IMAGE_MAX_BYTES, files: 1, fields: 3, parts: 4 },
  fileFilter: (_req, file, cb) => (/^image\/(jpeg|png|webp)$/.test(file.mimetype) ? cb(null, true) : cb(new ApiError(415, "UNSUPPORTED_IMAGE", "Use a JPEG, PNG or WebP image."))),
});
function imageUpload(req, res, next) {
  upload.single("image")(req, res, (err) => {
    if (!err) return next();
    if (err instanceof ApiError) return next(err);
    if (err.code === "LIMIT_FILE_SIZE") return next(new ApiError(413, "FILE_TOO_LARGE", "Images must be 8 MB or smaller."));
    if (err.name === "MulterError") return next(ApiError.badRequest(`Upload rejected: ${err.message}. Send one file in the "image" field.`));
    next(err);
  });
}

/** Allows the request when the user's role grants any of the permissions. */
function authorizeAny(...permissions) {
  return (req, _res, next) => {
    if (!req.user) return next(ApiError.unauthorized());
    if (!permissions.some((p) => hasPermission(req.user.role, p))) return next(ApiError.forbidden());
    next();
  };
}

const by = (req) => [req.user, requestMeta(req), context(req)];
const send = (res, status = 200) => (data) => (data === undefined ? res.status(204).end() : res.status(status).json({ data }));
const sendPage = (res) => ({ items, meta }) => res.json({ data: items, meta });

/** Public directory: /api/v1/vendors. Only approved listings are shown (owners and staff may preview). */
export function vendorRoutes({ limiters }) {
  const router = Router();
  router.get("/", validate({ query: v.listVendorsQuery }), async (req, res) => sendPage(res)(await listVendors(req.valid.query)));
  router.get("/facets", validate({ query: v.facetsQuery }), async (req, res) => send(res)(await vendorFacets(req.valid.query)));
  router.get("/:slug", optionalAuthentication, validate({ params: v.slugParams, query: { avoid: v.listVendorsQuery.avoid } }), async (req, res) =>
    send(res)(await getVendor(req.valid.params.slug, { avoid: req.valid.query.avoid, user: req.user })),
  );

  router.get("/:slug/feedback", optionalAuthentication, validate({ params: v.slugParams, query: paginationQuery }), async (req, res) =>
    sendPage(res)(await feedback.listFeedback(req.valid.params.slug, req.valid.query, req.user)),
  );
  router.post("/:slug/feedback", authenticateUser, requireVerifiedEmail, limiters.writes, validate({ params: v.slugParams, body: v.feedbackBody }), async (req, res) =>
    send(res, 201)(await feedback.createFeedback(req.valid.params.slug, req.valid.body, ...by(req))),
  );
  router.put("/feedback/:id", authenticateUser, limiters.writes, validate({ params: v.idParams, body: v.feedbackUpdateBody }), async (req, res) =>
    send(res)(await feedback.updateOwnFeedback(req.valid.params.id, req.valid.body, ...by(req))),
  );
  router.delete("/feedback/:id", authenticateUser, validate({ params: v.idParams }), async (req, res) => send(res)(await feedback.deleteOwnFeedback(req.valid.params.id, ...by(req))));
  router.post("/:slug/reports", authenticateUser, limiters.writes, validate({ params: v.slugParams, body: v.reportBody }), async (req, res) =>
    send(res, 201)(await feedback.createReport(req.valid.params.slug, req.valid.body, ...by(req))),
  );
  return router;
}

/**
 * Vendor dashboard: /api/v1/vendor-dashboard. Every route checks ownership in the service (the owner,
 * or staff with vendor:manage_any).
 */
export function vendorDashboardRoutes({ limiters }) {
  const router = Router();
  router.use(authenticateUser);
  const write = limiters.writes;

  router.get("/vendors", async (req, res) => send(res)(await owner.myVendors(req.user)));
  router.post("/vendors", authorizePermission("vendor:create_listing"), requireVerifiedEmail, write, validate({ body: v.registerBody }), async (req, res) =>
    send(res, 201)(await owner.registerVendor(req.valid.body, ...by(req))),
  );
  router.get("/vendors/:id", validate({ params: v.idParams }), async (req, res) => send(res)(await owner.getOwnVendor(req.valid.params.id, req.user)));
  router.patch("/vendors/:id", write, validate({ params: v.idParams, body: v.updateDetailsBody }), async (req, res) =>
    send(res)(await owner.updateDetails(req.valid.params.id, req.valid.body, ...by(req))),
  );
  router.delete("/vendors/:id", validate({ params: v.idParams }), async (req, res) => send(res)(await owner.deleteVendor(req.valid.params.id, ...by(req))));
  router.post("/vendors/:id/submit", requireVerifiedEmail, write, validate({ params: v.idParams, body: v.submitBody }), async (req, res) =>
    send(res)(await owner.submitForReview(req.valid.params.id, req.valid.body, ...by(req))),
  );
  router.post("/vendors/:id/withdraw", write, validate({ params: v.idParams }), async (req, res) => send(res)(await owner.withdrawListing(req.valid.params.id, ...by(req))));
  router.post("/vendors/:id/identity", write, validate({ params: v.idParams, body: v.identityRequestBody }), async (req, res) =>
    send(res)(await owner.requestIdentityCheck(req.valid.params.id, req.valid.body, ...by(req))),
  );

  router.post("/vendors/:id/dishes", write, validate({ params: v.idParams, body: v.createDishBody }), async (req, res) =>
    send(res, 201)(await owner.createDish(req.valid.params.id, req.valid.body, ...by(req))),
  );
  router.patch("/vendors/:id/dishes/:dishId", write, validate({ params: v.dishParams, body: v.updateDishBody }), async (req, res) =>
    send(res)(await owner.updateDish(req.valid.params.id, req.valid.params.dishId, req.valid.body, ...by(req))),
  );
  router.delete("/vendors/:id/dishes/:dishId", validate({ params: v.dishParams }), async (req, res) => send(res)(await owner.deleteDish(req.valid.params.id, req.valid.params.dishId, ...by(req))));
  router.post("/vendors/:id/dishes/:dishId/claims-check", write, validate({ params: v.dishParams }), async (req, res) =>
    send(res)(await owner.requestClaimsCheck(req.valid.params.id, req.valid.params.dishId, ...by(req))),
  );
  router.put("/vendors/:id/dishes/:dishId/image", limiters.uploads, imageUpload, validate({ params: v.dishParams, body: v.imageMeta }), async (req, res) =>
    send(res)(await owner.setDishImage(req.valid.params.id, req.valid.params.dishId, req.file, req.valid.body, ...by(req))),
  );
  router.delete("/vendors/:id/dishes/:dishId/image", validate({ params: v.dishParams }), async (req, res) =>
    send(res)(await owner.removeDishImage(req.valid.params.id, req.valid.params.dishId, ...by(req))),
  );

  router.post("/vendors/:id/images", limiters.uploads, imageUpload, validate({ params: v.idParams, body: v.imageMeta }), async (req, res) =>
    send(res, 201)(await owner.addImage(req.valid.params.id, req.file, req.valid.body, ...by(req))),
  );
  router.patch("/vendors/:id/images/:imageId", write, validate({ params: v.imageParams, body: v.imageUpdateBody }), async (req, res) =>
    send(res)(await owner.updateImage(req.valid.params.id, req.valid.params.imageId, req.valid.body, ...by(req))),
  );
  router.delete("/vendors/:id/images/:imageId", validate({ params: v.imageParams }), async (req, res) => send(res)(await owner.removeImage(req.valid.params.id, req.valid.params.imageId, ...by(req))));

  router.get("/vendors/:id/feedback", validate({ params: v.idParams, query: { ...paginationQuery, awaiting: z.enum(["true"]).optional().transform((x) => x === "true") } }), async (req, res) =>
    sendPage(res)(await owner.ownerFeedback(req.valid.params.id, req.user, req.valid.query)),
  );
  router.put("/vendors/:id/feedback/:feedbackId/response", write, validate({ params: v.feedbackParams, body: v.responseBody }), async (req, res) =>
    send(res)(await owner.respondToFeedback(req.valid.params.id, req.valid.params.feedbackId, req.valid.body, ...by(req))),
  );
  router.delete("/vendors/:id/feedback/:feedbackId/response", validate({ params: v.feedbackParams }), async (req, res) =>
    send(res)(await owner.deleteFeedbackResponse(req.valid.params.id, req.valid.params.feedbackId, ...by(req))),
  );
  return router;
}

const VENDOR_COLUMNS = [
  { key: "id", label: "ID" },
  { key: "name", label: "Name" },
  { key: "slug", label: "Slug" },
  { key: "type", label: "Type" },
  { key: "country", label: "Country" },
  { key: "city", label: "City" },
  { key: "listingStatus", label: "Listing" },
  { key: "submittedAt", label: "Submitted" },
  { key: "identityStatus", label: "Business identity" },
  { key: "identityDecidedAt", label: "Identity decided" },
  { key: "allergenDeclaration", label: "Allergen information" },
  { key: "featured", label: "Featured", value: (v) => (v.featured ? "yes" : "no") },
  { key: "owner", label: "Owner" },
  { key: "createdAt", label: "Registered" },
  { key: "updatedAt", label: "Updated" },
];

/**
 * Staff: /api/v1/admin/vendors.
 *  vendor:verify         approve, reject, suspend and reinstate listings; identity checks; reports; feedback moderation
 *  vendor:verify_claims  verify or reset dish ingredient and allergen statements (disputing is open to both)
 *  vendor:manage_any     featured vendors (and editing any listing through the dashboard routes)
 */
export function vendorAdminRoutes({ limiters }) {
  const router = Router();
  router.use(authenticateUser, authorizeAny("vendor:verify", "vendor:verify_claims", "vendor:manage_any"));
  const write = limiters.writes;
  const moderate = authorizePermission("vendor:verify");

  router.get("/summary", async (_req, res) => send(res)(await admin.adminSummary()));
  router.get("/", validate({ query: v.adminListQuery }), async (req, res) => sendPage(res)(await admin.adminListVendors(req.valid.query)));
  const { page: _p, limit: _l, ...exportQuery } = v.adminListQuery;
  router.get("/export.csv", validate({ query: exportQuery }), async (req, res) =>
    sendCsv(req, res, { dataset: "vendors", columns: VENDOR_COLUMNS, rows: await admin.vendorsForExport(req.valid.query), filters: req.valid.query }),
  );
  router.get("/reports", moderate, validate({ query: v.reportsQuery }), async (req, res) => sendPage(res)(await admin.listReports(req.valid.query)));
  router.patch("/reports/:id", moderate, write, validate({ params: v.idParams, body: v.reportUpdateBody }), async (req, res) =>
    send(res)(await admin.updateReport(req.valid.params.id, req.valid.body, ...by(req))),
  );
  router.post("/feedback/:id/moderation", moderate, write, validate({ params: v.idParams, body: v.moderateFeedbackBody }), async (req, res) =>
    send(res)(await admin.moderateFeedback(req.valid.params.id, req.valid.body, ...by(req))),
  );

  router.get("/:id", validate({ params: v.idParams }), async (req, res) => send(res)(await admin.adminGetVendor(req.valid.params.id, req.user)));
  router.get("/:id/feedback", validate({ params: v.idParams, query: paginationQuery }), async (req, res) => sendPage(res)(await admin.adminVendorFeedback(req.valid.params.id, req.valid.query)));
  router.post("/:id/listing", moderate, write, validate({ params: v.idParams, body: v.listingActionBody }), async (req, res) =>
    send(res)(await admin.listingAction(req.valid.params.id, req.valid.body, ...by(req))),
  );
  router.post("/:id/identity", moderate, write, validate({ params: v.idParams, body: v.identityActionBody }), async (req, res) =>
    send(res)(await admin.identityAction(req.valid.params.id, req.valid.body, ...by(req))),
  );
  router.post("/:id/dishes/:dishId/claims", write, validate({ params: { id: objectId, dishId: objectId }, body: v.claimsActionBody }), async (req, res) =>
    send(res)(await admin.claimsAction(req.valid.params.id, req.valid.params.dishId, req.valid.body, ...by(req))),
  );
  router.put("/:id/featured", authorizePermission("vendor:manage_any"), write, validate({ params: v.idParams, body: v.featureBody }), async (req, res) =>
    send(res)(await admin.setFeatured(req.valid.params.id, req.valid.body, ...by(req))),
  );
  router.put("/:id/notes", moderate, write, validate({ params: v.idParams, body: v.staffNotesBody }), async (req, res) =>
    send(res)(await admin.setStaffNotes(req.valid.params.id, req.valid.body, ...by(req))),
  );
  return router;
}
