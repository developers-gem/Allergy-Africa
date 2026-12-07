import { Router } from "express";
import { z } from "zod";
import { ROLES } from "../../config/permissions.js";
import { ROLE_INFO } from "../../config/permissionInfo.js";
import { sendCsv } from "../../lib/csv.js";
import { dateRangeQuery } from "../../lib/dateRange.js";
import { paginationQuery } from "../../lib/pagination.js";
import { authenticateUser, authorizePermission, authorizeRole } from "../../middleware/auth.js";
import { objectId, validate } from "../../middleware/validate.js";
import { auditActions, auditForExport, listAuditLogs } from "../audit/audit.service.js";
import { context, requestMeta } from "../auth/auth.controller.js";
import { email } from "../auth/auth.validation.js";
import { USER_STATUSES } from "../users/user.model.js";
import { adminPersonalDataBody } from "../personal/personal.validation.js";
import * as admin from "./admin.service.js";

const idParams = { id: objectId };
const userFilters = {
  ...dateRangeQuery(),
  q: z.string().trim().max(100).optional(),
  role: z.enum(ROLES).optional(),
  status: z.enum(USER_STATUSES).optional(),
  verified: z.enum(["true", "false"]).optional(),
  sort: z.enum(admin.USER_SORTS).optional(),
};
const auditFilters = {
  ...dateRangeQuery(),
  action: z.string().trim().max(60).optional(),
  // "admin." matches every admin action; an exact action name matches only that one.
  prefix: z.string().trim().regex(/^[a-z_]+\.$/).max(30).optional(),
  user: objectId.optional(),
};
const createUserBody = {
  email,
  displayName: z.string().trim().min(2).max(60),
  role: z.enum(ROLES).default("user"),
  preferredLanguage: z.string().trim().max(15).default("en"),
};
const bulkBody = {
  ids: z.array(objectId).min(1).max(100),
  action: z.enum(admin.USER_BULK_ACTIONS),
  reason: z.string().trim().max(500).optional(),
};
const deleteBody = {
  confirmEmail: z.string().trim().max(254),
  reason: z.string().trim().min(5, "Give a reason (at least 5 characters)").max(500),
};

const USER_COLUMNS = [
  { key: "id", label: "ID" },
  { key: "displayName", label: "Name" },
  { key: "email", label: "Email" },
  { key: "role", label: "Role", value: (u) => ROLE_INFO[u.role]?.label ?? u.role },
  { key: "status", label: "Status" },
  { key: "emailVerified", label: "Email confirmed", value: (u) => (u.emailVerified ? "yes" : "no") },
  { key: "country", label: "Country" },
  { key: "createdAt", label: "Joined" },
  { key: "lastLoginAt", label: "Last sign-in" },
];
const AUDIT_COLUMNS = [
  { key: "createdAt", label: "Time" },
  { key: "action", label: "Action" },
  { key: "actor", label: "By", value: (e) => e.actor?.displayName ?? "" },
  { key: "actorId", label: "By (ID)", value: (e) => e.actor?.id ?? "" },
  { key: "target", label: "Account", value: (e) => e.target?.displayName ?? "" },
  { key: "targetId", label: "Account (ID)", value: (e) => e.target?.id ?? "" },
  { key: "ip", label: "IP address" },
  { key: "details", label: "Details" },
];

/** /api/v1/admin: administrators only. Every route checks role and permission on the server. */
export function adminRoutes({ limiters }) {
  const router = Router();
  router.use(authenticateUser, authorizeRole("admin", "super_admin"));
  const manage = authorizePermission("user:manage");

  router.get("/users", manage, validate({ query: { ...paginationQuery, ...userFilters } }), async (req, res) => {
    const { items, meta } = await admin.listUsers(req.valid.query);
    res.json({ data: items, meta });
  });
  router.get("/users/export.csv", manage, validate({ query: userFilters }), async (req, res) =>
    sendCsv(req, res, { dataset: "users", columns: USER_COLUMNS, rows: await admin.usersForExport(req.valid.query), filters: req.valid.query }),
  );
  router.post("/users", manage, limiters.writes, validate({ body: createUserBody }), async (req, res) =>
    res.status(201).json({ data: await admin.createUser(req.user, req.valid.body, requestMeta(req), context(req)) }),
  );
  router.post("/users/bulk", manage, limiters.writes, validate({ body: bulkBody }), async (req, res) =>
    res.json({ data: await admin.bulkUsers(req.user, req.valid.body, requestMeta(req), context(req)) }),
  );
  router.get("/roles", manage, async (req, res) => res.json({ data: await admin.rolesOverview(req.user) }));
  router.get("/users/:id", manage, validate({ params: idParams }), async (req, res) => res.json({ data: await admin.getUser(req.valid.params.id) }));
  router.patch("/users/:id/role", authorizePermission("user:assign_role"), limiters.writes, validate({ params: idParams, body: { role: z.enum(ROLES) } }), async (req, res) =>
    res.json({ data: await admin.changeRole(req.user, req.valid.params.id, req.valid.body.role, requestMeta(req), context(req)) }),
  );
  router.patch(
    "/users/:id/status",
    manage,
    limiters.writes,
    validate({ params: idParams, body: { status: z.enum(["active", "suspended"]), reason: z.string().trim().max(500).optional() } }),
    async (req, res) => res.json({ data: await admin.changeStatus(req.user, req.valid.params.id, req.valid.body, requestMeta(req), context(req)) }),
  );
  router.post("/users/:id/revoke-sessions", manage, limiters.writes, validate({ params: idParams }), async (req, res) =>
    res.json({ data: { revoked: await admin.revokeUserSessions(req.user, req.valid.params.id, requestMeta(req), context(req)) } }),
  );
  router.post("/users/:id/resend-invite", manage, limiters.writes, validate({ params: idParams }), async (req, res) => {
    await admin.resendInvite(req.user, req.valid.params.id, requestMeta(req), context(req));
    res.json({ data: { sent: true } });
  });
  router.delete("/users/:id", authorizePermission("user:delete"), limiters.writes, validate({ params: idParams, body: deleteBody }), async (req, res) =>
    res.json({ data: await admin.deleteUser(req.user, req.valid.params.id, req.valid.body, requestMeta(req), context(req)) }),
  );

  router.post("/users/:id/personal-data", manage, limiters.writes, validate({ params: idParams, body: adminPersonalDataBody }), async (req, res) => {
    res.set("Cache-Control", "no-store");
    res.json({ data: await admin.viewPersonalData(req.user, req.valid.params.id, req.valid.body, requestMeta(req), context(req)) });
  });

  router.get("/audit-logs", authorizePermission("audit:view"), validate({ query: { ...paginationQuery, ...auditFilters } }), async (req, res) => {
    const { items, meta } = await listAuditLogs(req.valid.query);
    res.json({ data: items, meta });
  });
  router.get("/audit-logs/actions", authorizePermission("audit:view"), async (_req, res) => res.json({ data: await auditActions() }));
  router.get("/audit-logs/export.csv", authorizePermission("audit:view"), validate({ query: auditFilters }), async (req, res) =>
    sendCsv(req, res, { dataset: "audit-log", columns: AUDIT_COLUMNS, rows: await auditForExport(req.valid.query), filters: req.valid.query }),
  );
  return router;
}
