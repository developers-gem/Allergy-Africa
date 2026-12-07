import { usePageDescription } from "@/lib/seo.js";
import { cn } from "@/lib/utils.js";
import { SiteNav } from "./SiteNav.jsx";

/**
 * The terracotta pattern-band header: navigation plus the page hero. `eyebrow` is a short line above
 * the title (a place, a category); `children` go below the subtitle (badges, actions).
 */
export function PageHeader({ title, subtitle, eyebrow, size = "page", children }) {
  const hero = size === "hero";
  // A plain-text subtitle doubles as the page's search description.
  usePageDescription(typeof subtitle === "string" ? subtitle : null);
  return (
    <>
      <header className="pattern-band text-primary-foreground">
        <SiteNav />
        <div className={cn("mx-auto max-w-6xl px-4 sm:px-6", hero ? "pb-16 pt-8 sm:pb-20 sm:pt-10" : "pb-10 pt-4 sm:pb-14 sm:pt-6")}>
          {eyebrow && <p className="mb-2 text-xs font-semibold uppercase tracking-[0.18em] opacity-90">{eyebrow}</p>}
          <h1 className={cn("font-display", hero ? "max-w-3xl text-[2.6rem] leading-[1.04] sm:text-7xl sm:leading-[1.02]" : "text-4xl leading-tight sm:text-5xl lg:text-6xl")}>{title}</h1>
          {subtitle && <p className={cn("max-w-2xl text-base opacity-90 sm:text-lg", hero ? "mt-5 sm:mt-6" : "mt-3 sm:mt-4")}>{subtitle}</p>}
          {children}
        </div>
      </header>
      {/* Target of the "Skip to content" link: lands after the navigation. */}
      <div id="content" tabIndex={-1} className="outline-none" />
    </>
  );
}
