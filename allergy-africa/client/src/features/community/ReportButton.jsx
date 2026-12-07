import { buttonClass } from "@/components/common/button.js";
import { useMutation } from "@tanstack/react-query";
import { useId, useState } from "react";
import { communityApi } from "@/api/services.js";
import { inputClass } from "@/components/form/Field.jsx";
import { REPORT_REASONS } from "./constants.js";

/** "Report" link that opens a short form. Dangerous misinformation is listed first. */
export function ReportButton({ targetType, targetId, label = "Report" }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("dangerous_misinformation");
  const [details, setDetails] = useState("");
  const ids = { reason: useId(), details: useId() };
  const send = useMutation({ mutationFn: () => communityApi.report({ targetType, targetId, reason, details }) });

  if (send.isSuccess) return <span role="status" className="text-xs text-muted-foreground">Reported. Thank you.</span>;
  if (!open)
    return (
      <button type="button" className="text-xs font-semibold text-muted-foreground hover:text-destructive" onClick={() => setOpen(true)}>
        {label}
      </button>
    );
  return (
    <form
      className="mt-2 w-full space-y-2 rounded-xl border bg-card p-3 text-sm"
      aria-label={`Report this ${targetType}`}
      onSubmit={(e) => {
        e.preventDefault();
        send.mutate();
      }}
    >
      <label htmlFor={ids.reason} className="block text-xs font-semibold">What's wrong?</label>
      <select id={ids.reason} className={inputClass} value={reason} onChange={(e) => setReason(e.target.value)}>
        {Object.entries(REPORT_REASONS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
      </select>
      <label htmlFor={ids.details} className="block text-xs font-semibold">Details (optional)</label>
      <textarea id={ids.details} className={inputClass} rows={2} maxLength={1000} value={details} onChange={(e) => setDetails(e.target.value)} placeholder="e.g. Crayfish is a shellfish, so this is wrong." />
      {send.error && <p role="alert" className="text-xs text-destructive">{send.error.message}</p>}
      <div className="flex gap-3">
        <button className={buttonClass({ variant: "danger", size: "sm" })} disabled={send.isPending}>
          Send report
        </button>
        <button type="button" className="text-xs" onClick={() => setOpen(false)}>Cancel</button>
      </div>
    </form>
  );
}
