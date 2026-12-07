import { cn } from "@/lib/utils.js";
import { RiskHighIcon, RiskPossibleIcon } from "./icons.jsx";

/**
 * Allergen badge. "contains" (high risk) has a solid octagon icon; "may contain" (possible risk) has a
 * triangle icon, an outlined style and the words "may contain", so the two never depend on colour.
 * `highlight` marks allergens the user avoids: a solid fill and the words "you avoid" for screen readers.
 */
export function AllergenChip({ name, level = "contains", highlight = false, size = "md" }) {
  const may = level === "may_contain";
  const Icon = may ? RiskPossibleIcon : RiskHighIcon;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full border font-medium",
        size === "sm" ? "px-1.5 py-0.5 text-[11px]" : "px-2.5 py-0.5 text-xs",
        highlight
          ? may
            ? "border-risk-high bg-risk-high-bg text-risk-high ring-1 ring-risk-high"
            : "border-risk-high bg-risk-high text-white [--icon-ink:var(--risk-high)]"
          : may
            ? "border-dashed border-risk-possible bg-card text-risk-possible"
            : "border-risk-high/40 bg-risk-high-bg text-risk-high",
      )}
    >
      <Icon className={size === "sm" ? "size-3" : "size-3.5"} />
      <span>{name}</span>
      {may ? <span className="font-normal">· may contain</span> : <span className="sr-only">(contains)</span>}
      {highlight && <span className="sr-only">, you avoid this</span>}
    </span>
  );
}
