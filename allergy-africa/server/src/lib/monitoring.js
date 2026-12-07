/**
 * Error monitoring (Sentry), optional. Enabled only when SENTRY_DSN is set; otherwise every function
 * here is a no-op and the SDK is never loaded.
 *
 * Privacy: Allergy Africa handles health-related data, so events are scrubbed before they leave the
 * server. No request bodies (allergy profiles, AI questions, posts), cookies, auth headers, query
 * strings, IP addresses or user details are sent: only the error, its stack, the route and the request
 * ID (to find the full, redacted entry in the application log). Performance tracing is off.
 */
let sentry = null;

const KEEP_HEADERS = new Set(["user-agent", "x-request-id"]);

export function scrubEvent(event) {
  if (event.request) {
    const { method, url, headers } = event.request;
    event.request = {
      method,
      url: typeof url === "string" ? url.split("?")[0] : undefined,
      headers: Object.fromEntries(Object.entries(headers ?? {}).filter(([k]) => KEEP_HEADERS.has(k.toLowerCase()))),
    };
  }
  delete event.user;
  delete event.server_name;
  if (Array.isArray(event.breadcrumbs)) {
    // HTTP breadcrumbs carry URLs of outgoing calls (AI gateway, Cloudinary, SMTP); keep the category only.
    event.breadcrumbs = event.breadcrumbs.map((b) => ({ timestamp: b.timestamp, category: b.category, level: b.level, type: b.type }));
  }
  return event;
}

export async function initMonitoring(config, logger) {
  if (!config.SENTRY_DSN) return false;
  const Sentry = await import("@sentry/node");
  Sentry.init({
    dsn: config.SENTRY_DSN,
    environment: config.SENTRY_ENVIRONMENT || config.NODE_ENV,
    release: config.RELEASE || undefined,
    sendDefaultPii: false,
    tracesSampleRate: 0,
    maxBreadcrumbs: 20,
    beforeSend: scrubEvent,
    beforeSendTransaction: () => null,
  });
  sentry = Sentry;
  logger?.info("Error monitoring enabled (Sentry)");
  return true;
}

/** Report an unexpected (5xx) error. Context must not contain personal data. */
export function captureError(err, context = {}) {
  if (!sentry) return;
  sentry.withScope((scope) => {
    for (const [k, v] of Object.entries(context)) if (v !== undefined) scope.setTag(k, String(v));
    sentry.captureException(err);
  });
}

export async function flushMonitoring(timeoutMs = 2000) {
  if (sentry) await sentry.flush(timeoutMs).catch(() => {});
}
