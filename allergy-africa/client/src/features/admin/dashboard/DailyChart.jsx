import { useId, useState } from "react";

const H = 160;

/**
 * One measure per day as thin bars (one series: the title names it, no legend). Hovering or focusing a
 * bar shows its date and value; "Show as table" gives the same numbers as text.
 */
export function DailyChart({ title, days, metric, format = (v) => v.toLocaleString() }) {
  const [hover, setHover] = useState(null);
  const [table, setTable] = useState(false);
  const titleId = useId();
  const values = days.map((d) => d[metric] ?? 0);
  const max = Math.max(...values, 0);
  const total = values.reduce((a, b) => a + b, 0);
  const n = days.length || 1;
  const W = Math.max(n * 12, 300);
  const slot = W / n;
  const bar = Math.max(2, Math.min(18, slot - 2)); // 2px surface gap between bars
  const top = max || 1;
  const active = hover !== null ? days[hover] : null;

  return (
    <figure className="rounded-2xl border bg-card p-4" aria-labelledby={titleId}>
      <figcaption className="flex flex-wrap items-baseline justify-between gap-2">
        <span id={titleId} className="text-sm font-semibold">{title}</span>
        <span className="text-xs text-muted-foreground">
          Total {format(total)} · peak {format(max)}
          <button type="button" className="ml-3 underline" onClick={() => setTable((t) => !t)} aria-pressed={table}>{table ? "Show chart" : "Show as table"}</button>
        </span>
      </figcaption>
      {table ? (
        <div tabIndex={0} role="region" aria-label={`${title} table`} className="mt-3 max-h-64 overflow-auto">
          <table className="w-full text-sm">
            <thead><tr className="text-left text-xs text-muted-foreground"><th className="py-1">Date</th><th className="py-1 text-right">{title}</th></tr></thead>
            <tbody>
              {days.map((d) => <tr key={d.day} className="border-t"><td className="py-1">{d.day}</td><td className="py-1 text-right tabular-nums">{format(d[metric] ?? 0)}</td></tr>)}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="relative mt-3">
          <p className="h-5 text-xs" aria-live="polite">{active ? <><span className="text-muted-foreground">{active.day}:</span> <b className="tabular-nums">{format(active[metric] ?? 0)}</b></> : <span className="text-muted-foreground">Hover a bar for its value</span>}</p>
          <svg viewBox={`0 0 ${W} ${H + 18}`} className="h-44 w-full" preserveAspectRatio="none" role="img" aria-label={`${title}, by day: total ${format(total)}, highest ${format(max)}`} onMouseLeave={() => setHover(null)}>
            <line x1="0" x2={W} y1={H} y2={H} className="stroke-border" strokeWidth="1" />
            <line x1="0" x2={W} y1={H / 2} y2={H / 2} className="stroke-border" strokeWidth="1" strokeDasharray="2 4" />
            {days.map((d, i) => {
              const v = d[metric] ?? 0;
              const h = v ? Math.max(2, (v / top) * (H - 4)) : 0;
              const x = i * slot + (slot - bar) / 2;
              return (
                <g key={d.day} onMouseEnter={() => setHover(i)}>
                  {/* Hit target bigger than the mark. */}
                  <rect x={i * slot} y="0" width={slot} height={H} fill="transparent" />
                  {h > 0 && <rect x={x} y={H - h} width={bar} height={h} rx={Math.min(4, bar / 2)} className={hover === i ? "fill-foreground" : "fill-primary"} />}
                </g>
              );
            })}
          </svg>
          <div className="flex justify-between text-[11px] text-muted-foreground">
            <span>{days[0]?.day}</span>
            <span>{days.at(-1)?.day}</span>
          </div>
        </div>
      )}
    </figure>
  );
}
