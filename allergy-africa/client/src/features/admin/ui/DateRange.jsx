import { useId } from "react";
import { inputClass } from "@/components/form/Field.jsx";
import { daysAgo, today } from "./dates.js";


/** From/to dates (UTC days, both inclusive) with quick presets. Empty means "no limit". */
export function DateRange({ from, to, onChange, presets = [7, 30, 90, 365], allowEmpty = true }) {
  const ids = { from: useId(), to: useId() };
  return (
    <fieldset className="flex flex-wrap items-end gap-2">
      <legend className="sr-only">Date range</legend>
      <div>
        <label htmlFor={ids.from} className="mb-1 block text-xs font-semibold text-muted-foreground">From</label>
        <input id={ids.from} type="date" className={`${inputClass} py-1.5`} value={from ?? ""} max={to || undefined} onChange={(e) => onChange({ from: e.target.value || undefined, to })} />
      </div>
      <div>
        <label htmlFor={ids.to} className="mb-1 block text-xs font-semibold text-muted-foreground">To</label>
        <input id={ids.to} type="date" className={`${inputClass} py-1.5`} value={to ?? ""} min={from || undefined} onChange={(e) => onChange({ from, to: e.target.value || undefined })} />
      </div>
      <div className="flex flex-wrap gap-1 pb-1">
        {presets.map((n) => (
          <button key={n} type="button" className="rounded-full border px-3 py-1 text-xs hover:border-foreground" onClick={() => onChange({ from: daysAgo(n - 1), to: today() })}>
            {n === 365 ? "12 months" : `${n} days`}
          </button>
        ))}
        {allowEmpty && (from || to) && (
          <button type="button" className="rounded-full px-3 py-1 text-xs underline" onClick={() => onChange({ from: undefined, to: undefined })}>
            Any date
          </button>
        )}
      </div>
    </fieldset>
  );
}
