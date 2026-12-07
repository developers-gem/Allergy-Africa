/** Heading for an admin page: title, one-line description and actions (export, create…). */
export function AdminPageHeader({ title, description, actions }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        <h1 className="font-display text-3xl sm:text-4xl">{title}</h1>
        {description && <p className="mt-1 max-w-3xl text-sm text-muted-foreground">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-start gap-2">{actions}</div>}
    </div>
  );
}

/** "3 selected" bar with the bulk actions for the current page. */
export function BulkBar({ count, onClear, children }) {
  if (!count) return null;
  return (
    <div role="region" aria-label="Bulk actions" className="sticky top-16 z-10 mb-3 flex flex-wrap items-center gap-2 rounded-2xl border bg-accent/40 px-4 py-2 text-sm backdrop-blur">
      <span className="font-semibold">{count} selected</span>
      <button type="button" className="text-xs underline" onClick={onClear}>Clear</button>
      <span className="mx-1 h-4 w-px bg-border" aria-hidden />
      {children}
    </div>
  );
}
