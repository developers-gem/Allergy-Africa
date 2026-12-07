import { cn } from "@/lib/utils.js";

/**
 * Wrapper for wide tables. On small screens the table scrolls sideways inside this region instead of
 * breaking the page; the region is focusable so keyboard users can scroll it with the arrow keys.
 */
export function TableScroll({ label, children, className }) {
  return (
    <div tabIndex={0} role="region" aria-label={`${label} (scrolls sideways)`} className={cn("table-scroll rounded-2xl border bg-card", className)}>
      {children}
    </div>
  );
}
