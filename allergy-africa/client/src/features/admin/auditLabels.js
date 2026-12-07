/** Plain-language names for audit actions. Unknown actions are shown by their code. */
export const AUDIT_ACTIONS = {
  "auth.register": "Registered",
  "auth.login": "Signed in",
  "auth.locked": "Locked after failed sign-ins",
  "auth.logout_all": "Signed out everywhere",
  "auth.refresh_reuse": "Session ended: refresh token reused",
  "auth.email_verified": "Confirmed email",
  "auth.password_reset_requested": "Requested password reset",
  "auth.password_reset": "Reset password",
  "user.password_changed": "Changed password",
  "user.email_change_requested": "Requested email change",
  "user.email_changed": "Changed email",
  "user.deactivated": "Deactivated account",
  "user.session_revoked": "Signed out a device",
  "user.sessions_revoked": "Signed out other devices",
  "user.allergy_profile_deleted": "Deleted allergy profile",
  "user.health_details_withdrawn": "Withdrew consent for health details",
  "admin.personal_data_viewed": "Personal data viewed",
  "admin.role_changed": "Role changed",
  "admin.status_changed": "Status changed",
  "admin.sessions_revoked": "Signed out by an admin",
  "admin.user_created": "Account created by staff",
  "admin.invite_resent": "Invitation sent again",
  "admin.user_deleted": "Account deleted",
  "admin.users_bulk_action": "Bulk action on accounts",
  "admin.data_exported": "Data exported (CSV)",
  "admin.ai_analysis_viewed": "AI analysis opened",
  "admin.ai_analysis_deleted": "AI analysis deleted",
  "platform.settings_updated": "Platform settings changed",
  "notification.announcement_sent": "Announcement sent",
  "notification.announcement_withdrawn": "Announcement withdrawn",
  "feedback.updated": "Feedback updated",
  "feedback.bulk_updated": "Feedback updated in bulk",
  "feedback.deleted": "Feedback deleted",
  "cli.role_changed": "Role set from the command line",
};

export const AUDIT_FAMILIES = {
  "auth.": "Sign-in and security",
  "user.": "Account owner actions",
  "admin.": "Administrator actions",
  "platform.": "Platform settings",
  "notification.": "Announcements",
  "feedback.": "User feedback",
  "content.": "Food knowledge",
  "language.": "Languages and translations",
  "vendor.": "Vendors",
  "community.": "Community moderation",
  "cli.": "Command line",
};

export function describeAuditDetails(d) {
  if (!d) return null;
  if (d.changes) return Object.entries(d.changes).map(([k, v]) => `${k}: ${JSON.stringify(v.from)} → ${JSON.stringify(v.to)}`).join("; ");
  if (d.dataset) return `${d.dataset}: ${d.rows} rows${d.truncated ? " (limit reached)" : ""}${d.filters && Object.keys(d.filters).length ? ` · filters ${Object.entries(d.filters).map(([k, v]) => `${k}=${v}`).join(", ")}` : ""}`;
  if (d.action && d.requested !== undefined) return `${d.action}: ${d.succeeded} of ${d.requested}${d.reason ? ` (${d.reason})` : ""}`;
  if (d.from !== undefined && d.to !== undefined) return `${d.from} → ${d.to}${d.reason ? ` (${d.reason})` : ""}`;
  if (d.title) return `“${d.title}”${d.recipients !== undefined ? ` to ${d.recipients}` : ""}${d.removed !== undefined ? `, removed from ${d.removed} inboxes` : ""}`;
  if (d.to) return `→ ${d.to}`;
  if (d.count !== undefined) return `${d.count} session(s)`;
  if (d.reason) return `Reason: ${d.reason}`;
  if (d.role) return `Role: ${d.role}`;
  return null;
}
