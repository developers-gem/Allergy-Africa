/**
 * Writes the static host's deployment files into dist/ at build time, from the same environment
 * variables the app is built with, so the domain and API origin are never hard-coded:
 *
 *  robots.txt  crawl rules; points crawlers at the API's live sitemap
 *  _headers    security and cache headers (Cloudflare Pages and Netlify format)
 *  _redirects  single-page-app fallback (same hosts)
 *
 * Other hosts (nginx, Vercel, S3 + CloudFront): see docs/deployment/DEPLOYMENT.md, which gives the
 * same rules in their formats.
 */

// Paths that are private to one person or carry one-time tokens. Mirrors src/lib/seo.js.
export const DISALLOW = ["/account", "/admin", "/vendor-dashboard", "/notifications", "/community/ask", "/login", "/register", "/forgot-password", "/reset-password", "/verify-email", "/confirm-email"];

const origin = (url) => {
  try {
    return new URL(url).origin;
  } catch {
    return null;
  }
};

export function robotsTxt({ siteUrl, apiUrl }) {
  const api = origin(apiUrl);
  const sitemap = api ? `${api}${new URL(apiUrl).pathname.replace(/\/+$/, "")}/sitemap.xml` : `${siteUrl}/sitemap.xml`;
  return ["User-agent: *", ...DISALLOW.map((p) => `Disallow: ${p}`), "Allow: /", "", `Sitemap: ${sitemap}`, ""].join("\n");
}

export function contentSecurityPolicy({ apiUrl, sentryDsn }) {
  const api = origin(apiUrl);
  const sentry = sentryDsn ? origin(sentryDsn) : null;
  const extra = (...xs) => xs.filter(Boolean).join(" ");
  return [
    "default-src 'self'",
    "script-src 'self'",
    // Inline style attributes (a few components set widths and colours) need 'unsafe-inline' for styles only.
    "style-src 'self' 'unsafe-inline'",
    `img-src ${extra("'self'", "data:", "blob:", "https://res.cloudinary.com", api)}`,
    "font-src 'self'",
    `connect-src ${extra("'self'", api, sentry)}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    "upgrade-insecure-requests",
  ].join("; ");
}

export function headersFile(opts) {
  return `/*
  Content-Security-Policy: ${contentSecurityPolicy(opts)}
  Strict-Transport-Security: max-age=31536000; includeSubDomains
  X-Content-Type-Options: nosniff
  X-Frame-Options: DENY
  Referrer-Policy: strict-origin-when-cross-origin
  Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=(), usb=()
  Cross-Origin-Opener-Policy: same-origin

/index.html
  Cache-Control: no-cache

/assets/*
  Cache-Control: public, max-age=31536000, immutable
`;
}

export const REDIRECTS = "/*    /index.html   200\n";

/**
 * Moves the source maps out of dist/ into client/sourcemaps/ after the build, so deploying dist/
 * never publishes them; upload them from there to the error tracker (Sentry) instead.
 */
export function moveSourceMaps(rootDir) {
  return {
    name: "allergy-africa-move-sourcemaps",
    apply: "build",
    async writeBundle(options, bundle) {
      const { mkdir, rename, rm } = await import("node:fs/promises");
      const path = await import("node:path");
      const target = path.join(rootDir, "sourcemaps");
      await rm(target, { recursive: true, force: true });
      for (const name of Object.keys(bundle).filter((n) => n.endsWith(".map"))) {
        const to = path.join(target, name);
        await mkdir(path.dirname(to), { recursive: true });
        await rename(path.join(options.dir, name), to);
      }
    },
  };
}

/** Vite plugin: validates the production variables and emits the files above. */
export function deployFiles(env) {
  return {
    name: "allergy-africa-deploy-files",
    apply: "build",
    generateBundle() {
      const siteUrl = (env.VITE_SITE_URL || "").replace(/\/+$/, "");
      const apiUrl = env.VITE_API_URL || "/api/v1";
      if (!/^https?:\/\/[^/]+$/.test(siteUrl)) {
        this.error("VITE_SITE_URL must be set to the site's public origin, e.g. https://allergyafrica.org (no path, no trailing slash)");
      }
      if (!/^https?:\/\//.test(apiUrl)) {
        this.warn(`VITE_API_URL is "${apiUrl}" (relative): the host must forward it to the API. Production normally uses the API's absolute URL.`);
      }
      // The privacy notice and terms must name who runs the service and how to reach them.
      if (!env.VITE_LEGAL_ENTITY || !env.VITE_LEGAL_CONTACT_EMAIL) {
        const msg = "VITE_LEGAL_ENTITY and VITE_LEGAL_CONTACT_EMAIL must be set: they identify the operator in the privacy notice and terms";
        if (env.VITE_ALLOW_INCOMPLETE_LEGAL === "true") this.warn(`${msg} (allowed for this test build only)`);
        else this.error(msg);
      }
      if (env.VITE_LEGAL_APPROVED !== "true") this.warn("VITE_LEGAL_APPROVED is not true: the privacy and terms pages show an 'under review' notice until a lawyer has approved them");
      const opts = { siteUrl, apiUrl, sentryDsn: env.VITE_SENTRY_DSN };
      this.emitFile({ type: "asset", fileName: "robots.txt", source: robotsTxt(opts) });
      this.emitFile({ type: "asset", fileName: "_headers", source: headersFile(opts) });
      this.emitFile({ type: "asset", fileName: "_redirects", source: REDIRECTS });
    },
  };
}

/** Fills %VITE_SITE_URL% in index.html (absolute canonical and link-preview URLs). Dev falls back to localhost. */
export function siteUrlInHtml(env) {
  return {
    name: "allergy-africa-site-url",
    transformIndexHtml: {
      order: "pre",
      handler: (html) => html.replaceAll("%VITE_SITE_URL%", (env.VITE_SITE_URL || "http://localhost:5173").replace(/\/+$/, "")),
    },
  };
}
