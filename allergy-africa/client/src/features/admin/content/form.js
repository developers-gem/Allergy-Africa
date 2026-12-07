/** Converts between admin API records and editor form state (refs are { id, label } in the form, ids in the API). */

export function emptyValue(field) {
  if (field.default !== undefined) return field.default;
  switch (field.kind) {
    case "list":
    case "refs":
    case "tags":
    case "countries":
    case "regions":
      return [];
    case "ref":
    case "language":
      return null;
    case "checkbox":
      return false;
    case "number":
      return 0;
    default:
      return field.nullable ? null : "";
  }
}

export const emptyItem = (fields) => Object.fromEntries(fields.map((f) => [f.name, emptyValue(f)]));

export function toFormState(fields, record) {
  return Object.fromEntries(fields.map((f) => [f.name, fromRecord(f, record?.[f.name])]));
}

function fromRecord(field, value) {
  if (value === undefined || value === null) return emptyValue(field);
  if (field.kind === "list") return value.map((item) => Object.fromEntries(field.fields.map((f) => [f.name, fromRecord(f, item[f.name])])));
  return value;
}

export function toPayload(fields, state) {
  return Object.fromEntries(fields.map((f) => [f.name, toApi(f, state[f.name])]));
}

function toApi(field, value) {
  switch (field.kind) {
    case "ref":
      return value?.id ?? null;
    case "refs":
      return (value ?? []).map((v) => v.id);
    case "list":
      return (value ?? []).map((item) => Object.fromEntries(field.fields.map((f) => [f.name, toApi(f, item[f.name])])));
    case "language":
      return value ? String(value).trim().toLowerCase() : field.default ?? null;
    case "number":
      return Number(value) || 0;
    case "tags":
      return (value ?? []).map((t) => t.trim()).filter(Boolean);
    case "text":
      return field.nullable && !value?.trim() ? null : value ?? "";
    default:
      return value;
  }
}

/** Server validation details grouped by top-level field: { ingredients: ["0.displayName: Too small"] }. */
export function groupErrors(error) {
  const out = {};
  for (const d of error?.details ?? []) {
    const [head, ...rest] = String(d.path ?? "").split(".");
    (out[head || "_"] ??= []).push(rest.length ? `${rest.join(".")}: ${d.message}` : d.message);
  }
  return out;
}
