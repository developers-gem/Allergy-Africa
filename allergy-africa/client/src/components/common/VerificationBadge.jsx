import { VERIFICATION_LABELS } from "@/lib/content.js";
import { cn } from "@/lib/utils.js";
const STYLES = {
  verified: "bg-secondary/15 text-secondary",
  needs_review: "bg-accent text-accent-foreground",
  unverified: "bg-muted text-muted-foreground",
  disputed: "bg-destructive/15 text-destructive",
};

/**
 * Editorial review state of a record. "Reviewed" describes our content process; it never means a
 * dish is safe for a particular person.
 */
export function VerificationBadge({ verification, className }) {
  const status = verification?.status ?? "unverified";
  return <span className={cn("inline-block rounded-full px-2.5 py-0.5 text-xs font-medium", STYLES[status], className)}>{VERIFICATION_LABELS[status] ?? status}</span>;
}

/** Badge plus the open review notes, for detail pages. */
export function VerificationPanel({ verification, what = "entry" }) {
  const status = verification?.status ?? "unverified";
  const flags = verification?.openFlags ?? [];
  return (
    <section aria-label="Review status" className="rounded-xl border p-4 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <VerificationBadge verification={verification} />
        <span className="text-muted-foreground">
          {status === "verified"
            ? `This ${what} was checked by an editor. Recipes still vary by cook, so always ask.`
            : `This ${what} has not been verified by an expert yet. Treat it as a starting point and always ask the cook.`}
        </span>
      </div>
      {flags.length > 0 && (
        <ul className="mt-3 list-disc space-y-1 pl-5 text-xs text-muted-foreground">
          {flags.map((f, i) => (
            <li key={`${f.code}-${i}`}>{f.message}</li>
          ))}
        </ul>
      )}
    </section>
  );
}
