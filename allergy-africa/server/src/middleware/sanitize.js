/**
 * Removes keys that start with "$" or contain "." from JSON bodies (Mongo operator injection).
 * Query strings are covered by zod validation + mongoose sanitizeFilter.
 */
function clean(value, depth = 0) {
  if (depth > 20 || value === null || typeof value !== "object") return value;
  if (Array.isArray(value)) return value.map((v) => clean(v, depth + 1));
  const out = {};
  for (const [key, v] of Object.entries(value)) {
    if (key.startsWith("$") || key.includes(".") || key === "__proto__" || key === "constructor") continue;
    out[key] = clean(v, depth + 1);
  }
  return out;
}

export function sanitizeBody(req, _res, next) {
  if (req.body && typeof req.body === "object") req.body = clean(req.body);
  next();
}
