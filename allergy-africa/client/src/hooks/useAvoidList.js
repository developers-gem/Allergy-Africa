import { useCallback, useSyncExternalStore } from "react";

const KEY = "aa.avoid";
const listeners = new Set();

function read() {
  try {
    const value = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(value) ? value.filter((v) => typeof v === "string") : [];
  } catch {
    return [];
  }
}

let snapshot = typeof window === "undefined" ? [] : read();

function write(next) {
  snapshot = next;
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    /* storage unavailable: keep the in-memory list */
  }
  listeners.forEach((l) => l());
}

/** The "I avoid" allergen selection, shared across pages and remembered on this device. */
export function useAvoidList() {
  const avoid = useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => snapshot,
    () => [],
  );
  const toggle = useCallback((slug) => write(snapshot.includes(slug) ? snapshot.filter((s) => s !== slug) : [...snapshot, slug]), []);
  const clear = useCallback(() => write([]), []);
  const replace = useCallback((slugs) => write([...new Set(slugs)]), []);
  return { avoid, toggle, clear, replace };
}
