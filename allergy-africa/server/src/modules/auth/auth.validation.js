import { z } from "zod";

export const email = z
  .string()
  .trim()
  .toLowerCase()
  .max(254)
  .pipe(z.email("Enter a valid email address"));

// A short list of the most common passwords that meet the length rule.
const COMMON = new Set(["password123", "password1234", "1234567890", "12345678910", "qwertyuiop", "iloveyou123", "abcdefghij", "0123456789", "passw0rd123", "football123", "password12"]);

/**
 * New-password rule: 10+ characters and at most 72 bytes (bcrypt ignores anything beyond 72 bytes,
 * so longer passwords would silently be truncated).
 */
export const newPassword = z
  .string()
  .min(10, "Password must be at least 10 characters")
  .refine((v) => Buffer.byteLength(v, "utf8") <= 72, "Password is too long (maximum 72 bytes, about 72 letters)")
  .refine((v) => !COMMON.has(v.toLowerCase()), "This password is too common. Choose something harder to guess")
  .refine((v) => new Set(v).size >= 4, "Password is too repetitive");

export const currentPassword = z.string().min(1, "Password is required").max(200);
const token = z.string().min(20).max(200).regex(/^[A-Za-z0-9_-]+$/, "Invalid token");

export const registerBody = {
  email,
  password: newPassword,
  displayName: z.string().trim().min(2, "Display name must be at least 2 characters").max(60),
};
export const loginBody = { email, password: currentPassword };
export const tokenBody = { token };
/** Refresh token as sent by the mobile app (43 base64url characters; a little slack for future formats). */
export const refreshTokenBody = { refreshToken: z.string().min(20).max(200).regex(/^[A-Za-z0-9_-]+$/, "Invalid token") };
export const emailBody = { email };
export const resetPasswordBody = { token, password: newPassword };
