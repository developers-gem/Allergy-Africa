import { buttonClass } from "@/components/common/button.js";
import { useQuery } from "@tanstack/react-query";
import { Link, useSearchParams } from "react-router";
import { ExportButton } from "@/features/admin/ui/ExportButton.jsx";
import { vendorAdminApi } from "@/api/services.js";
import { ErrorState } from "@/components/common/ErrorState.jsx";
import { TableScroll } from "@/components/common/TableScroll.jsx";
import { LoadingState } from "@/components/common/LoadingState.jsx";
import { Pagination } from "@/components/common/Pagination.jsx";
import { SearchInput } from "@/components/common/SearchInput.jsx";
import { useAuth } from "@/context/AuthContext.jsx";
import { StatusPill } from "@/features/vendor-dashboard/shared.jsx";
import { formatDate, IDENTITY_STATUS, typeLabel } from "@/features/vendors/constants.js";
import { cn } from "@/lib/utils.js";

const QUEUES = [
  { key: "pending", label: "Waiting for review", filter: { status: "pending" }, count: "pending" },
  { key: "identity", label: "Identity requests", filter: { identity: "pending" }, count: "identityPending" },
  { key: "claims", label: "Dish checks requested", filter: { claims: "check_requested" }, count: "claimChecksRequested" },
  { key: "changed", label: "Changed after check", filter: { claims: "changed_after_check" } },
  { key: "disputed", label: "Disputed dishes", filter: { claims: "disputed" } },
  { key: "featured", label: "Featured", filter: { featured: "true" }, count: "featured" },
  { key: "suspended", label: "Suspended", filter: { status: "suspended" }, count: "suspended" },
  { key: "all", label: "All listings", filter: {} },
];

/** /admin/vendors: review queues for listings, identity and dish checks. */
export function AdminVendorsPage() {
  const { can } = useAuth();
  const [params, setParams] = useSearchParams();
  const queue = QUEUES.find((x) => x.key === params.get("queue")) ?? (can("vendor:verify") ? QUEUES[0] : QUEUES[2]);
  const q = params.get("q") ?? "";
  const page = Number(params.get("page")) || 1;
  const summary = useQuery({ queryKey: ["admin-vendors", "summary"], queryFn: vendorAdminApi.summary, meta: { private: true } });
  const list = useQuery({ queryKey: ["admin-vendors", queue.key, q, page], queryFn: () => vendorAdminApi.list({ ...queue.filter, q: q || undefined, page, limit: 20 }), meta: { private: true } });
  const go = (patch) => setParams((prev) => {
    const next = new URLSearchParams(prev);
    for (const [k, v] of Object.entries(patch)) (v ? next.set(k, v) : next.delete(k));
    return next;
  }, { replace: true });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-display text-2xl">Vendors</h2>
        <div className="flex flex-wrap items-start gap-2">
        <ExportButton path="/admin/vendors/export.csv" query={{ ...queue.filter, q: q || undefined }} label="Export this list (CSV)" />
        {can("vendor:verify") && (
          <Link to="/admin/vendors/reports" className={buttonClass({ variant: "outline", size: "sm" })}>
            Reports{summary.data ? ` (${summary.data.openReports} open${summary.data.highPriorityReports ? `, ${summary.data.highPriorityReports} high priority` : ""})` : ""}
          </Link>
        )}
        </div>
      </div>
      <nav aria-label="Vendor queues" className="flex flex-wrap gap-2">
        {QUEUES.map((x) => (
          <button key={x.key} type="button" aria-pressed={queue.key === x.key} onClick={() => go({ queue: x.key, page: "" })}
            className={cn("rounded-full border px-3 py-1 text-sm", queue.key === x.key ? "border-foreground bg-foreground text-background" : "border-border")}>
            {x.label}{x.count && summary.data ? ` (${summary.data[x.count]})` : ""}
          </button>
        ))}
      </nav>
      <SearchInput size="sm" label="Search listings" value={q} onChange={(v) => go({ q: v, page: "" })} placeholder="Search by name, city or dish…" />
      {list.isLoading ? (
        <LoadingState variant="list" label="Loading listings…" />
      ) : list.error ? (
        <ErrorState error={list.error} onRetry={list.refetch} />
      ) : list.data.items.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nothing in this queue.</p>
      ) : (
        <>
          <TableScroll label="Vendor listings">
          <table className="w-full text-sm">
            <thead className="bg-muted/60 text-left text-xs uppercase tracking-wider text-muted-foreground">
              <tr><th className="px-4 py-2">Listing</th><th>Owner</th><th>Status</th><th>Identity</th><th>Reports</th></tr>
            </thead>
            <tbody>
              {list.data.items.map((v) => (
                <tr key={v.id} className="border-t align-top">
                  <td className="px-4 py-2">
                    <Link className="font-semibold hover:underline" to={`/admin/vendors/${v.id}`}>{v.name}</Link>
                    <div className="text-xs text-muted-foreground">{typeLabel(v.type)} · {v.city}{v.country ? `, ${v.country.name}` : ""} · {v.dishCount} dishes, {v.checkedDishCount} checked</div>
                  </td>
                  <td className="px-4 py-2">{v.owner?.displayName ?? "—"}</td>
                  <td className="px-4 py-2"><StatusPill status={v.listing.status} />{v.listing.submittedAt && v.listing.status === "pending" && <div className="text-xs text-muted-foreground">since {formatDate(v.listing.submittedAt)}</div>}{v.featuredActive && <div className="text-xs">Featured</div>}</td>
                  <td className="px-4 py-2">{IDENTITY_STATUS[v.identityStatus]}</td>
                  <td className="px-4 py-2">{v.openReports || "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
          </TableScroll>
          <Pagination meta={list.data.meta} onPageChange={(p) => go({ page: String(p) })} />
        </>
      )}
    </div>
  );
}
