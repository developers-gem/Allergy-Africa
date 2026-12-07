import { useCallback, useState } from "react";

/** Checkbox selection for bulk actions on the current page of a list. */
export function useSelection() {
  const [ids, setIds] = useState(() => new Set());
  const toggle = useCallback((id) => setIds((prev) => {
    const next = new Set(prev);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    return next;
  }), []);
  const setAll = useCallback((list, on) => setIds(on ? new Set(list) : new Set()), []);
  const clear = useCallback(() => setIds(new Set()), []);
  return { ids: [...ids], has: (id) => ids.has(id), toggle, setAll, clear, size: ids.size };
}

/** Summarises a bulk result ({ succeeded, failed, results }) for a status message. */
export function bulkMessage(result, verb = "Updated") {
  if (!result) return null;
  const failed = result.results?.filter((r) => !r.ok) ?? [];
  const reasons = [...new Set(failed.map((r) => r.message))].slice(0, 2).join(" ");
  return `${verb} ${result.succeeded ?? result.updated ?? 0}.${failed.length ? ` ${failed.length} skipped: ${reasons}` : ""}`;
}
