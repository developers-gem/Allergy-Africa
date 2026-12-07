import { audit } from "../modules/audit/audit.model.js";

/** Most rows one export returns. Larger exports must be narrowed with filters (the response says so). */
export const EXPORT_MAX_ROWS = 10_000;

/**
 * One CSV cell. Quotes when needed, and neutralises spreadsheet formulas: a value starting with
 * = + - @ (or a tab/carriage return) is prefixed with an apostrophe so Excel or Sheets show it as text
 * rather than running it (CSV injection).
 */
export function csvCell(value) {
  if (value === null || value === undefined) return "";
  let s = value instanceof Date ? value.toISOString() : Array.isArray(value) ? value.join("; ") : typeof value === "object" ? JSON.stringify(value) : String(value);
  if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** columns: [{ key, label, value?(row) }] */
export function toCsv(columns, rows) {
  const lines = [columns.map((c) => csvCell(c.label)).join(",")];
  for (const row of rows) lines.push(columns.map((c) => csvCell(c.value ? c.value(row) : row[c.key])).join(","));
  return `${lines.join("\r\n")}\r\n`;
}

const stamp = () => new Date().toISOString().slice(0, 10);

/**
 * Sends a CSV download and records the export in the audit log (who, which dataset, filters, rows).
 * `rows` may hold EXPORT_MAX_ROWS + 1 items: the extra one only signals truncation.
 */
export async function sendCsv(req, res, { dataset, columns, rows, filters = {} }) {
  const truncated = rows.length > EXPORT_MAX_ROWS;
  const body = toCsv(columns, truncated ? rows.slice(0, EXPORT_MAX_ROWS) : rows);
  await audit(
    "admin.data_exported",
    { actor: req.user._id, ip: req.ip, details: { dataset, rows: Math.min(rows.length, EXPORT_MAX_ROWS), truncated, filters: cleanFilters(filters) } },
    req.log,
  );
  res.set({
    "Content-Type": "text/csv; charset=utf-8",
    "Content-Disposition": `attachment; filename="allergy-africa-${dataset}-${stamp()}.csv"`,
    "Cache-Control": "no-store",
    "X-Export-Rows": String(Math.min(rows.length, EXPORT_MAX_ROWS)),
    "X-Export-Truncated": String(truncated),
    "Access-Control-Expose-Headers": "Content-Disposition, X-Export-Rows, X-Export-Truncated",
  });
  // BOM so Excel opens UTF-8 (names in African languages) correctly.
  res.send(`\uFEFF${body}`);
}

function cleanFilters(filters) {
  const out = {};
  for (const [k, v] of Object.entries(filters)) {
    if (v === undefined || v === null || v === "" || k === "page" || k === "limit") continue;
    out[k] = v instanceof Date ? v.toISOString() : v;
  }
  return out;
}
