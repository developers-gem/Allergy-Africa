import { ApiError } from "../../lib/ApiError.js";
import { paginate } from "../../lib/pagination.js";
import { audit } from "../audit/audit.model.js";
import { toAuthor, User } from "../users/user.model.js";
import { Announcement } from "./announcement.model.js";
import { Notification } from "./notification.model.js";
import { pushToUsers, renderPush } from "./push.service.js";

const TTL_MS = 180 * 24 * 60 * 60 * 1000;
const BATCH = 1000;

/** Active accounts in the audience that haven't muted announcements. */
function audienceFilter({ type, roles = [], users = [] }) {
  const filter = { status: "active", mutedNotifications: { $ne: "announcement" } };
  if (type === "roles") filter.role = { $in: roles };
  if (type === "users") filter._id = { $in: users };
  return filter;
}

export async function previewAudience(audience) {
  return { recipients: await User.countDocuments(audienceFilter(audience)) };
}

/** Sends the announcement as in-app notifications, in batches, and records it. */
export async function sendAnnouncement({ title, body = "", link = "", audience }, actor, meta, ctx) {
  if (audience.type === "roles" && !audience.roles?.length) throw ApiError.validation([{ location: "body", path: "audience.roles", message: "Choose at least one role" }]);
  if (audience.type === "users" && !audience.users?.length) throw ApiError.validation([{ location: "body", path: "audience.users", message: "Choose at least one member" }]);
  const doc = await Announcement.create({ title, body, link, audience, sentBy: actor._id });
  const expiresAt = new Date(Date.now() + TTL_MS);
  const data = { announcement: String(doc._id), body, link: link || null };
  let recipients = 0;
  let batch = [];
  const flush = async () => {
    if (!batch.length) return;
    await Notification.insertMany(batch, { ordered: false });
    void pushToUsers(batch.map((n) => n.user), renderPush({ type: "announcement", text: title, data }), ctx.logger);
    recipients += batch.length;
    batch = [];
  };
  for await (const u of User.find(audienceFilter(audience)).select("_id").lean().cursor()) {
    batch.push({ user: u._id, type: "announcement", actor: null, text: title, data, expiresAt });
    if (batch.length >= BATCH) await flush();
  }
  await flush();
  await Announcement.updateOne({ _id: doc._id }, { recipients });
  await audit("notification.announcement_sent", { actor: actor._id, ip: meta.ip, details: { id: String(doc._id), title, audience: { type: audience.type, roles: audience.roles, users: audience.users?.length }, recipients } }, ctx.logger);
  return getAnnouncement(doc._id);
}

function toDto(a) {
  return {
    id: String(a._id),
    title: a.title,
    body: a.body,
    link: a.link || null,
    audience: { type: a.audience.type, roles: a.audience.roles ?? [], users: (a.audience.users ?? []).map((u) => (u?.displayName ? toAuthor(u) : { id: String(u) })) },
    recipients: a.recipients,
    sentBy: toAuthor(a.sentBy),
    withdrawnAt: a.withdrawnAt,
    withdrawnBy: a.withdrawnBy ? toAuthor(a.withdrawnBy) : null,
    createdAt: a.createdAt,
  };
}

const populate = [
  { path: "sentBy", select: "displayName avatar" },
  { path: "withdrawnBy", select: "displayName avatar" },
  { path: "audience.users", select: "displayName avatar" },
];

export async function getAnnouncement(id) {
  const a = await Announcement.findById(id).populate(populate).lean();
  if (!a) throw ApiError.notFound("Announcement");
  return toDto(a);
}

export async function listAnnouncements({ page, limit }) {
  const { items, meta } = await paginate(Announcement, {}, { page, limit, sort: { createdAt: -1 }, populate });
  return { items: items.map(toDto), meta };
}

/** Removes the announcement from every inbox that still has it. The record is kept, marked withdrawn. */
export async function withdrawAnnouncement(id, actor, meta, ctx) {
  const a = await Announcement.findById(id).lean();
  if (!a) throw ApiError.notFound("Announcement");
  if (a.withdrawnAt) throw ApiError.conflict("This announcement was already withdrawn.", "ALREADY_WITHDRAWN");
  const { deletedCount } = await Notification.deleteMany({ type: "announcement", "data.announcement": String(id) });
  await Announcement.updateOne({ _id: id }, { withdrawnAt: new Date(), withdrawnBy: actor._id });
  await audit("notification.announcement_withdrawn", { actor: actor._id, ip: meta.ip, details: { id: String(id), title: a.title, removed: deletedCount } }, ctx.logger);
  return getAnnouncement(id);
}
