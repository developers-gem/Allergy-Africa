import { useEffect, useLayoutEffect } from "react";

/**
 * Search-engine metadata for a single-page app. index.html carries the site-wide defaults (the only
 * tags that link-preview scrapers see, since they don't run JavaScript). As the reader moves around,
 * these hooks update the same tags in place, so there is never a duplicate description or canonical.
 * Page titles are set by each page with React's <title> element.
 */
export const DEFAULT_DESCRIPTION = "Identify allergens in African dishes and ingredients, with local-language names and phrases to stay safe.";

// Pages that only make sense for one signed-in person, or that carry one-time tokens.
const PRIVATE_PREFIXES = ["/account", "/admin", "/vendor-dashboard", "/notifications", "/community/ask", "/login", "/register", "/forgot-password", "/reset-password", "/verify-email", "/confirm-email"];

export function isPrivatePath(pathname) {
  return PRIVATE_PREFIXES.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

/** The public origin used for canonical links: VITE_SITE_URL in production, else this page's origin. */
export function siteOrigin() {
  return (import.meta.env.VITE_SITE_URL || window.location.origin).replace(/\/+$/, "");
}

function ensure(selector, create) {
  let el = document.head.querySelector(selector);
  if (!el) {
    el = create();
    document.head.appendChild(el);
  }
  return el;
}

function setMeta(attr, key, content) {
  let el = document.head.querySelector(`meta[${attr}="${key}"]`);
  if (!el) {
    el = document.createElement("meta");
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.setAttribute("content", content);
}

export function setDescription(text) {
  const value = (text || DEFAULT_DESCRIPTION).replace(/\s+/g, " ").trim().slice(0, 300);
  setMeta("name", "description", value);
  setMeta("property", "og:description", value);
}

/**
 * Called by the site and admin layouts on every navigation: canonical URL (no query string, so
 * filtered and paginated lists don't compete with the main page), robots, and the default description.
 * A layout effect, so it runs before the pages' own effects can set a more specific description.
 */
export function useRouteMeta(pathname) {
  useLayoutEffect(() => {
    const url = `${siteOrigin()}${pathname === "/" ? "/" : pathname.replace(/\/+$/, "")}`;
    const canonical = ensure('link[rel="canonical"]', () => Object.assign(document.createElement("link"), { rel: "canonical" }));
    canonical.setAttribute("href", url);
    setMeta("property", "og:url", url);
    setMeta("name", "robots", isPrivatePath(pathname) ? "noindex, nofollow" : "index, follow");
    setDescription(null);
  }, [pathname]);
}

/** A page's own description (e.g. a dish's summary). Plain text only. */
export function usePageDescription(text) {
  useEffect(() => {
    if (typeof text === "string" && text.trim()) setDescription(text);
  }, [text]);
}

/** Not-found and error screens: keep them out of search results (the SPA host answers 200 for every path). */
export function useNoIndex() {
  useEffect(() => setMeta("name", "robots", "noindex, nofollow"), []);
}
