/**
 * Splits text into plain and flagged segments so screened sentences can be highlighted.
 * Excerpts are matched literally; overlapping and missing excerpts are ignored.
 * @returns {{ text: string, flag?: object }[]}
 */
export function highlightSegments(text, flags = []) {
  const ranges = [];
  for (const flag of flags) {
    if (!flag.excerpt || flag.kind === "links") continue;
    const start = text.indexOf(flag.excerpt);
    if (start < 0) continue;
    const end = start + flag.excerpt.length;
    if (ranges.some((r) => start < r.end && end > r.start)) continue;
    ranges.push({ start, end, flag });
  }
  ranges.sort((a, b) => a.start - b.start);
  const out = [];
  let at = 0;
  for (const r of ranges) {
    if (r.start > at) out.push({ text: text.slice(at, r.start) });
    out.push({ text: text.slice(r.start, r.end), flag: r.flag });
    at = r.end;
  }
  if (at < text.length) out.push({ text: text.slice(at) });
  return out;
}
