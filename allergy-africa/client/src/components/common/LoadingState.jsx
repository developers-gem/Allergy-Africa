import { cn } from "@/lib/utils.js";

/** A grey placeholder bar. Decorative: the surrounding LoadingState announces the loading. */
export function Skeleton({ className }) {
  return <div className={cn("skeleton h-3", className)} aria-hidden="true" />;
}

function Cards({ count }) {
  return Array.from({ length: count }, (_, i) => (
    <div key={i} className="overflow-hidden rounded-2xl border bg-card" aria-hidden="true">
      <Skeleton className="aspect-[2/1] h-auto rounded-none" />
      <div className="p-5">
        <Skeleton className="w-1/3" />
        <Skeleton className="mt-3 h-6 w-2/3" />
        <Skeleton className="mt-4 w-full" />
        <Skeleton className="mt-2 w-5/6" />
        <div className="mt-4 flex gap-2">
          <Skeleton className="h-5 w-14 rounded-full" />
          <Skeleton className="h-5 w-16 rounded-full" />
          <Skeleton className="h-5 w-12 rounded-full" />
        </div>
      </div>
    </div>
  ));
}

function Rows({ count }) {
  return Array.from({ length: count }, (_, i) => (
    <div key={i} className="flex items-center gap-4 rounded-2xl border bg-card p-4" aria-hidden="true">
      <Skeleton className="size-10 shrink-0 rounded-full" />
      <div className="flex-1">
        <Skeleton className="h-4 w-1/2" />
        <Skeleton className="mt-2 w-1/3" />
      </div>
      <Skeleton className="hidden h-8 w-20 rounded-full sm:block" />
    </div>
  ));
}

function Detail() {
  return (
    <div aria-hidden="true" className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_18rem]">
      <div>
        <Skeleton className="w-24" />
        <Skeleton className="mt-4 aspect-[2/1] h-auto w-full rounded-2xl" />
        <Skeleton className="mt-6 h-7 w-1/3" />
        <div className="mt-4 flex gap-2">
          <Skeleton className="h-7 w-20 rounded-full" />
          <Skeleton className="h-7 w-24 rounded-full" />
          <Skeleton className="h-7 w-16 rounded-full" />
        </div>
        <Skeleton className="mt-6 w-full" />
        <Skeleton className="mt-2 w-11/12" />
        <Skeleton className="mt-2 w-4/5" />
      </div>
      <Skeleton className="hidden h-56 w-full rounded-2xl lg:block" />
    </div>
  );
}

/**
 * Accessible loading indicator. The visible part is a skeleton shaped like the content that is coming:
 * "lines" (default), "cards" (a grid), "list" (rows), "detail" (a record page), or "spinner" for short
 * waits after an action. The label is always announced to screen readers.
 */
export function LoadingState({ label = "Loading…", variant = "lines", count = 3, className }) {
  if (variant === "spinner") {
    return (
      <p role="status" aria-live="polite" className={cn("flex items-center gap-3 text-muted-foreground", className)}>
        <span className="size-4 animate-spin rounded-full border-2 border-current border-t-transparent" aria-hidden="true" />
        {label}
      </p>
    );
  }
  return (
    <div
      role="status"
      aria-live="polite"
      className={cn(
        variant === "cards" && "grid gap-5 sm:grid-cols-2 lg:grid-cols-3",
        variant === "list" && "space-y-3",
        className,
      )}
    >
      <span className="sr-only">{label}</span>
      {variant === "cards" && <Cards count={count} />}
      {variant === "list" && <Rows count={count} />}
      {variant === "detail" && <Detail />}
      {variant === "lines" && (
        <div aria-hidden="true" className="max-w-2xl space-y-2.5 py-2">
          <Skeleton className="h-4 w-2/5" />
          <Skeleton className="w-full" />
          <Skeleton className="w-11/12" />
          <Skeleton className="w-3/4" />
        </div>
      )}
    </div>
  );
}
