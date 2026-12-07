import { z } from "zod";
import { paginationQuery } from "../../lib/pagination.js";
import { objectId } from "../../middleware/validate.js";
import { LIMITS, SAVED_TYPES, SEVERITIES } from "./personal.constants.js";

const slug = z.string().trim().toLowerCase().regex(/^[a-z0-9-]{1,60}$/, "Invalid allergen");
const noLinks = (max, message) =>
  z
    .string()
    .trim()
    .max(max, message)
    .refine((v) => !/\bhttps?:\/\/|\bwww\./i.test(v), "Links aren't allowed here");

export const allergyProfileBody = z
  .object({
    entries: z
      .array(
        z
          .object({
            allergen: slug,
            severity: z.enum(SEVERITIES).default("not_specified"),
            reactionNotes: noLinks(LIMITS.reactionNotes, `Keep reaction notes under ${LIMITS.reactionNotes} characters`).default(""),
          })
          .strict(),
      )
      .max(LIMITS.profileEntries),
    emergencyNotes: noLinks(LIMITS.emergencyNotes, `Keep emergency notes under ${LIMITS.emergencyNotes} characters`).default(""),
    carriesAdrenaline: z.boolean().nullable().default(null),
    // true: agree to store health details; false: withdraw (removes them); omitted: unchanged.
    healthDetailsConsent: z.boolean().optional(),
  })
  .strict();

export const savedParams = { type: z.enum(SAVED_TYPES), id: objectId };
export const savedListQuery = { type: z.enum(SAVED_TYPES), ...paginationQuery };
export const savedIdsQuery = { type: z.enum(SAVED_TYPES) };
export const adminPersonalDataBody = z.object({ reason: z.string().trim().min(5, "Give a reason (at least 5 characters). It is recorded in the audit log.").max(LIMITS.adminReason) }).strict();
