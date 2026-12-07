import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Link, useSearchParams } from "react-router";
import { communityAdminApi } from "@/api/services.js";
import { EmptyState } from "@/components/common/EmptyState.jsx";
import { ErrorState } from "@/components/common/ErrorState.jsx";
import { LoadingState } from "@/components/common/LoadingState.jsx";
import { Pagination } from "@/components/common/Pagination.jsx";
import { SearchInput } from "@/components/common/SearchInput.jsx";
import { cn } from "@/lib/utils.js";
import { formatDateTime, STANDING } from "./shared.js";

/** /admin/community/members: restricted members by default, or search everyone. */
export function CommunityMembersPage() {
  const [params, setParams] = useSearchParams();
  const standing = params.get("standing") === "all" ? "all" : "restricted";
  const q = params.get("q") ?? "";
  const page = Number(params.get("page")) || 1;
  const filters = { standing, q: q || undefined, page, limit: 20 };
  const list = useQuery({ queryKey: ["admin-community", "members", filters], queryFn: () => communityAdminApi.members(filters), placeholderData: keepPreviousData, meta: { private: true } });
  const go = (patch) =>
    setParams((prev) => {
      const next = new URLSearchParams(prev);
      for (const [k, v] of Object.entries(patch)) (v ? next.set(k, v) : next.delete(k));
      return next;
    }, { replace: true });

  return (
    <div className="space-y-4">
      <title>Community members — Administration — AllergyAfrica</title>
      <div className="flex flex-wrap gap-2">
        {[["restricted", "Restricted"], ["all", "All members"]].map(([k, label]) => (
          <button key={k} type="button" aria-pressed={standing === k} onClick={() => go({ standing: k === "restricted" ? "" : k, page: "" })}
            className={cn("rounded-full border px-3 py-1 text-sm", standing === k ? "border-foreground bg-foreground text-background" : "border-border")}>
            {label}
          </button>
        ))}
      </div>
      <SearchInput size="sm" label="Search members" value={q} onChange={(v) => go({ q: v, page: "" })} placeholder="Display name…" />
      <div aria-busy={list.isFetching}>
        {list.isLoading ? (
          <LoadingState variant="list" label="Loading members…" />
        ) : list.error ? (
          <ErrorState error={list.error} onRetry={list.refetch} />
        ) : list.data.items.length === 0 ? (
          <EmptyState title={standing === "restricted" ? "No restricted members" : "No members found"} />
        ) : (
          <div tabIndex={0} role="region" aria-label="Members (scrolls sideways)" className="overflow-x-auto rounded-2xl border bg-card">
            <table className="w-full text-left text-sm">
              <thead className="bg-muted text-xs uppercase tracking-wider text-muted-foreground">
                <tr>
                  <th scope="col" className="px-4 py-3">Member</th>
                  <th scope="col" className="px-4 py-3">Role</th>
                  <th scope="col" className="px-4 py-3">Community standing</th>
                  <th scope="col" className="px-4 py-3">Account</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {list.data.items.map((m) => (
                  <tr key={m.id}>
                    <td className="px-4 py-3"><Link className="font-semibold underline" to={`/admin/community/members/${m.id}`}>{m.displayName}</Link></td>
                    <td className="px-4 py-3">{m.role}</td>
                    <td className="px-4 py-3">
                      {STANDING[m.standing.status]}
                      {m.standing.until && <span className="text-muted-foreground"> until {formatDateTime(m.standing.until)}</span>}
                    </td>
                    <td className="px-4 py-3">{m.accountStatus}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <Pagination meta={list.data?.meta} onPageChange={(n) => go({ page: String(n) })} />
      </div>
    </div>
  );
}
