import { cn } from "@/lib/utils.js";
import { RISK } from "./risk.js";

/** Icon + text label for a risk level. `label` overrides the default words. */
export function RiskBadge({ level, label, className, size = "md" }) {
  const r = RISK[level] ?? RISK.unknown;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border font-semibold",
        size === "sm" ? "px-2 py-0.5 text-xs" : "px-2.5 py-1 text-sm",
        r.ink,
        r.tint,
        r.border,
        className,
      )}
    >
      <r.Icon className={size === "sm" ? "size-3.5" : "size-4"} />
      {label ?? r.label}
    </span>
  );
}

/** Explains the three levels. Shown wherever several levels appear together. */
export function RiskLegend({ levels = ["high", "possible", "unknown"], className, title = "How to read risk levels" }) {
  return (
    <section aria-label={title} className={cn("rounded-2xl border bg-card p-4", className)}>
      <h2 className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">{title}</h2>
      <ul className={cn("mt-3 grid gap-3", levels.length === 3 ? "sm:grid-cols-3" : "sm:grid-cols-2")}>
        {levels.map((k) => {
          const r = RISK[k];
          return (
            <li key={k} className="flex gap-2.5 text-sm">
              <r.Icon className={cn("mt-0.5 size-5", r.ink)} />
              <span>
                <b className={r.ink}>{r.label}</b>
                <span className="block text-muted-foreground">{r.description}</span>
              </span>
            </li>
          );
        })}
      </ul>
      <p className="mt-3 text-xs text-muted-foreground">No level means &ldquo;safe&rdquo;. Recipes vary by cook: always ask.</p>
    </section>
  );
}
