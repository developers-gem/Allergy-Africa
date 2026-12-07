import { createSign } from "node:crypto";

const TOKEN_URL = "https://oauth2.googleapis.com/token";
const SCOPE = "https://www.googleapis.com/auth/firebase.messaging";

const b64url = (v) => Buffer.from(typeof v === "string" ? v : JSON.stringify(v)).toString("base64url");

/**
 * Firebase Cloud Messaging (HTTP v1) sender. Authenticates with a service-account JWT (RS256) and
 * caches the OAuth access token until shortly before it expires. When push is not configured the
 * sender is inert: `configured` is false and send() does nothing.
 *
 * send() never throws. It returns the tokens FCM reports as no longer valid so the caller can delete
 * them (app uninstalled, token rotated).
 */
export function createPushSender(pushConfig, logger, { fetchImpl = globalThis.fetch, now = () => Date.now() } = {}) {
  if (!pushConfig?.enabled) return { configured: false, async send() { return { sent: 0, invalidTokens: [] }; } };
  const { projectId, clientEmail, privateKey } = pushConfig;
  let cached = null;

  async function accessToken() {
    if (cached && cached.expiresAt - 60_000 > now()) return cached.token;
    const iat = Math.floor(now() / 1000);
    const unsigned = `${b64url({ alg: "RS256", typ: "JWT" })}.${b64url({ iss: clientEmail, scope: SCOPE, aud: TOKEN_URL, iat, exp: iat + 3600 })}`;
    const signature = createSign("RSA-SHA256").update(unsigned).sign(privateKey).toString("base64url");
    const res = await fetchImpl(TOKEN_URL, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: `${unsigned}.${signature}` }),
    });
    if (!res.ok) throw new Error(`FCM auth failed (${res.status})`);
    const body = await res.json();
    cached = { token: body.access_token, expiresAt: now() + (body.expires_in ?? 3600) * 1000 };
    return cached.token;
  }

  async function sendOne(token, bearer, { title, body, data }) {
    const res = await fetchImpl(`https://fcm.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/messages:send`, {
      method: "POST",
      headers: { authorization: `Bearer ${bearer}`, "content-type": "application/json" },
      body: JSON.stringify({
        message: {
          token,
          notification: { title, body },
          // FCM data values must be strings.
          data: Object.fromEntries(Object.entries(data ?? {}).filter(([, v]) => v !== null && v !== undefined).map(([k, v]) => [k, String(v)])),
          android: { priority: "high" },
          apns: { payload: { aps: { sound: "default" } } },
        },
      }),
    });
    if (res.ok) return "sent";
    const err = await res.json().catch(() => ({}));
    const codes = (err.error?.details ?? []).map((d) => d.errorCode).filter(Boolean);
    if (res.status === 404 || codes.includes("UNREGISTERED") || (res.status === 400 && /registration token/i.test(err.error?.message ?? ""))) return "invalid";
    logger?.warn({ status: res.status, codes }, "FCM send failed");
    return "failed";
  }

  return {
    configured: true,
    async send(tokens, message) {
      const invalidTokens = [];
      let sent = 0;
      if (!tokens.length) return { sent, invalidTokens };
      try {
        const bearer = await accessToken();
        for (const token of tokens) {
          const outcome = await sendOne(token, bearer, message);
          if (outcome === "sent") sent += 1;
          if (outcome === "invalid") invalidTokens.push(token);
        }
      } catch (err) {
        logger?.warn({ err: err.message }, "Push notifications could not be sent");
      }
      return { sent, invalidTokens };
    },
  };
}
