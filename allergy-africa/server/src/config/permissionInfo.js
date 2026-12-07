/**
 * Plain-language descriptions of roles and permissions, shown in Administration → Roles & permissions.
 * The matrix itself lives in permissions.js and changes only through a reviewed code change.
 */
export const ROLE_INFO = Object.freeze({
  user: { label: "Member", description: "Uses the site: checks dishes, keeps an allergy profile, saves items, joins the community, can list a business." },
  vendor: { label: "Vendor", description: "A member who manages their own business listings." },
  content_editor: { label: "Content editor", description: "Writes and reviews food knowledge (dishes, ingredients, allergens, articles) and translations; checks vendors' dish statements." },
  language_reviewer: { label: "Language reviewer", description: "Adds translations and reviews them in the languages they are assigned to." },
  moderator: { label: "Moderator", description: "Moderates the community and vendor listings, handles reports and user feedback." },
  admin: { label: "Administrator", description: "Runs the platform: users below admin, all content, vendors, community, AI reports, audit log, announcements." },
  super_admin: { label: "Super administrator", description: "Everything, including administrator accounts, deleting accounts and platform-wide settings." },
});

export const PERMISSION_INFO = Object.freeze({
  "profile:manage_own": { group: "Account", label: "Manage own profile, allergy profile and saved items" },
  "community:post": { group: "Community", label: "Ask, answer and comment in the community" },
  "vendor:create_listing": { group: "Vendors", label: "Register a business listing" },
  "vendor:manage_own": { group: "Vendors", label: "Manage own business listings" },
  "vendor:manage_any": { group: "Vendors", label: "Edit any listing and manage featured vendors" },
  "vendor:verify": { group: "Vendors", label: "Approve, reject and suspend listings; verify business identity; handle vendor reports" },
  "vendor:verify_claims": { group: "Vendors", label: "Check vendors' dish ingredient and allergen statements" },
  "content:write": { group: "Food knowledge", label: "Create and edit dishes, ingredients, allergens and articles" },
  "content:publish": { group: "Food knowledge", label: "Publish, unpublish and archive food knowledge" },
  "content:verify": { group: "Food knowledge", label: "Record expert verification" },
  "content:delete": { group: "Food knowledge", label: "Permanently delete food-knowledge records" },
  "translation:write": { group: "Languages", label: "Add and edit translations and allergy phrases" },
  "translation:verify": { group: "Languages", label: "Review translations in assigned languages" },
  "language:manage": { group: "Languages", label: "Manage languages, dialects and reviewers; delete translations" },
  "moderation:manage": { group: "Community", label: "Moderate posts, reports and members' community standing" },
  "feedback:manage": { group: "Operations", label: "Read and handle user feedback" },
  "notification:send": { group: "Operations", label: "Send announcements to members" },
  "ai:view": { group: "AI", label: "View AI analyses, usage, cost and feedback" },
  "ai:manage": { group: "AI", label: "Delete AI analyses" },
  "analytics:view": { group: "Operations", label: "View the dashboard and date-based reports" },
  "audit:view": { group: "Operations", label: "View the audit log" },
  "settings:view": { group: "Operations", label: "View platform settings" },
  "user:manage": { group: "Users", label: "Create, suspend, restore and sign out users ranked below you; view personal data with a reason" },
  "user:assign_role": { group: "Users", label: "Change the roles of users ranked below you" },
  "user:assign_privileged_role": { group: "Users", label: "Grant and remove administrator roles" },
  "user:delete": { group: "Users", label: "Permanently delete accounts and their personal data" },
  "system:configure": { group: "Operations", label: "Change platform-wide settings" },
});
