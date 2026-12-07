import { z } from "zod";
import { WORLD_COUNTRY_CODES } from "../../config/countries.js";
import { objectId } from "../../middleware/validate.js";
import { currentPassword, email, newPassword } from "../auth/auth.validation.js";

const slug = z.string().trim().toLowerCase().regex(/^[a-z0-9-]{1,40}$/, "Invalid allergen");

export const updateProfileBody = z
  .object({
    displayName: z.string().trim().min(2, "Display name must be at least 2 characters").max(60).optional(),
    preferredLanguage: z.string().trim().min(2).max(15).optional(),
    allergenProfile: z.array(slug).max(20).optional(),
    country: z
      .string()
      .trim()
      .toUpperCase()
      .refine((c) => WORLD_COUNTRY_CODES.has(c), "Choose a country from the list")
      .nullable()
      .optional(),
    region: z
      .string()
      .trim()
      .max(80, "Keep the region under 80 characters")
      .refine((v) => !/\bhttps?:\/\/|\bwww\./i.test(v), "Links aren't allowed here")
      .optional(),
    bio: z
      .string()
      .trim()
      .max(300, "Keep your bio under 300 characters")
      .refine((v) => !/\bhttps?:\/\/|\bwww\./i.test(v), "Links aren't allowed in your bio")
      .optional(),
  })
  .strict()
  .refine((v) => Object.keys(v).length > 0, "Provide at least one field to update");

export const changePasswordBody = {
  currentPassword,
  newPassword,
};
export const changeEmailBody = { newEmail: email, currentPassword };
export const deactivateBody = { currentPassword, reason: z.string().trim().max(500).optional() };
export const sessionParams = { id: objectId };
