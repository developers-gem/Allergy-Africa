import { useQuery } from "@tanstack/react-query";
import { communityAdminApi } from "@/api/services.js";

/** Labels for the community moderation screens (server: community.constants.js, community.moderation.js). */

export const TYPE_LABELS = { question: "Questions", answer: "Answers", comment: "Comments" };
export const TYPE_SINGULAR = { question: "question", answer: "answer", comment: "comment", user: "member" };

export const VIEWS = [
  { key: "pending", label: "Waiting for approval", count: "pending" },
  { key: "safety", label: "Safety flags", count: "safety" },
  { key: "hidden", label: "Removed" },
  { key: "rejected", label: "Not approved" },
];

export const REPORT_ACTIONS = {
  none: "No action",
  content_edited: "Content edited",
  content_hidden: "Content removed",
  safety_flagged: "Flagged as possible misinformation",
  user_warned: "Member warned",
  user_premoderated: "Member's posts pre-moderated",
  user_suspended: "Member suspended from posting",
};

export const STANDING = {
  active: "Active",
  premoderated: "Posts need approval",
  suspended: "Suspended from posting",
};

export const LOG_ACTIONS = {
  "community.post_held": "Post held for review",
  "community.auto_held": "Post held after several reports",
  "community.approved": "Post approved",
  "community.rejected": "Post not approved",
  "community.hidden": "Post removed",
  "community.restored": "Post restored",
  "community.edited": "Post edited by a moderator",
  "community.locked": "Discussion locked",
  "community.unlocked": "Discussion reopened",
  "community.safety_flagged": "Flagged as possible misinformation",
  "community.safety_cleared": "Safety warning cleared",
  "community.report_updated": "Report updated",
  "community.standing_changed": "Member standing changed",
};

export const formatDateTime = (iso) => (iso ? new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }) : "—");

/** Short, human summary of a moderation log entry's details. */
export function describeLogDetails(d) {
  if (!d) return "";
  const parts = [];
  if (d.targetType) parts.push(TYPE_SINGULAR[d.targetType] ?? d.targetType);
  if (d.from && d.to) parts.push(`${d.from} → ${d.to}`);
  if (d.status) parts.push(d.status);
  if (d.until) parts.push(`until ${new Date(d.until).toLocaleDateString()}`);
  if (d.holdReasons?.length) parts.push(d.holdReasons.join(", "));
  if (d.reports) parts.push(`${d.reports} reports`);
  if (d.reason) parts.push(typeof d.reason === "string" ? `“${d.reason}”` : d.reason);
  if (d.note) parts.push(`“${d.note}”`);
  return parts.join(" · ");
}

export const useModerationSummary = () => useQuery({ queryKey: ["admin-community", "summary"], queryFn: communityAdminApi.summary, meta: { private: true } });

/** Where a reported item is reviewed: the post's moderation page, or the member's record. */
export const reportTargetPath = (r) => (r.targetType === "user" ? `/admin/community/members/${r.targetId}` : `/admin/community/posts/${r.targetType}/${r.targetId}`);
