import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useSearchParams } from "react-router";
import { communityAdminApi } from "@/api/services.js";
import { EmptyState } from "@/components/common/EmptyState.jsx";
import { ErrorState } from "@/components/common/ErrorState.jsx";
import { LoadingState } from "@/components/common/LoadingState.jsx";
import { Pagination } from "@/components/common/Pagination.jsx";
import { REPORT_REASONS } from "@/features/community/constants.js";
import { ReportRow } from "./ReportRow.jsx";
import { TYPE_SINGULAR } from "./shared.js";

const select = "rounded-lg border bg-background px-3 py-2 text-sm";

/** /admin/community/reports: high priority first, then oldest first. */
export function CommunityReportsPage() {
  const [params, setParams] = useSearchParams();
  const get = (k, d = "") => params.get(k) ?? d;
  const filters = { status: get("status", "active"), priority: get("priority") || undefined, reason: get("reason") || undefined, targetType: get("targetType") || undefined, page: Number(get("page")) || 1, limit: 20 };
  const list = useQuery({ queryKey: ["admin-community", "reports", filters], queryFn: () => communityAdminApi.reports(filters), placeholderData: keepPreviousData, meta: { private: true } });
  const go = (patch) =>
    setParams((prev) => {
      const next = new URLSearchParams(prev);
      for (const [k, v] of Object.entries(patch)) (v ? next.set(k, v) : next.delete(k));
      return next;
    }, { replace: true });

  return (
    <div className="space-y-4">
      <title>Community reports — Administration — AllergyAfrica</title>
      <div className="flex flex-wrap gap-3">
        <label className="text-sm">
          <span className="mr-2 font-semibold">Status</span>
          <select className={select} value={filters.status} onChange={(e) => go({ status: e.target.value, page: "" })}>
            <option value="active">Open and in review</option>
            <option value="open">Open</option>
            <option value="in_review">In review</option>
            <option value="resolved">Resolved</option>
            <option value="dismissed">Dismissed</option>
          </select>
        </label>
        <label className="text-sm">
          <span className="mr-2 font-semibold">Priority</span>
          <select className={select} value={filters.priority ?? ""} onChange={(e) => go({ priority: e.target.value, page: "" })}>
            <option value="">Any</option>
            <option value="high">High</option>
            <option value="normal">Normal</option>
          </select>
        </label>
        <label className="text-sm">
          <span className="mr-2 font-semibold">Reason</span>
          <select className={select} value={filters.reason ?? ""} onChange={(e) => go({ reason: e.target.value, page: "" })}>
            <option value="">Any</option>
            {Object.entries(REPORT_REASONS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </label>
        <label className="text-sm">
          <span className="mr-2 font-semibold">Reported</span>
          <select className={select} value={filters.targetType ?? ""} onChange={(e) => go({ targetType: e.target.value, page: "" })}>
            <option value="">Anything</option>
            {Object.entries(TYPE_SINGULAR).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </label>
      </div>
      <div aria-busy={list.isFetching}>
        {list.isLoading ? (
          <LoadingState variant="list" label="Loading reports…" />
        ) : list.error ? (
          <ErrorState error={list.error} onRetry={list.refetch} />
        ) : list.data.items.length === 0 ? (
          <EmptyState title="No reports" />
        ) : (
          <ul className="space-y-3">{list.data.items.map((r) => <ReportRow key={r.id} report={r} />)}</ul>
        )}
        <Pagination meta={list.data?.meta} onPageChange={(n) => go({ page: String(n) })} />
      </div>
    </div>
  );
}
