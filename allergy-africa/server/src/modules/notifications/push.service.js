import { Session } from "../auth/session.model.js";
import { PushDevice } from "./pushDevice.model.js";

export const MAX_PUSH_DEVICES = 10;
let sender = { configured: false, async send() { return { sent: 0, invalidTokens: [] }; } };

/** Set once at start-up (see app.js). Notifications are created in many places without request context. */
export function setPushSender(s) {
  sender = s;
}
export const pushConfigured = () => sender.configured;

export async function registerDevice(user, sessionId, { token, platform }) {
  await PushDevice.findOneAndUpdate(
    { token },
    { $set: { user: user._id, session: sessionId, platform, lastSeenAt: new Date() } },
    { upsert: true, setDefaultsOnInsert: true },
  );
  // Keep the most recently seen devices only.
  const stale = await PushDevice.find({ user: user._id }).sort({ lastSeenAt: -1 }).skip(MAX_PUSH_DEVICES).select("_id").lean();
  if (stale.length) await PushDevice.deleteMany({ _id: { $in: stale.map((d) => d._id) } });
  return { registered: true, pushConfigured: pushConfigured() };
}

export async function unregisterDevice(user, token) {
  await PushDevice.deleteOne({ user: user._id, token });
}

const TITLES = {
  question_answered: "New answer to your question",
  saved_question_answered: "New answer to a question you saved",
  answer_commented: "New comment on your answer",
  answer_liked: "Someone found your answer helpful",
  moderation: "Update about your post",
  report_update: "Update on your report",
  community_standing: "Update about your community account",
};

/**
 * What a push says. Only the post title (already public) or the announcement title goes in it: never
 * allergy-profile or health details, which stay inside the app.
 */
export function renderPush({ type, text = "", question = null, data = {} }) {
  const title = type === "announcement" ? text : (TITLES[type] ?? "Allergy Africa");
  const body = type === "announcement" ? (data?.body ?? "") : text;
  return {
    title: String(title).slice(0, 120),
    body: String(body).slice(0, 240),
    data: { type, questionId: question ? String(question) : null, link: data?.link ?? null },
  };
}

/**
 * Sends a push to every live session's devices of these users. Never throws (a failed push must not
 * fail the action that caused it) and deletes tokens FCM reports as invalid.
 */
export async function pushToUsers(userIds, message, logger) {
  try {
    if (!sender.configured || !userIds.length) return { sent: 0 };
    const devices = await PushDevice.find({ user: { $in: userIds } }).select("token session").lean();
    if (!devices.length) return { sent: 0 };
    const live = new Set(
      (await Session.find({ _id: { $in: devices.map((d) => d.session) }, revokedAt: null, expiresAt: { $gt: new Date() } }).select("_id").lean()).map((s) => String(s._id)),
    );
    const dead = devices.filter((d) => !live.has(String(d.session))).map((d) => d.token);
    const tokens = devices.filter((d) => live.has(String(d.session))).map((d) => d.token);
    const { sent, invalidTokens } = tokens.length ? await sender.send(tokens, message) : { sent: 0, invalidTokens: [] };
    const remove = [...dead, ...invalidTokens];
    if (remove.length) await PushDevice.deleteMany({ token: { $in: remove } });
    return { sent };
  } catch (err) {
    logger?.warn({ err: err.message }, "Push notification failed");
    return { sent: 0 };
  }
}
