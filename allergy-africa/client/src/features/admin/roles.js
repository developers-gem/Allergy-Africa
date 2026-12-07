/**
 * Mirrors the server's hierarchy rules (server/src/config/permissions.js) to decide which controls
 * to show. The server enforces the same rules on every request.
 */
export const ROLES = ["user", "vendor", "content_editor", "language_reviewer", "moderator", "admin", "super_admin"];
const RANK = { user: 0, vendor: 0, content_editor: 1, language_reviewer: 1, moderator: 1, admin: 2, super_admin: 3 };

export function canManage(actor, target) {
  if (!actor || !target || actor.id === target.id) return false;
  return actor.role === "super_admin" || RANK[target.role] < RANK[actor.role];
}

export function assignableRoles(actor) {
  if (actor?.role === "super_admin") return ROLES;
  return ROLES.filter((r) => RANK[r] < RANK[actor?.role ?? "user"]);
}
