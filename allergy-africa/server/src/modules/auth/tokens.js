import { createHash, randomBytes, randomUUID } from "node:crypto";
import jwt from "jsonwebtoken";

const ISSUER = "allergy-africa-api";
const AUDIENCE = "allergy-africa-client";

/** Short-lived access token. `sid` ties it to a session so revoking the session revokes the token. */
export function signAccessToken(user, sessionId, config) {
  return jwt.sign({ role: user.role, tv: user.tokenVersion, sid: String(sessionId) }, config.JWT_ACCESS_SECRET, {
    algorithm: "HS256",
    subject: String(user._id),
    expiresIn: config.JWT_ACCESS_TTL,
    issuer: ISSUER,
    audience: AUDIENCE,
    jwtid: randomUUID(),
  });
}

export function verifyAccessToken(token, config) {
  return jwt.verify(token, config.JWT_ACCESS_SECRET, {
    algorithms: ["HS256"],
    issuer: ISSUER,
    audience: AUDIENCE,
  });
}

export function generateOpaqueToken() {
  return randomBytes(32).toString("base64url");
}

export function hashToken(token) {
  return createHash("sha256").update(token).digest("hex");
}

export const REFRESH_COOKIE = "aa_refresh";
export const REFRESH_COOKIE_PATH = "/api/v1/auth";
