/** Lowercase and strip diacritics/tone marks so "Ọbẹ̀ ẹ̀gúsí" matches "obe egusi". */
export function normalizeText(value) {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/\p{M}+/gu, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

export function slugify(value) {
  return normalizeText(value)
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

export function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Case/diacritic-insensitive "contains" regex for search terms (escaped, length-capped). */
export function searchRegex(term) {
  return new RegExp(escapeRegex(normalizeText(term).slice(0, 100)), "i");
}
