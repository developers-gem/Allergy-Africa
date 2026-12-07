import { requireOpen } from "../platform/settings.service.js";
import { hasPermission } from "../../config/permissions.js";
import { ApiError } from "../../lib/ApiError.js";
import { communityStanding } from "../users/user.model.js";
import { HOLD_REASONS } from "./community.constants.js";
import { screenText } from "./community.screen.js";

/** Community moderators: anyone with moderation:manage (moderators, admins, super admins). */
export const isModerator = (user) => hasPermission(user?.role, "moderation:manage");

export const authorId = (post) => String(post?.author?._id ?? post?.author ?? "");
export const isOwner = (post, user) => Boolean(user) && authorId(post) === String(user._id);

const formatDate = (d) => new Date(d).toISOString().slice(0, 10);

/** Throws unless the user may create community content (posts, comments, likes, AI requests). */
export async function assertCanParticipate(user, { posting = false } = {}) {
  if (!user) throw ApiError.unauthorized();
  const standing = communityStanding(user);
  if (standing.status === "suspended") {
    const when = standing.until ? ` until ${formatDate(standing.until)}` : "";
    throw new ApiError(403, "COMMUNITY_SUSPENDED", `A moderator has suspended you from posting in the community${when}.${standing.reason ? ` Reason: ${standing.reason}` : ""}`);
  }
  // A platform-wide pause (Administration → Settings) stops new posts and edits; moderators keep working.
  if (posting) await requireOpen("communityPostingOpen", { bypass: isModerator(user) });
}

/** Whether the viewer may see a post in its current status. */
export function canSee(post, user) {
  if (!post || post.status === "deleted") return false;
  if (post.status === "published") return true;
  return isOwner(post, user) || isModerator(user);
}

/** Mongo filter for posts the viewer may see (published, plus their own and, for moderators, held ones). */
export function visibleFilter(user) {
  if (isModerator(user)) return { status: { $ne: "deleted" } };
  if (!user) return { status: "published" };
  return { $or: [{ status: "published" }, { author: user._id, status: { $in: ["pending", "rejected", "hidden"] } }] };
}

/**
 * Screens new or edited text and decides whether it is published or held for approval.
 * Moderators' posts are never held (their text is still screened, so flags are shown).
 */
export function initialState(user, texts, { extraHold = [] } = {}) {
  const { flags, hold } = screenText(...texts);
  const reasons = isModerator(user) ? [] : [...hold, ...extraHold];
  if (!isModerator(user) && communityStanding(user).status === "premoderated") reasons.push("premoderated");
  const holdReasons = [...new Set(reasons)].filter((r) => HOLD_REASONS.includes(r));
  return {
    status: holdReasons.length ? "pending" : "published",
    screening: { flags, checkedAt: new Date() },
    holdReasons,
  };
}
