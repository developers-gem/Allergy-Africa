import { buttonClass } from "@/components/common/button.js";
import { useState } from "react";
import { downloadCsv } from "@/api/services.js";

/** Downloads the current list as CSV with the same filters. The server checks access and audits it. */
export function ExportButton({ path, query, label = "Export CSV" }) {
  const [state, setState] = useState({ busy: false, message: null, error: null });
  const run = async () => {
    setState({ busy: true, message: null, error: null });
    try {
      const { rows, truncated } = await downloadCsv(path, query);
      setState({ busy: false, error: null, message: truncated ? `Downloaded the first ${rows.toLocaleString()} rows. Narrow the filters to export the rest.` : `Downloaded ${rows.toLocaleString()} ${rows === 1 ? "row" : "rows"}.` });
    } catch (err) {
      setState({ busy: false, message: null, error: err.message });
    }
  };
  return (
    <span className="inline-flex flex-col items-end gap-1">
      <button type="button" onClick={run} disabled={state.busy} className={buttonClass({ variant: "outline" })}>
        {state.busy ? "Preparing…" : label}
      </button>
      {state.message && <span role="status" className="text-xs text-muted-foreground">{state.message}</span>}
      {state.error && <span role="alert" className="text-xs text-destructive">{state.error}</span>}
    </span>
  );
}
