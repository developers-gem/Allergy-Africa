import { Outlet, ScrollRestoration, useLocation } from "react-router";
import { useRouteMeta } from "@/lib/seo.js";
import { SiteBanner } from "./SiteBanner.jsx";
import { SiteFooter } from "./SiteFooter.jsx";

/** Shell for every page. Pages render their own <PageHeader> (it contains the navigation). */
export function SiteLayout() {
  useRouteMeta(useLocation().pathname);
  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      <a href="#content" className="skip-link">
        Skip to content
      </a>
      <SiteBanner />
      <main className="flex-1">
        <Outlet />
      </main>
      <SiteFooter />
      <ScrollRestoration />
    </div>
  );
}
