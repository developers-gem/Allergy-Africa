import { Router } from "express";
import { z } from "zod";
import { ROLES } from "../../config/permissions.js";
import { sendCsv } from "../../lib/csv.js";
import { dateRangeQuery } from "../../lib/dateRange.js";
import { paginationQuery } from "../../lib/pagination.js";
import { authenticateUser, authorizeAnyPermission, authorizePermission } from "../../middleware/auth.js";
import { objectId, validate } from "../../middleware/validate.js";
import { context, requestMeta } from "../auth/auth.controller.js";
import * as feedback from "../feedback/feedback.service.js";
import * as fv from "../feedback/feedback.validation.js";
import { AUDIENCES } from "../notifications/announcement.model.js";
import * as announcements from "../notifications/announcement.service.js";
import { adminSettings, updateSettings } from "../platform/settings.service.js";
import { dailyReport, dashboard, METRIC_LABELS } from "./dashboard.service.js";
import { listAllReports, reportsForExport } from "./reports.service.js";

/** Any staff permission opens the shared admin pages; each block and route checks its own permission. */
export const STAFF_PERMISSIONS = Object.freeze([
  "user:manage",
  "content:write",
  "translation:write",
  "vendor:verify",
  "vendor:verify_claims",
  "vendor:manage_any",
  "moderation:manage",
  "ai:view",
  "audit:view",
  "feedback:manage",
  "notification:send",
  "settings:view",
]);

const sitePath = z
  .string()
  .trim()
  .max(200)
  .regex(/^\/(?!\/)[^\s]*$/, "Use a path on this site, starting with / (e.g. /learn/eating-out)");

const reportsQuery = {
  ...dateRangeQuery(),
  source: z.enum(["all", "community", "vendor"]).default("all"),
  status: z.enum(["active", "any", "open", "in_review", "resolved", "dismissed"]).default("active"),
  priority: z.enum(["normal", "high"]).optional(),
};
const announcementBody = {
  title: z.string().trim().min(3).max(120),
  body: z.string().trim().max(1000).default(""),
  link: z.union([z.literal(""), sitePath]).default(""),
  audience: z
    .object({
      type: z.enum(AUDIENCES),
      roles: z.array(z.enum(ROLES)).max(ROLES.length).default([]),
      users: z.array(objectId).max(500).default([]),
    })
    .strict(),
};
const settingsBody = z
  .object({
    version: z.number().int().min(0).optional(),
    registrationOpen: z.boolean().optional(),
    vendorRegistrationOpen: z.boolean().optional(),
    communityPostingOpen: z.boolean().optional(),
    aiChecksEnabled: z.boolean().optional(),
    aiDailyCostLimit: z.number().min(0).max(1_000_000).nullable().optional(),
    announcement: z
      .object({
        active: z.boolean().optional(),
        message: z.string().trim().max(300).optional(),
        tone: z.enum(["info", "warning"]).optional(),
        link: z.union([z.literal(""), sitePath]).optional(),
      })
      .strict()
      .optional(),
  })
  .strict()
  .refine((b) => Object.keys(b).some((k) => k !== "version"), "Nothing to change")
  .refine((b) => !b.announcement?.active || b.announcement.message === undefined || b.announcement.message.length > 0, { message: "Write the announcement before showing it", path: ["announcement", "message"] });

const REPORT_COLUMNS = [
  { key: "createdAt", label: "Reported" },
  { key: "source", label: "Source" },
  { key: "targetType", label: "Type" },
  { key: "target", label: "Reported item" },
  { key: "reason", label: "Reason" },
  { key: "priority", label: "Priority" },
  { key: "status", label: "Status" },
  { key: "details", label: "Details" },
  { key: "reporter", label: "Reported by", value: (r) => r.reporter?.displayName ?? "" },
  { key: "action", label: "Action taken" },
  { key: "notes", label: "Notes" },
  { key: "handledAt", label: "Closed" },
];
const FEEDBACK_COLUMNS = [
  { key: "createdAt", label: "Received" },
  { key: "category", label: "Category" },
  { key: "status", label: "Status" },
  { key: "message", label: "Message" },
  { key: "page", label: "Page" },
  { key: "from", label: "From", value: (f) => f.from.displayName },
  { key: "email", label: "Reply to", value: (f) => f.from.email ?? "" },
  { key: "staffNotes", label: "Staff notes" },
  { key: "handledBy", label: "Handled by", value: (f) => f.handledBy?.displayName ?? "" },
];

/**
 * /api/v1/admin (shared staff pages): dashboard, date-based reports, all reports, user feedback,
 * announcements and platform settings. Mounted before the administrators-only router.
 */
export function platformAdminRoutes({ limiters }) {
  const router = Router();
  const staff = [authenticateUser, authorizeAnyPermission(...STAFF_PERMISSIONS)];
  const page = (res) => ({ items, meta }) => res.json({ data: items, meta });

  router.get("/dashboard", ...staff, validate({ query: dateRangeQuery() }), async (req, res) => {
    res.set("Cache-Control", "no-store");
    res.json({ data: await dashboard(req.user, req.valid.query) });
  });
  router.get("/dashboard/report.csv", authenticateUser, authorizePermission("analytics:view"), validate({ query: dateRangeQuery() }), async (req, res) => {
    const { metrics, days } = await dailyReport(req.user, req.valid.query);
    const columns = [{ key: "day", label: "Date" }, ...metrics.map((m) => ({ key: m, label: METRIC_LABELS[m] }))];
    await sendCsv(req, res, { dataset: "daily-report", columns, rows: days, filters: req.valid.query });
  });

  const reportsAccess = [authenticateUser, authorizeAnyPermission("moderation:manage", "vendor:verify")];
  router.get("/reports", ...reportsAccess, validate({ query: { ...paginationQuery, ...reportsQuery } }), async (req, res) => page(res)(await listAllReports(req.user.role, req.valid.query)));
  router.get("/reports/export.csv", ...reportsAccess, validate({ query: reportsQuery }), async (req, res) =>
    sendCsv(req, res, { dataset: "reports", columns: REPORT_COLUMNS, rows: await reportsForExport(req.user.role, req.valid.query), filters: req.valid.query }),
  );

  const fb = [authenticateUser, authorizePermission("feedback:manage")];
  router.get("/feedback", ...fb, validate({ query: fv.listQuery }), async (req, res) => page(res)(await feedback.listFeedback(req.valid.query)));
  router.get("/feedback/export.csv", ...fb, validate({ query: fv.exportQuery }), async (req, res) =>
    sendCsv(req, res, { dataset: "feedback", columns: FEEDBACK_COLUMNS, rows: await feedback.feedbackForExport(req.valid.query), filters: req.valid.query }),
  );
  router.post("/feedback/bulk", ...fb, limiters.writes, validate({ body: fv.bulkBody }), async (req, res) =>
    res.json({ data: await feedback.bulkUpdate(req.valid.body, req.user, requestMeta(req), context(req)) }),
  );
  router.patch("/feedback/:id", ...fb, limiters.writes, validate({ params: fv.idParams, body: fv.updateBody }), async (req, res) =>
    res.json({ data: await feedback.updateFeedback(req.valid.params.id, req.valid.body, req.user, requestMeta(req), context(req)) }),
  );
  router.delete("/feedback/:id", ...fb, validate({ params: fv.idParams }), async (req, res) => {
    await feedback.deleteFeedback(req.valid.params.id, req.user, requestMeta(req), context(req));
    res.status(204).end();
  });

  const send = [authenticateUser, authorizePermission("notification:send")];
  router.get("/announcements", ...send, validate({ query: paginationQuery }), async (req, res) => page(res)(await announcements.listAnnouncements(req.valid.query)));
  router.post("/announcements/preview", ...send, validate({ body: { audience: announcementBody.audience } }), async (req, res) =>
    res.json({ data: await announcements.previewAudience(req.valid.body.audience) }),
  );
  router.post("/announcements", ...send, limiters.writes, validate({ body: announcementBody }), async (req, res) =>
    res.status(201).json({ data: await announcements.sendAnnouncement(req.valid.body, req.user, requestMeta(req), context(req)) }),
  );
  router.delete("/announcements/:id", ...send, validate({ params: { id: objectId } }), async (req, res) =>
    res.json({ data: await announcements.withdrawAnnouncement(req.valid.params.id, req.user, requestMeta(req), context(req)) }),
  );

  router.get("/settings", authenticateUser, authorizePermission("settings:view"), async (req, res) => {
    res.set("Cache-Control", "no-store");
    res.json({ data: await adminSettings(req.app.locals.config) });
  });
  router.put("/settings", authenticateUser, authorizePermission("system:configure"), limiters.writes, validate({ body: settingsBody }), async (req, res) =>
    res.json({ data: await updateSettings(req.user, req.valid.body, requestMeta(req), context(req)) }),
  );
  return router;
}
