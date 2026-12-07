import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Link } from "react-router";
import { platformApi } from "@/api/services.js";
import { cn } from "@/lib/utils.js";

const DISMISS_KEY = "aa-banner-dismissed";

/** The site-wide banner set in Administration → Platform settings. Hidden for the session once dismissed. */
export function SiteBanner() {
  const settings = useQuery({ queryKey: ["public-settings"], queryFn: platformApi.publicSettings, staleTime: 60_000, retry: false });
  const [dismissed, setDismissed] = useState(() => {
    try {
      return sessionStorage.getItem(DISMISS_KEY);
    } catch {
      return null;
    }
  });
  const a = settings.data?.announcement;
  if (!a || dismissed === a.message) return null;
  const dismiss = () => {
    try {
      sessionStorage.setItem(DISMISS_KEY, a.message);
    } catch {
      // Storage unavailable: hide for this page view only.
    }
    setDismissed(a.message);
  };
  return (
    <div role="region" aria-label="Site announcement" className={cn("border-b px-6 py-2 text-sm", a.tone === "warning" ? "bg-accent text-accent-foreground" : "bg-primary/10")}>
      <div className="mx-auto flex max-w-6xl items-start justify-between gap-4">
        <p>
          {a.message}
          {a.link && (
            <>
              {" "}
              <Link to={a.link} className="font-semibold underline">Read more</Link>
            </>
          )}
        </p>
        <button type="button" onClick={dismiss} className="shrink-0 text-xs underline" aria-label="Dismiss announcement">Dismiss</button>
      </div>
    </div>
  );
}
