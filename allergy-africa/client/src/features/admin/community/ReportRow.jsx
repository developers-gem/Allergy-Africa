import { buttonClass } from "@/components/common/button.js";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useId, useState } from "react";
import { Link } from "react-router";
import { communityAdminApi } from "@/api/services.js";
import { inputClass } from "@/components/form/Field.jsx";
import { REPORT_REASONS, REPORT_STATUS } from "@/features/community/constants.js";
import { cn } from "@/lib/utils.js";
import { formatDateTime, REPORT_ACTIONS, reportTargetPath, TYPE_SINGULAR } from "./shared.js";

/** One report, with a form to mark it in review, resolve or dismiss it (notes required to close). */
export function ReportRow({ report: r, showTarget = true }) {
  const qc = useQueryClient();
  const ids = { status: useId(), action: useId(), notes: useId() };
  const open = ["open", "in_review"].includes(r.status);
  const [f, setF] = useState({ status: r.status === "open" ? "in_review" : "resolved", action: "none", notes: "" });
  const save = useMutation({
    mutationFn: () => communityAdminApi.updateReport(r.id, f),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["admin-community"] }),
  });
  const errors = save.error?.fieldErrors?.() ?? {};
  return (
    <li className={cn("rounded-2xl border bg-card p-4", r.priority === "high" && open && "border-destructive/60")}>
      <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        {r.priority === "high" && <span className="rounded-full bg-destructive/15 px-2 font-semibold text-destructive">High priority</span>}
        <span className="font-semibold text-foreground">{REPORT_REASONS[r.reason] ?? r.reason}</span>
        <span>· {REPORT_STATUS[r.status]}</span>
        <span>· by {r.reporter?.displayName ?? "former member"}</span>
        <span>· {formatDateTime(r.createdAt)}</span>
      </div>
      {showTarget && (
        <p className="mt-1 text-sm">
          Reported {TYPE_SINGULAR[r.targetType]}{r.targetAuthor ? ` by ${r.targetAuthor.displayName}` : ""}:{" "}
          <Link to={reportTargetPath(r)} className="font-semibold underline">{r.excerpt || "review"}</Link>
        </p>
      )}
      {r.details && <p className="mt-1 whitespace-pre-line text-sm">“{r.details}”</p>}
      {!open && (
        <p className="mt-1 text-xs text-muted-foreground">
          {REPORT_ACTIONS[r.action] ?? r.action}{r.resolutionNotes ? ` — ${r.resolutionNotes}` : ""} · {formatDateTime(r.handledAt)}
        </p>
      )}
      {open && (
        <form className="mt-3 grid gap-2 sm:grid-cols-[10rem_14rem_1fr_auto] sm:items-end" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
          <div>
            <label htmlFor={ids.status} className="text-xs font-semibold">Status</label>
            <select id={ids.status} className={inputClass} value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })}>
              <option value="in_review">In review</option>
              <option value="resolved">Resolved</option>
              <option value="dismissed">Dismissed</option>
            </select>
          </div>
          <div>
            <label htmlFor={ids.action} className="text-xs font-semibold">Action taken</label>
            <select id={ids.action} className={inputClass} value={f.action} onChange={(e) => setF({ ...f, action: e.target.value })}>
              {Object.entries(REPORT_ACTIONS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor={ids.notes} className="text-xs font-semibold">Notes{f.status !== "in_review" && " (required)"}</label>
            <input id={ids.notes} className={inputClass} maxLength={2000} value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} />
          </div>
          <button className={buttonClass()} disabled={save.isPending}>Update</button>
          {save.error && <p role="alert" className="text-xs text-destructive sm:col-span-4">{errors.notes ?? save.error.message}</p>}
        </form>
      )}
      {open && <p className="mt-2 text-xs text-muted-foreground">Updating the report records what you decided. To act on the content itself, use the post&apos;s moderation page.</p>}
    </li>
  );
}
