import { describe, expect, it } from "vitest";
import { contentSecurityPolicy, headersFile, robotsTxt } from "./deployFiles.js";

describe("deployment files", () => {
  const opts = { siteUrl: "https://allergyafrica.example", apiUrl: "https://api.allergyafrica.example/api/v1", sentryDsn: "https://abc@o1.ingest.sentry.io/2" };

  it("robots.txt blocks private pages and points at the API sitemap", () => {
    const txt = robotsTxt(opts);
    expect(txt).toMatch(/^Disallow: \/admin$/m);
    expect(txt).toMatch(/^Disallow: \/reset-password$/m);
    expect(txt).toMatch(/^Sitemap: https:\/\/api\.allergyafrica\.example\/api\/v1\/sitemap\.xml$/m);
  });

  it("CSP allows only the site, the API, Cloudinary images and the Sentry ingest host", () => {
    const csp = contentSecurityPolicy(opts);
    expect(csp).toContain("script-src 'self';");
    expect(csp).toContain("connect-src 'self' https://api.allergyafrica.example https://o1.ingest.sentry.io");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).not.toMatch(/fonts\.googleapis|unsafe-eval/);
    expect(contentSecurityPolicy({ ...opts, sentryDsn: "" })).not.toContain("sentry");
  });

  it("headers file sets HSTS, nosniff and immutable asset caching", () => {
    const h = headersFile(opts);
    expect(h).toContain("Strict-Transport-Security: max-age=31536000");
    expect(h).toContain("X-Content-Type-Options: nosniff");
    expect(h).toMatch(/\/assets\/\*\n {2}Cache-Control: public, max-age=31536000, immutable/);
  });
});
