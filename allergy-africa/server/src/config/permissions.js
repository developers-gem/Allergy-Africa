/**
 * Role → permission matrix (docs/PHASE-1-AUDIT-AND-ARCHITECTURE.md §10.3).
 * Routes check permissions, never role names. Ownership is checked in services.
 */
export const ROLES = Object.freeze([
  "user",
  "vendor",
  "content_editor",
  "language_reviewer",
  "moderator",
  "admin",
  "super_admin",
]);

const USER = [
  "profile:manage_own",
  "community:post",
  "vendor:create_listing", // parity with the prototype: any signed-in user may list a vendor
];

// translation:write  add and edit translations and allergy phrases (edits send them back for review)
// translation:verify review translations, only in languages the reviewer is assigned to (Language.reviewers)
// language:manage    add and edit languages and dialects, assign reviewers, delete translations
// vendor:verify         approve/reject/suspend vendor listings, verify business identity, handle reports
// vendor:verify_claims  verify vendors' dish ingredient and allergen statements (food-knowledge staff)
// vendor:manage_any     edit any listing and manage featured vendors
const MATRIX = {
  user: USER,
  language_reviewer: [...USER, "translation:write", "translation:verify"],
  vendor: [...USER, "vendor:manage_own"],
  // content:write create/edit food knowledge; content:publish publish/archive it;
  // content:verify record expert verification; content:delete permanently delete records.
  content_editor: [...USER, "content:write", "content:publish", "content:verify", "translation:write", "translation:verify", "vendor:verify_claims"],
  moderator: [...USER, "moderation:manage", "vendor:verify", "feedback:manage"],
  admin: [
    ...USER,
    "vendor:manage_own",
    "vendor:manage_any",
    "content:write",
    "content:publish",
    "content:verify",
    "content:delete",
    "translation:write",
    "translation:verify",
    "language:manage",
    "moderation:manage",
    "vendor:verify",
    "vendor:verify_claims",
    "ai:view",
    "analytics:view",
    "audit:view",
    "user:manage",
    "user:assign_role",
    "feedback:manage",
    "notification:send",
    "settings:view",
    "ai:manage",
  ],
};
MATRIX.super_admin = [...MATRIX.admin, "user:assign_privileged_role", "system:configure", "user:delete"];

export const PERMISSIONS = Object.freeze(
  Object.fromEntries(Object.entries(MATRIX).map(([role, perms]) => [role, Object.freeze([...new Set(perms)])])),
);

/** Seniority used for user management: an actor may only manage users ranked strictly below them. */
export const ROLE_RANK = Object.freeze({ user: 0, vendor: 0, content_editor: 1, language_reviewer: 1, moderator: 1, admin: 2, super_admin: 3 });
export const PRIVILEGED_ROLES = Object.freeze(["admin", "super_admin"]);
export const STAFF_ROLES = Object.freeze(["content_editor", "language_reviewer", "moderator", "admin", "super_admin"]);

export function hasPermission(role, permission) {
  return Boolean(role && PERMISSIONS[role]?.includes(permission));
}
