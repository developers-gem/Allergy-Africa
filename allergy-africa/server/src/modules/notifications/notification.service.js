import { ApiError } from "../../lib/ApiError.js";
import { OPTIONAL_NOTIFICATIONS } from "../community/community.constants.js";
import { toAuthor, User } from "../users/user.model.js";
import { Notification } from "./notification.model.js";
import { pushToUsers, renderPush } from "./push.service.js";

const TTL_MS = 180 * 24 * 60 * 60 * 1000;

/**
 * Creates a notification. Never notifies people about their own actions, respects the recipient's
 * muted types, and never throws: a failed notification must not fail the request that caused it.
 */
export async function notify({ user, type, actor = null, question = null, answer = null, comment = null, text = "", data }, logger) {
  try {
    if (!user || (actor && String(actor) === String(user))) return;
    if (OPTIONAL_NOTIFICATIONS.includes(type)) {
      const recipient = await User.findById(user).select("mutedNotifications status").lean();
      if (!recipient || recipient.status !== "active" || recipient.mutedNotifications?.includes(type)) return;
    }
    await Notification.create({ user, type, actor, question, answer, comment, text: String(text).slice(0, 300), data, expiresAt: new Date(Date.now() + TTL_MS) });
    // Also to the member's phones, if push is configured. Not awaited: the request doesn't wait for FCM.
    void pushToUsers([user], renderPush({ type, text, question, data }), logger);
  } catch (err) {
    logger?.warn({ err: err.message, type }, "Could not create notification");
  }
}

/** Likes are collapsed: one unread "liked" notification per answer, with a running count. */
export async function notifyLike({ user, actor, question, answer, text }, logger) {
  try {
    if (!user || String(actor) === String(user)) return;
    const recipient = await User.findById(user).select("mutedNotifications status").lean();
    if (!recipient || recipient.status !== "active" || recipient.mutedNotifications?.includes("answer_liked")) return;
    await Notification.findOneAndUpdate(
      { user, type: "answer_liked", answer, readAt: null },
      { $set: { actor, question, text: String(text).slice(0, 300), expiresAt: new Date(Date.now() + TTL_MS) }, $inc: { "data.count": 1 } },
      { upsert: true, setDefaultsOnInsert: true },
    );
  } catch (err) {
    logger?.warn({ err: err.message }, "Could not create like notification");
  }
}

function toDto(n) {
  return {
    id: String(n._id),
    type: n.type,
    actor: toAuthor(n.actor),
    questionId: n.question ? String(n.question) : null,
    answerId: n.answer ? String(n.answer) : null,
    commentId: n.comment ? String(n.comment) : null,
    text: n.text,
    data: n.data ?? {},
    read: Boolean(n.readAt),
    createdAt: n.createdAt,
    updatedAt: n.updatedAt,
  };
}

export async function listNotifications(user, { unread, page, limit }) {
  const filter = { user: user._id, ...(unread ? { readAt: null } : {}) };
  const [items, total, unreadCount] = await Promise.all([
    Notification.find(filter).sort({ updatedAt: -1, _id: -1 }).skip((page - 1) * limit).limit(limit).populate("actor", "displayName avatar").lean(),
    Notification.countDocuments(filter),
    Notification.countDocuments({ user: user._id, readAt: null }),
  ]);
  return { items: items.map(toDto), meta: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)), unread: unreadCount } };
}

export const unreadCount = (user) => Notification.countDocuments({ user: user._id, readAt: null });

export async function markRead(user, { ids, all }) {
  const filter = { user: user._id, readAt: null, ...(all ? {} : { _id: { $in: ids ?? [] } }) };
  const { modifiedCount } = await Notification.updateMany(filter, { readAt: new Date() });
  return { marked: modifiedCount, unread: await unreadCount(user) };
}

export async function deleteNotification(user, id) {
  const { deletedCount } = await Notification.deleteOne({ _id: id, user: user._id });
  if (!deletedCount) throw ApiError.notFound("Notification");
}

export function getPreferences(user) {
  const muted = new Set(user.mutedNotifications ?? []);
  return Object.fromEntries(OPTIONAL_NOTIFICATIONS.map((t) => [t, !muted.has(t)]));
}

export async function updatePreferences(user, prefs) {
  const muted = OPTIONAL_NOTIFICATIONS.filter((t) => (prefs[t] ?? !(user.mutedNotifications ?? []).includes(t)) === false);
  const updated = await User.findByIdAndUpdate(user._id, { mutedNotifications: muted }, { new: true }).lean();
  return getPreferences(updated);
}
