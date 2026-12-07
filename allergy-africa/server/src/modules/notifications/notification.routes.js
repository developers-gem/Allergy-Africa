import { Router } from "express";
import { z } from "zod";
import { authenticateUser } from "../../middleware/auth.js";
import { objectId, validate } from "../../middleware/validate.js";
import { OPTIONAL_NOTIFICATIONS } from "../community/community.constants.js";
import * as service from "./notification.service.js";
import * as push from "./push.service.js";

export const listQuery = {
  unread: z.enum(["true", "false"]).optional().transform((v) => v === "true"),
  page: z.coerce.number().int().min(1).max(1000).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
};
export const readBody = z
  .object({ ids: z.array(objectId).min(1).max(100).optional(), all: z.literal(true).optional() })
  .strict()
  .refine((v) => Boolean(v.ids) !== Boolean(v.all), "Send either ids or all: true");
/** FCM registration tokens are long opaque strings (about 150–250 characters today). */
const pushToken = z.string().trim().min(20).max(4096).regex(/^[A-Za-z0-9_:\-.]+$/, "Invalid push token");
export const pushDeviceBody = z.object({ token: pushToken, platform: z.enum(["android", "ios", "web"]) }).strict();
export const pushDeviceRemoveBody = z.object({ token: pushToken }).strict();
export const preferencesBody = z.object(Object.fromEntries(OPTIONAL_NOTIFICATIONS.map((t) => [t, z.boolean().optional()]))).strict();

/** /notifications: the signed-in user's in-app notifications and their settings. */
export function notificationRoutes() {
  const router = Router();
  router.use(authenticateUser);
  router.get("/", validate({ query: listQuery }), async (req, res) => {
    const { items, meta } = await service.listNotifications(req.user, req.valid.query);
    res.json({ data: items, meta });
  });
  router.get("/unread-count", async (req, res) => res.json({ data: { unread: await service.unreadCount(req.user) } }));
  router.post("/read", validate({ body: readBody }), async (req, res) => res.json({ data: await service.markRead(req.user, req.valid.body) }));
  router.get("/preferences", (req, res) => res.json({ data: service.getPreferences(req.user) }));
  router.put("/preferences", validate({ body: preferencesBody }), async (req, res) => res.json({ data: await service.updatePreferences(req.user, req.valid.body) }));
  // Phones that receive push notifications, tied to the session that registered them.
  router.put("/push-devices", validate({ body: pushDeviceBody }), async (req, res) => res.json({ data: await push.registerDevice(req.user, req.sessionId, req.valid.body) }));
  router.delete("/push-devices", validate({ body: pushDeviceRemoveBody }), async (req, res) => {
    await push.unregisterDevice(req.user, req.valid.body.token);
    res.status(204).end();
  });
  router.delete("/:id", validate({ params: { id: objectId } }), async (req, res) => {
    await service.deleteNotification(req.user, req.valid.params.id);
    res.status(204).end();
  });
  return router;
}
