/**
 * Browser error reports (Sentry), optional: enabled only when VITE_SENTRY_DSN is set at build time.
 * Without it the SDK is never downloaded.
 *
 * Privacy: no user details, IP address, query strings (reset and verification links carry tokens),
 * form input, console output or request bodies are sent; only the error, its stack, the page path
 * and the release. No performance tracing or session replay.
 */
let sentry = null;

const stripQuery = (url) => (typeof url === "string" ? url.split(/[?#]/)[0] : url);

export function scrubEvent(event) {
  if (event.request) event.request = { url: stripQuery(event.request.url) };
  delete event.user;
  if (Array.isArray(event.breadcrumbs)) {
    event.breadcrumbs = event.breadcrumbs
      .filter((b) => b.category === "navigation")
      .map((b) => ({ timestamp: b.timestamp, category: b.category, data: { from: stripQuery(b.data?.from), to: stripQuery(b.data?.to) } }));
  }
  return event;
}

export async function initMonitoring() {
  const dsn = import.meta.env.VITE_SENTRY_DSN;
  if (!dsn) return false;
  const Sentry = await import("@sentry/react");
  Sentry.init({
    dsn,
    release: import.meta.env.VITE_RELEASE || undefined,
    environment: import.meta.env.MODE,
    sendDefaultPii: false,
    tracesSampleRate: 0,
    // Only uncaught errors and unhandled rejections: no console, click or fetch breadcrumbs.
    integrations: (defaults) => defaults.filter((i) => !["Breadcrumbs", "BrowserSession"].includes(i.name)),
    beforeSend: scrubEvent,
  });
  sentry = Sentry;
  return true;
}

export function reportError(error) {
  sentry?.captureException(error);
}

/**
 * After a new release, an open tab may ask for a page chunk the host no longer serves. Reload once
 * to pick up the new release instead of showing an error page.
 */
export function isStaleChunkError(error) {
  return /dynamically imported module|Importing a module script failed|error loading dynamically imported|Failed to fetch dynamically/i.test(String(error?.message ?? error));
}

export function reloadOnceForNewRelease() {
  const key = "aa-chunk-reload";
  if (sessionStorage.getItem(key)) return false;
  sessionStorage.setItem(key, "1");
  window.location.reload();
  return true;
}
