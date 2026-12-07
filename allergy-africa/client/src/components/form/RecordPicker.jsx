import { useQuery } from "@tanstack/react-query";
import { useId, useState } from "react";
import { inputClass } from "@/components/form/Field.jsx";
import { useDebouncedValue } from "@/hooks/useDebouncedValue.js";

/**
 * Searches public records (dishes or ingredients in the food database) and picks one.
 * `value` is { id, slug, name } or null.
 */
export function RecordPicker({ label, search, value, onChange, placeholder }) {
  const id = useId();
  const [q, setQ] = useState("");
  const term = useDebouncedValue(q.trim(), 250);
  const results = useQuery({ queryKey: ["picker", label, term], queryFn: () => search(term), enabled: term.length >= 2 });
  if (value) {
    return (
      <div className="flex items-center gap-2 text-sm">
        <span className="rounded-lg border bg-muted px-3 py-1.5">{value.name}</span>
        <button type="button" className="text-xs font-semibold text-primary-ink" onClick={() => onChange(null)} aria-label={`Remove ${label}`}>
          Remove
        </button>
      </div>
    );
  }
  return (
    <div>
      <label htmlFor={id} className="sr-only">{label}</label>
      <input id={id} className={inputClass} type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={placeholder} />
      {term.length >= 2 && (
        <ul className="mt-1 max-h-48 overflow-auto rounded-lg border bg-card text-sm" aria-label={`${label} results`}>
          {results.isLoading && <li className="p-2 text-muted-foreground">Searching…</li>}
          {results.data?.items.length === 0 && <li className="p-2 text-muted-foreground">No match in our database</li>}
          {results.data?.items.map((r) => (
            <li key={r.id}>
              <button type="button" className="w-full px-3 py-1.5 text-left hover:bg-muted" onClick={() => { onChange({ id: r.id, slug: r.slug, name: r.name }); setQ(""); }}>
                {r.name}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
