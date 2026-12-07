import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Link } from "react-router";
import { communityAdminApi } from "@/api/services.js";
import { EmptyState } from "@/components/common/EmptyState.jsx";
import { ErrorState } from "@/components/common/ErrorState.jsx";
import { LoadingState } from "@/components/common/LoadingState.jsx";
import { Pagination } from "@/components/common/Pagination.jsx";
import { describeLogDetails, formatDateTime, LOG_ACTIONS } from "./shared.js";

/** /admin/community/log: every community moderation decision (audit entries named community.*). */
export function CommunityLogPage() {
  const [action, setAction] = useState("");
  const [page, setPage] = useState(1);
  const filters = { action: action || undefined, page, limit: 30 };
  const log = useQuery({ queryKey: ["admin-community", "log", filters], queryFn: () => communityAdminApi.log(filters), placeholderData: keepPreviousData, meta: { private: true } });

  return (
    <div className="space-y-4">
      <title>Moderation log — Administration — AllergyAfrica</title>
      <label className="text-sm">
        <span className="mr-2 font-semibold">Action</span>
        <select className="rounded-lg border bg-background px-3 py-2 text-sm" value={action} onChange={(e) => { setAction(e.target.value); setPage(1); }}>
          <option value="">All actions</option>
          {Object.entries(LOG_ACTIONS).map(([k, v]) => <option key={k} value={k.replace("community.", "")}>{v}</option>)}
        </select>
      </label>
      <div aria-busy={log.isFetching}>
        {log.isLoading ? (
          <LoadingState variant="list" label="Loading log…" />
        ) : log.error ? (
          <ErrorState error={log.error} onRetry={log.refetch} />
        ) : log.data.items.length === 0 ? (
          <EmptyState title="No moderation actions yet" />
        ) : (
          <div tabIndex={0} role="region" aria-label="Moderation log (scrolls sideways)" className="overflow-x-auto rounded-2xl border bg-card">
            <table className="w-full text-left text-sm">
              <thead className="bg-muted text-xs uppercase tracking-wider text-muted-foreground">
                <tr>
                  <th scope="col" className="px-4 py-3">When</th>
                  <th scope="col" className="px-4 py-3">Action</th>
                  <th scope="col" className="px-4 py-3">By</th>
                  <th scope="col" className="px-4 py-3">Member</th>
                  <th scope="col" className="px-4 py-3">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {log.data.items.map((e) => (
                  <tr key={e.id}>
                    <td className="whitespace-nowrap px-4 py-3 text-muted-foreground">{formatDateTime(e.createdAt)}</td>
                    <td className="px-4 py-3 font-semibold">
                      {e.details?.targetType && e.details?.targetId && e.details.targetType !== "user" ? (
                        <Link className="underline" to={`/admin/community/posts/${e.details.targetType}/${e.details.targetId}`}>{LOG_ACTIONS[e.action] ?? e.action}</Link>
                      ) : (
                        LOG_ACTIONS[e.action] ?? e.action
                      )}
                    </td>
                    <td className="px-4 py-3">{e.actor?.displayName ?? "Automatic"}</td>
                    <td className="px-4 py-3">{e.target ? <Link className="underline" to={`/admin/community/members/${e.target.id}`}>{e.target.displayName}</Link> : "—"}</td>
                    <td className="px-4 py-3 text-xs text-muted-foreground">{describeLogDetails(e.details)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <Pagination meta={log.data?.meta} onPageChange={setPage} />
      </div>
    </div>
  );
}
