import { EXPORT_MAX_ROWS } from "../../lib/csv.js";
import { rangeCondition, resolveRange } from "../../lib/dateRange.js";
import { paginate } from "../../lib/pagination.js";
import { escapeRegex } from "../../lib/text.js";
import { toAuthor } from "../users/user.model.js";
import { AuditLog } from "./audit.model.js";

function auditFilter({ action, prefix, user, from, to }) {
  const filter = {};
  if (action) filter.action = action;
  else if (prefix) filter.action = { $regex: `^${escapeRegex(prefix)}` };
  if (user) filter.$or = [{ actor: user }, { target: user }];
  const created = rangeCondition(resolveRange({ from, to }));
  if (created) filter.createdAt = created;
  return filter;
}

const populate = [
  { path: "actor", select: "displayName avatar" },
  { path: "target", select: "displayName avatar" },
];

const toDto = (e, { ip = false } = {}) => ({
  id: String(e._id),
  action: e.action,
  actor: toAuthor(e.actor),
  target: toAuthor(e.target),
  details: e.details ?? null,
  ...(ip ? { ip: e.ip ?? null } : {}),
  createdAt: e.createdAt,
});

export async function listAuditLogs({ page, limit, ...query }) {
  const result = await paginate(AuditLog, auditFilter(query), { page, limit, sort: { createdAt: -1, _id: -1 }, populate });
  return { ...result, items: result.items.map((e) => toDto(e)) };
}

/** The export includes IP addresses (for security investigations); the on-screen list does not. */
export async function auditForExport(query) {
  const rows = await AuditLog.find(auditFilter(query)).sort({ createdAt: -1, _id: -1 }).limit(EXPORT_MAX_ROWS + 1).populate(populate).lean();
  return rows.map((e) => toDto(e, { ip: true }));
}

export async function auditActions() {
  return (await AuditLog.distinct("action")).sort();
}
