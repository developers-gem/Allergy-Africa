import { Router } from "express";
import multer from "multer";
import { z } from "zod";
import { hasPermission } from "../../../config/permissions.js";
import { ApiError } from "../../../lib/ApiError.js";
import { sendCsv } from "../../../lib/csv.js";
import { paginationQuery, sortQuery } from "../../../lib/pagination.js";
import { authenticateUser, authorizePermission } from "../../../middleware/auth.js";
import { objectId, validate } from "../../../middleware/validate.js";
import { context, requestMeta } from "../../auth/auth.controller.js";
import { CONTENT_STATUSES, VERIFICATION_STATUSES } from "../verification.js";
import * as service from "./content.admin.service.js";
import { addDishImage, DISH_IMAGE_MAX_BYTES, removeDishImage, updateDishImage } from "./dish.images.js";
import { ENTITIES, ENTITY_NAMES } from "./entities.js";
import { createSchema, updateSchema } from "./schemas.js";

const idParams = { id: objectId };
const imageMeta = {
  alt: z.string().trim().min(3, "Describe the image for people who cannot see it").max(300),
  credit: z.string().trim().max(200).default(""),
  license: z.string().trim().max(120).default(""),
};
const verificationBody = z
  .object({
    status: z.enum(VERIFICATION_STATUSES).optional(),
    notes: z.string().trim().max(2000).optional(),
    resolveFlags: z.array(objectId).max(50).default([]),
    addFlags: z
      .array(z.object({ code: z.string().trim().regex(/^[a-z0-9_]{2,60}$/).default("expert_review"), message: z.string().trim().min(3).max(1000), field: z.string().trim().max(80).nullable().optional() }).strict())
      .max(20)
      .default([]),
  })
  .strict()
  .refine((b) => b.status || b.notes !== undefined || b.resolveFlags.length || b.addFlags.length, "Nothing to change");

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: DISH_IMAGE_MAX_BYTES, files: 1, fields: 5, parts: 6 },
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

const CONTENT_COLUMNS = [
  { key: "id", label: "ID" },
  { key: "title", label: "Name" },
  { key: "slug", label: "Slug" },
  { key: "status", label: "Status" },
  { key: "verification", label: "Verification" },
  { key: "reviewedAt", label: "Last expert review" },
  { key: "createdAt", label: "Created" },
  { key: "updatedAt", label: "Updated" },
];

const listQuery = (name) => ({
  ...paginationQuery,
  q: z.string().trim().max(100).optional(),
  status: z.enum(CONTENT_STATUSES).optional(),
  verification: z.enum(VERIFICATION_STATUSES).optional(),
  sort: z.union([z.undefined(), sortQuery([ENTITIES[name].titleField, "updatedAt", "createdAt"], ENTITIES[name].titleField)]),
  ...(name === "synonyms" ? { ingredient: objectId.optional() } : {}),
  ...(name === "variations" ? { dish: objectId.optional() } : {}),
});

/**
 * /api/v1/admin/content: food-knowledge CMS. Every route requires a signed-in user with the matching
 * permission (content:write to read and edit, content:publish, content:verify, content:delete).
 */
export function contentAdminRoutes({ limiters }) {
  const router = Router();
  router.use(authenticateUser, authorizePermission("content:write"));
  const write = [limiters.writes];
  const send = (res, status = 200) => (data) => res.status(status).json({ data });

  for (const name of ENTITY_NAMES) {
    const base = `/${name}`;
    router.get(base, validate({ query: listQuery(name) }), async (req, res) => {
      const { items, meta } = await service.listRecords(name, req.valid.query);
      res.json({ data: items, meta });
    });
    router.post(base, ...write, validate({ body: createSchema(name) }), async (req, res) =>
      service.createRecord(name, req.valid.body, req.user, requestMeta(req), context(req)).then(send(res, 201)),
    );
    const { page: _p, limit: _l, ...exportQuery } = listQuery(name);
    router.get(`${base}/export.csv`, validate({ query: exportQuery }), async (req, res) =>
      sendCsv(req, res, { dataset: `content-${name}`, columns: CONTENT_COLUMNS, rows: await service.recordsForExport(name, req.valid.query), filters: { ...req.valid.query, sort: undefined } }),
    );
    router.post(`${base}/bulk-status`, ...write, validate({ body: { ids: z.array(objectId).min(1).max(100), status: z.enum(CONTENT_STATUSES) } }), async (req, res) =>
      service
        .bulkSetStatus(name, req.valid.body, req.user, requestMeta(req), context(req), { canPublish: hasPermission(req.user.role, "content:publish") })
        .then(send(res)),
    );
    router.get(`${base}/:id`, validate({ params: idParams }), async (req, res) => service.getRecord(name, req.valid.params.id).then(send(res)));
    router.put(`${base}/:id`, ...write, validate({ params: idParams, body: updateSchema(name) }), async (req, res) =>
      service.updateRecord(name, req.valid.params.id, req.valid.body, req.user, requestMeta(req), context(req)).then(send(res)),
    );
    router.patch(`${base}/:id/status`, ...write, validate({ params: idParams, body: { status: z.enum(CONTENT_STATUSES) } }), async (req, res) =>
      service
        .setRecordStatus(name, req.valid.params.id, req.valid.body.status, req.user, requestMeta(req), context(req), { canPublish: hasPermission(req.user.role, "content:publish") })
        .then(send(res)),
    );
    router.patch(`${base}/:id/verification`, authorizePermission("content:verify"), ...write, validate({ params: idParams, body: verificationBody }), async (req, res) =>
      service.setRecordVerification(name, req.valid.params.id, req.valid.body, req.user, requestMeta(req), context(req)).then(send(res)),
    );
    router.delete(`${base}/:id`, authorizePermission("content:delete"), ...write, validate({ params: idParams }), async (req, res) => {
      await service.deleteRecord(name, req.valid.params.id, req.user, requestMeta(req), context(req));
      res.status(204).end();
    });
  }

  router.post("/dishes/:id/images", limiters.uploads, imageUpload, validate({ params: idParams, body: imageMeta }), async (req, res) =>
    addDishImage(req.valid.params.id, req.file, req.valid.body, req.user, requestMeta(req), context(req)).then(send(res, 201)),
  );
  router.patch(
    "/dishes/:id/images/:imageId",
    ...write,
    validate({ params: { id: objectId, imageId: objectId }, body: { alt: imageMeta.alt.optional(), credit: z.string().trim().max(200).optional(), license: z.string().trim().max(120).optional(), cover: z.boolean().optional() } }),
    async (req, res) => updateDishImage(req.valid.params.id, req.valid.params.imageId, req.valid.body, req.user, requestMeta(req), context(req)).then(send(res)),
  );
  router.delete("/dishes/:id/images/:imageId", ...write, validate({ params: { id: objectId, imageId: objectId } }), async (req, res) =>
    removeDishImage(req.valid.params.id, req.valid.params.imageId, req.user, requestMeta(req), context(req)).then(send(res)),
  );
  return router;
}
