import { useQuery } from "@tanstack/react-query";
import { useId, useState } from "react";
import { contentAdminApi } from "@/api/services.js";
import { inputClass } from "@/components/form/Field.jsx";
import { useDebouncedValue } from "@/hooks/useDebouncedValue.js";

/**
 * Searches records of another content type and picks one. `value` is { id, label } or null.
 * `exclude` hides ids that are already chosen (for multi-select).
 */
export function EntityPicker({ entity, value, onChange, label, exclude = [], id: givenId, ...aria }) {
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const search = useDebouncedValue(q.trim(), 250);
  const ownId = useId();
  const id = givenId ?? ownId;
  const listId = `${id}-results`;
  const results = useQuery({
    queryKey: ["admin-picker", entity, search],
    queryFn: () => contentAdminApi.list(entity, { q: search || undefined, limit: 8 }),
    enabled: open,
    meta: { private: true },
  });
  const items = (results.data?.items ?? []).filter((r) => !exclude.includes(r.id));
  const titleOf = (r) => r.name ?? r.title ?? r.term ?? r.slug;

  if (value && !open) {
    return (
      <div className="flex items-center gap-2">
        <span className="rounded-lg border bg-muted px-3 py-2 text-sm">{value.label}</span>
        <button type="button" className="text-xs font-semibold text-primary-ink" onClick={() => setOpen(true)} aria-label={`Change ${label}`}>
          Change
        </button>
      </div>
    );
  }
  return (
    <div className="relative">
      <input
        id={id}
        {...aria}
        className={inputClass}
        role="combobox"
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        placeholder={`Search ${label.toLowerCase()}…`}
        value={q}
        onFocus={() => setOpen(true)}
        onChange={(e) => {
          setQ(e.target.value);
          setOpen(true);
        }}
        onKeyDown={(e) => e.key === "Escape" && setOpen(false)}
      />
      {open && (
        <ul id={listId} role="listbox" className="absolute z-20 mt-1 max-h-64 w-full overflow-auto rounded-lg border bg-card shadow-lg">
          {results.isLoading && <li className="p-2 text-sm text-muted-foreground">Searching…</li>}
          {results.error && <li className="p-2 text-sm text-destructive">{results.error.message}</li>}
          {!results.isLoading && items.length === 0 && <li className="p-2 text-sm text-muted-foreground">No matches</li>}
          {items.map((r) => (
            <li key={r.id} role="option" aria-selected={value?.id === r.id}>
              <button
                type="button"
                className="block w-full px-3 py-2 text-left text-sm hover:bg-muted"
                onClick={() => {
                  onChange({ id: r.id, label: titleOf(r) });
                  setQ("");
                  setOpen(false);
                }}
              >
                {titleOf(r)} {r.status !== "published" && <span className="text-xs text-muted-foreground">({r.status})</span>}
              </button>
            </li>
          ))}
          {value && (
            <li>
              <button type="button" className="block w-full px-3 py-2 text-left text-xs text-muted-foreground hover:bg-muted" onClick={() => setOpen(false)}>
                Keep {value.label}
              </button>
            </li>
          )}
        </ul>
      )}
    </div>
  );
}
