export const input = "w-full rounded-lg border bg-background px-3 py-2 text-sm outline-none focus:border-primary";
export const button = "rounded-full border px-4 py-1.5 text-sm font-semibold hover:border-foreground disabled:opacity-50";
export const primary = "rounded-full bg-foreground px-4 py-1.5 text-sm font-semibold text-background disabled:opacity-50";
export const pct = (part, total) => (total ? Math.round((part / total) * 100) : 0);
export const date = (v) => (v ? new Date(v).toLocaleDateString() : "");
export const codes = (text) =>
  text
    .split(/[\s,]+/)
    .map((c) => c.trim().toUpperCase())
    .filter(Boolean);
