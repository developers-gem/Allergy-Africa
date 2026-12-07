const VENDOR_STAFF = ["vendor:verify", "vendor:verify_claims", "vendor:manage_any"];

/** Sidebar sections. `permission` (one or a list: any grants it) decides visibility only; the server decides access. */
export const ADMIN_NAV = [
  { label: "Overview", items: [{ to: "/admin", label: "Dashboard", end: true }] },
  {
    label: "People",
    items: [
      { to: "/admin/users", label: "Users", permission: "user:manage" },
      { to: "/admin/roles", label: "Roles & permissions", permission: "user:manage" },
    ],
  },
  {
    label: "Food knowledge",
    items: [
      { to: "/admin/content/dishes", label: "Dishes", permission: "content:write" },
      { to: "/admin/content/ingredients", label: "Ingredients", permission: "content:write" },
      { to: "/admin/content/allergens", label: "Allergens", permission: "content:write" },
      { to: "/admin/content/articles", label: "Educational content", permission: "content:write" },
      { to: "/admin/content/cuisines", label: "Cuisines, synonyms, variations", permission: "content:write" },
    ],
  },
  {
    label: "Languages",
    items: [
      { to: "/admin/languages", label: "Languages & translations", permission: "translation:write", end: true },
      { to: "/admin/languages/phrases", label: "Allergy phrases", permission: "translation:write" },
    ],
  },
  {
    label: "Vendors",
    items: [
      { to: "/admin/vendors?queue=all", label: "All vendors", permission: VENDOR_STAFF },
      { to: "/admin/vendors?queue=pending", label: "Verification queue", permission: VENDOR_STAFF },
      { to: "/admin/vendors/reports", label: "Vendor reports", permission: "vendor:verify" },
    ],
  },
  {
    label: "Community",
    items: [
      { to: "/admin/community", label: "Moderation queue", permission: "moderation:manage", end: true },
      { to: "/admin/community/reports", label: "Community reports", permission: "moderation:manage" },
      { to: "/admin/community/members", label: "Members", permission: "moderation:manage" },
      { to: "/admin/community/log", label: "Moderation log", permission: "moderation:manage" },
    ],
  },
  {
    label: "AI",
    items: [
      { to: "/admin/ai/analyses", label: "Analysis history", permission: "ai:view" },
      { to: "/admin/ai", label: "Usage & cost", permission: "ai:view", end: true },
    ],
  },
  {
    label: "Operations",
    items: [
      { to: "/admin/reports", label: "All reports", permission: ["moderation:manage", "vendor:verify"] },
      { to: "/admin/feedback", label: "User feedback", permission: "feedback:manage" },
      { to: "/admin/announcements", label: "Notifications", permission: "notification:send" },
      { to: "/admin/audit", label: "Audit log", permission: "audit:view" },
      { to: "/admin/settings", label: "Platform settings", permission: "settings:view" },
    ],
  },
];

/** Permissions that open the admin area at all. */
export const ADMIN_PERMISSIONS = [
  "user:manage",
  "content:write",
  "translation:write",
  ...VENDOR_STAFF,
  "moderation:manage",
  "ai:view",
  "audit:view",
  "feedback:manage",
  "notification:send",
  "settings:view",
];
