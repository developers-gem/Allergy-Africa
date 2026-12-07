import { buttonClass } from "@/components/common/button.js";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useId } from "react";
import { Link, useSearchParams } from "react-router";
import { adminApi } from "@/api/services.js";
import { EmptyState } from "@/components/common/EmptyState.jsx";
import { ErrorState } from "@/components/common/ErrorState.jsx";
import { LoadingState } from "@/components/common/LoadingState.jsx";
import { Pagination } from "@/components/common/Pagination.jsx";
import { inputClass } from "@/components/form/Field.jsx";
import { useAuth } from "@/context/AuthContext.jsx";
import { REPORT_REASONS as COMMUNITY_REASONS } from "@/features/community/constants.js";
import { REPORT_REASONS as VENDOR_REASONS } from "@/features/vendors/constants.js";
import { formatDateTime } from "@/lib/utils.js";
import { AdminPageHeader } from "./ui/AdminUi.jsx";
import { DateRange } from "./ui/DateRange.jsx";
import { ExportButton } from "./ui/ExportButton.jsx";
import { pill } from "./ui/styles.js";

const TARGETS = { question: "Question", answer: "Answer", comment: "Comment", user: "Member", vendor: "Vendor listing", vendor_dish: "Vendor dish", vendor_feedback: "Vendor review" };
const STATUS = { open: ["Open", "warn"], in_review: ["In review", "info"], resolved: ["Resolved", "good"], dismissed: ["Dismissed", "muted"] };
const KEYS = ["source", "status", "priority", "from", "to"];

/** /admin/reports: every report the viewer may handle, in one list. Each is resolved on its own page. */
export function AdminReportsPage() {
  const { can } = useAuth();
  const [params, setParams] = useSearchParams();
  const f = Object.fromEntries(KEYS.map((k) => [k, params.get(k) || undefined]));
  const page = Number(params.get("page")) || 1;
  const ids = { source: useId(), status: useId(), priority: useId() };
  const set = (patch) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(patch)) v ? next.set(k, v) : next.delete(k);
    next.delete("page");
    setParams(next, { replace: true });
  };
  const setPage = (p) => {
    const next = new URLSearchParams(params);
    next.set("page", String(p));
    setParams(next);
  };
  const list = useQuery({ queryKey: ["admin-reports", f, page], queryFn: () => adminApi.reports({ ...f, page, limit: 25 }), placeholderData: keepPreviousData, meta: { private: true } });
  const sources = [can("moderation:manage") && ["community", "Community"], can("vendor:verify") && ["vendor", "Vendors"]].filter(Boolean);
  const reasonLabel = (r) => (r.source === "vendor" ? VENDOR_REASONS : COMMUNITY_REASONS)[r.reason] ?? r.reason;

  return (
    <div>
      <title>Reports — Administration — AllergyAfrica</title>
      <AdminPageHeader
        title="Report management"
        description="Reports from members about community posts, members, vendor listings, dishes and reviews, newest first. Open a report to act on it where the moderation tools are; the decision is recorded there."
        actions={<ExportButton path="/admin/reports/export.csv" query={f} />}
      />
      <div className="rounded-2xl border bg-card p-4 shadow-sm grid grid-cols-1 gap-3 min-[420px]:grid-cols-2 md:flex md:flex-wrap md:items-end [&>*:first-child]:min-[420px]:col-span-2 [&_select]:w-full md:[&_select]:w-auto">
        {sources.length > 1 && (
          <div>
            <label htmlFor={ids.source} className="mb-1 block text-xs font-semibold text-muted-foreground">Source</label>
            <select id={ids.source} className={`${inputClass} py-1.5`} value={f.source ?? "all"} onChange={(e) => set({ source: e.target.value === "all" ? "" : e.target.value })}>
              <option value="all">All sources</option>
              {sources.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </select>
          </div>
        )}
        <div>
          <label htmlFor={ids.status} className="mb-1 block text-xs font-semibold text-muted-foreground">Status</label>
          <select id={ids.status} className={`${inputClass} py-1.5`} value={f.status ?? "active"} onChange={(e) => set({ status: e.target.value === "active" ? "" : e.target.value })}>
            <option value="active">Needs attention (open or in review)</option>
            <option value="open">Open</option>
            <option value="in_review">In review</option>
            <option value="resolved">Resolved</option>
            <option value="dismissed">Dismissed</option>
            <option value="any">Any status</option>
          </select>
        </div>
        <div>
          <label htmlFor={ids.priority} className="mb-1 block text-xs font-semibold text-muted-foreground">Priority</label>
          <select id={ids.priority} className={`${inputClass} py-1.5`} value={f.priority ?? ""} onChange={(e) => set({ priority: e.target.value })}>
            <option value="">Any</option>
            <option value="high">High</option>
            <option value="normal">Normal</option>
          </select>
        </div>
        <DateRange from={f.from} to={f.to} onChange={(r) => set({ from: r.from, to: r.to })} />
      </div>

      <div className="mt-6" aria-busy={list.isFetching}>
        {list.isLoading ? (
          <LoadingState variant="list" label="Loading reports…" />
        ) : list.error ? (
          <ErrorState error={list.error} onRetry={list.refetch} />
        ) : list.data.items.length === 0 ? (
          <EmptyState title="No reports match" />
        ) : (
          <>
            <p className="mb-2 text-sm text-muted-foreground">
              {list.data.meta.total.toLocaleString()} {list.data.meta.total === 1 ? "report" : "reports"}
              {list.data.meta.bySource && Object.keys(list.data.meta.bySource).length > 1 && ` (${Object.entries(list.data.meta.bySource).map(([k, v]) => `${k}: ${v}`).join(", ")})`}
            </p>
            <ul className="space-y-2">
              {list.data.items.map((r) => (
                <li key={`${r.source}-${r.id}`} className="rounded-2xl border bg-card p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="flex flex-wrap items-center gap-2 text-xs">
                        <span className={pill(STATUS[r.status]?.[1] ?? "muted")}>{STATUS[r.status]?.[0] ?? r.status}</span>
                        {r.priority === "high" && <span className={pill("bad")}>High priority</span>}
                        <span className="text-muted-foreground">{TARGETS[r.targetType] ?? r.targetType} · {formatDateTime(r.createdAt)} · reported by {r.reporter?.displayName ?? "a member"}</span>
                      </p>
                      <p className="mt-1 font-semibold">{reasonLabel(r)}</p>
                      {r.target && <p className="mt-0.5 line-clamp-2 break-words text-sm text-muted-foreground">{r.target}</p>}
                      {r.details && <p className="mt-1 whitespace-pre-wrap break-words text-sm">“{r.details}”</p>}
                      {r.handledAt && <p className="mt-1 text-xs text-muted-foreground">Handled {formatDateTime(r.handledAt)}{r.action && r.action !== "none" ? ` · action: ${r.action.replaceAll("_", " ")}` : ""}{r.notes ? ` · ${r.notes}` : ""}</p>}
                    </div>
                    <Link to={r.link} className={buttonClass({ variant: "outline", size: "sm", className: "shrink-0" })}>Open</Link>
                  </div>
                </li>
              ))}
            </ul>
            <Pagination meta={list.data.meta} onPageChange={setPage} />
          </>
        )}
      </div>
    </div>
  );
}
