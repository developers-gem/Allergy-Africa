import { cn } from "@/lib/utils.js";
import { LISTING_STATUS } from "@/features/vendors/constants.js";

export const primary = "inline-flex items-center justify-center gap-2 rounded-full font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50 bg-primary text-primary-foreground shadow-sm hover:bg-primary/90 min-h-10 px-5 text-sm"; // = buttonClass()
export const secondary = "inline-flex items-center justify-center gap-2 rounded-full font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50 border border-foreground/25 bg-card text-foreground hover:border-foreground hover:bg-muted min-h-9 px-3.5 text-sm"; // = buttonClass({ variant: "outline", size: "sm" })
export const panel = "rounded-2xl border bg-card p-5 shadow-sm sm:p-6";

export function StatusPill({ status }) {
  const s = LISTING_STATUS[status] ?? { label: status, tone: "bg-muted" };
  return <span className={cn("inline-block rounded-full px-2.5 py-0.5 text-xs font-medium", s.tone)}>{s.label}</span>;
}

/** All messages of a failed request: field errors listed, otherwise the message. */
export function MutationError({ error }) {
  if (!error) return null;
  const details = error.details?.filter((d) => d.message) ?? [];
  return (
    <div role="alert" className="mt-2 rounded-lg border border-destructive/40 bg-risk-high-bg p-3 text-sm text-risk-high">
      <p>{error.code === "VALIDATION_ERROR" ? "Please fix the following:" : error.message}</p>
      {details.length > 0 && (
        <ul className="mt-1 list-disc pl-5">
          {details.map((d, i) => <li key={i}>{d.message}</li>)}
        </ul>
      )}
    </div>
  );
}

export { RecordPicker } from "@/components/form/RecordPicker.jsx";
