import { randomBytes } from "node:crypto";
import { ApiError } from "../../lib/ApiError.js";
import { AiAnalysis, AiUsageLog } from "../ai/ai.model.js";
import { UserToken } from "../auth/userToken.model.js";
import { SavedQuestion } from "../community/community.model.js";
import { SiteFeedback } from "../feedback/feedback.model.js";
import { Language } from "../languages/language.model.js";
import { Notification } from "../notifications/notification.model.js";
import { PushDevice } from "../notifications/pushDevice.model.js";
import { AllergyProfile } from "../personal/allergyProfile.model.js";
import { SavedItem } from "../personal/savedItem.model.js";
import { Vendor } from "../vendors/vendor.model.js";
import { User } from "./user.model.js";

/**
 * Permanently erases a user's personal data and anonymises their user record.
 * Refuses if the account is the last active super administrator or still owns vendor listings.
 */
export async function eraseUserAccount(target, { reason, sessionReason, passwordHash, revokeAllSessions, vendorConflictMessage, ctx }) {
  if (target.status === "deleted") {
    throw ApiError.conflict("This account has already been deleted.", "ACCOUNT_DELETED");
  }
  if (target.role === "super_admin" && (await User.countDocuments({ role: "super_admin", status: "active" })) <= 1) {
    throw ApiError.conflict("You are the only active super administrator. Promote someone else first.", "LAST_SUPER_ADMIN");
  }
  const listings = await Vendor.countDocuments({ owner: target._id });
  if (listings) {
    throw ApiError.conflict(vendorConflictMessage(listings), "USER_OWNS_VENDORS");
  }

  if (target.avatar?.key && ctx.storage && target.avatar.driver === ctx.storage.driver) {
    await ctx.storage.remove(target.avatar.key).catch((err) => ctx.logger?.warn({ err: err.message }, "Could not delete avatar"));
  }

  const uid = target._id;
  const [analyses] = await Promise.all([
    AiAnalysis.deleteMany({ user: uid }).then((r) => r.deletedCount),
    AiUsageLog.updateMany({ user: uid }, { user: null }),
    AllergyProfile.deleteMany({ user: uid }),
    SavedItem.deleteMany({ user: uid }),
    SavedQuestion.deleteMany({ user: uid }),
    Notification.deleteMany({ user: uid }),
    PushDevice.deleteMany({ user: uid }),
    UserToken.deleteMany({ user: uid }),
    SiteFeedback.updateMany({ user: uid }, { user: null }),
    Language.updateMany({ "reviewers.user": uid }, { $pull: { reviewers: { user: uid } } }),
  ]);

  await User.updateOne(
    { _id: uid },
    {
      $set: {
        email: `deleted-${uid}@deleted.invalid`,
        displayName: "Deleted member",
        passwordHash: passwordHash ?? randomBytes(32).toString("base64url"),
        status: "deleted",
        statusReason: reason,
        statusChangedAt: new Date(),
        deletedAt: new Date(),
        role: "user",
        bio: "",
        region: "",
        country: null,
        avatar: null,
        allergenProfile: [],
        mutedNotifications: [],
        emailVerifiedAt: null,
      },
      $inc: { tokenVersion: 1 },
    },
  );

  await revokeAllSessions(uid, sessionReason);
  return { analyses };
}
