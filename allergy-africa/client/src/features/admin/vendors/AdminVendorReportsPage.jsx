import { buttonClass } from "@/components/common/button.js";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Link, useSearchParams } from "react-router";
import { vendorAdminApi } from "@/api/services.js";
import { ErrorState } from "@/components/common/ErrorState.jsx";
import { LoadingState } from "@/components/common/LoadingState.jsx";
import { Pagination } from "@/components/common/Pagination.jsx";
import { inputClass } from "@/components/form/Field.jsx";
import { MutationError } from "@/features/vendor-dashboard/shared.jsx";
import { formatDate, REPORT_REASONS } from "@/features/vendors/constants.js";

const ACTIONS = { none: "No action needed", vendor_contacted: "Vendor contacted", listing_corrected: "Listing corrected", claims_disputed: "Dish marked disputed", listing_suspended: "Listing suspended", feedback_hidden: "Feedback hidden" };

function ReportItem({ report }) {
  const qc = useQueryClient();
  const [action, setAction] = useState("none");
  const [notes, setNotes] = useState("");
  const update = useMutation({
    mutationFn: (status) => vendorAdminApi.updateReport(report.id, { status, action, notes }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["admin-vendor-reports"] }),
  });
  const open = ["open", "in_review"].includes(report.status);
  return (
    <li className="rounded-xl border p-4 text-sm">
      <p className="text-xs text-muted-foreground">
        {report.priority === "high" && <b className="text-destructive">High priority · </b>}
        {formatDate(report.createdAt)} · {report.status.replace("_", " ")} · reported by {report.reporter?.displayName ?? "former member"}
      </p>
      <p className="mt-1 font-semibold">
        <Link className="hover:underline" to={`/admin/vendors/${report.vendor.id}`}>{report.vendor.name ?? "Listing"}</Link>
        {report.dish?.name && ` · ${report.dish.name}`} · {REPORT_REASONS[report.reason]}
      </p>
      <p className="mt-1 whitespace-pre-line">{report.details}</p>
      {report.feedback && <p className="mt-1 rounded bg-muted p-2 text-xs">Reported feedback: {report.feedback.text}</p>}
      {report.resolution && <p className="mt-2 text-xs">Closed by {report.resolution.by?.displayName}: {ACTIONS[report.resolution.action]} — {report.resolution.notes}</p>}
      {open && (
        <div className="mt-3 grid gap-2 sm:grid-cols-[auto_1fr]">
          <select aria-label="Action taken" className={inputClass} value={action} onChange={(e) => setAction(e.target.value)}>
            {Object.entries(ACTIONS).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
          </select>
          <input aria-label="What was done" className={inputClass} placeholder="What was done (required to close)" value={notes} onChange={(e) => setNotes(e.target.value)} />
          <div className="flex flex-wrap gap-2 sm:col-span-2">
            {report.status === "open" && <button type="button" className={buttonClass({ variant: "outline", size: "sm" })} onClick={() => update.mutate("in_review")}>Mark in review</button>}
            <button type="button" className="rounded-full bg-foreground px-3 py-1 text-xs font-semibold text-background" onClick={() => update.mutate("resolved")}>Resolve</button>
            <button type="button" className={buttonClass({ variant: "outline", size: "sm" })} onClick={() => update.mutate("dismissed")}>Dismiss</button>
          </div>
          <div className="sm:col-span-2"><MutationError error={update.error} /></div>
        </div>
      )}
    </li>
  );
}

/** /admin/vendors/reports — reported listings, dishes and feedback; allergic reactions first. */
export function AdminVendorReportsPage() {
  const [params, setParams] = useSearchParams();
  const status = params.get("status") ?? "";
  const vendor = params.get("vendor") ?? undefined;
  const page = Number(params.get("page")) || 1;
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ["admin-vendor-reports", status, vendor, page],
    queryFn: () => vendorAdminApi.reports({ status: status || undefined, vendor, page, limit: 20 }),
    meta: { private: true },
  });
  return (
    <div className="space-y-4">
      <Link to="/admin/vendors" className="text-sm font-semibold text-primary-ink">← Vendor queues</Link>
      <h2 className="font-display text-2xl">Vendor reports</h2>
      <label className="text-sm">
        <span className="mr-2">Show</span>
        <select className="rounded-lg border px-3 py-1.5" value={status} onChange={(e) => setParams(e.target.value ? { status: e.target.value } : {}, { replace: true })}>
          <option value="">Open and in review</option>
          <option value="resolved">Resolved</option>
          <option value="dismissed">Dismissed</option>
        </select>
      </label>
      {isLoading ? <LoadingState variant="list" label="Loading reports…" /> : error ? <ErrorState error={error} onRetry={refetch} /> : data.items.length === 0 ? (
        <p className="text-sm text-muted-foreground">No reports here.</p>
      ) : (
        <>
          <ul className="space-y-3">{data.items.map((r) => <ReportItem key={r.id} report={r} />)}</ul>
          <Pagination meta={data.meta} onPageChange={(p) => setParams({ ...(status ? { status } : {}), page: String(p) }, { replace: true })} />
        </>
      )}
    </div>
  );
}
