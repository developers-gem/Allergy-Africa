import { useAllergens } from "@/hooks/queries.js";
import { cn } from "@/lib/utils.js";
import { CheckIcon } from "./icons.jsx";

/** "I avoid" toggle chips. Allergens come from the API; selection is controlled by the parent. */
export function AllergenFilter({ selected, onToggle, label = "I avoid:", groupLabel = "Allergens I avoid", className }) {
  const { data: allergens, isLoading, error } = useAllergens();
  if (error) return <p className="text-sm text-destructive">Couldn&apos;t load allergens.</p>;
  return (
    <div className={cn("flex flex-wrap items-center gap-2", className)} role="group" aria-label={groupLabel}>
      <span className="mr-1 text-sm text-muted-foreground">{label}</span>
      {isLoading && <span className="text-sm text-muted-foreground">Loading…</span>}
      {allergens?.map((a) => {
        const on = selected.includes(a.slug);
        return (
          <button
            key={a.slug}
            type="button"
            aria-pressed={on}
            onClick={() => onToggle(a.slug)}
            className={cn(
              "inline-flex min-h-9 items-center gap-1 rounded-full border px-3 text-sm transition",
              on ? "border-foreground bg-foreground text-background" : "border-foreground/20 bg-card hover:border-foreground",
            )}
          >
            {on && <CheckIcon className="size-3.5" />}
            {a.name}
          </button>
        );
      })}
    </div>
  );
}
