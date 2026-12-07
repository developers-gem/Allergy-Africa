import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useId, useState } from "react";
import { adminApi } from "@/api/services.js";
import { EmptyState } from "@/components/common/EmptyState.jsx";
import { ErrorState } from "@/components/common/ErrorState.jsx";
import { LoadingState } from "@/components/common/LoadingState.jsx";
import { Pagination } from "@/components/common/Pagination.jsx";
import { inputClass } from "@/components/form/Field.jsx";
import { formatDateTime } from "@/lib/utils.js";
import { AUDIT_ACTIONS, AUDIT_FAMILIES, describeAuditDetails } from "./auditLabels.js";
import { AdminPageHeader } from "./ui/AdminUi.jsx";
import { DateRange } from "./ui/DateRange.jsx";
import { ExportButton } from "./ui/ExportButton.jsx";

/** /admin/audit: who did what and when. Read-only; nobody can edit or delete entries. */
export function AuditLogPage() {
  const [f, setF] = useState({ prefix: "", action: "", user: "", from: undefined, to: undefined });
  const [page, setPage] = useState(1);
  const ids = { family: useId(), action: useId(), user: useId() };
  const userValid = !f.user || /^[a-f0-9]{24}$/i.test(f.user.trim());
  const query = { prefix: f.action ? undefined : f.prefix || undefined, action: f.action || undefined, user: userValid ? f.user.trim() || undefined : undefined, from: f.from, to: f.to };
  const logs = useQuery({ queryKey: ["audit-logs", query, page], queryFn: () => adminApi.auditLogs({ ...query, page, limit: 30 }), placeholderData: keepPreviousData, meta: { private: true } });
  const actions = useQuery({ queryKey: ["audit-actions"], queryFn: adminApi.auditActions, staleTime: 60_000, meta: { private: true } });
  const set = (patch) => {
    setF((prev) => ({ ...prev, ...patch }));
    setPage(1);
  };
  const actionList = (actions.data ?? []).filter((a) => !f.prefix || a.startsWith(f.prefix));

  return (
    <div>
      <title>Audit log — Administration — AllergyAfrica</title>
      <AdminPageHeader
        title="Audit log"
        description="Every security-relevant and administrative action, newest first. Entries can't be edited or deleted. The CSV export also includes IP addresses, and exporting is itself recorded here."
        actions={<ExportButton path="/admin/audit-logs/export.csv" query={query} />}
      />
      <div className="rounded-2xl border bg-card p-4 shadow-sm grid grid-cols-1 gap-3 min-[420px]:grid-cols-2 md:flex md:flex-wrap md:items-end [&>*:first-child]:min-[420px]:col-span-2 [&_select]:w-full md:[&_select]:w-auto">
        <div>
          <label htmlFor={ids.family} className="mb-1 block text-xs font-semibold text-muted-foreground">Area</label>
          <select id={ids.family} className={`${inputClass} py-1.5`} value={f.prefix} onChange={(e) => set({ prefix: e.target.value, action: "" })}>
            <option value="">All areas</option>
            {Object.entries(AUDIT_FAMILIES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor={ids.action} className="mb-1 block text-xs font-semibold text-muted-foreground">Event</label>
          <select id={ids.action} className={`${inputClass} py-1.5`} value={f.action} onChange={(e) => set({ action: e.target.value })}>
            <option value="">All events</option>
            {actionList.map((a) => <option key={a} value={a}>{AUDIT_ACTIONS[a] ?? a}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor={ids.user} className="mb-1 block text-xs font-semibold text-muted-foreground">Account ID (by or about)</label>
          <input id={ids.user} className={`${inputClass} py-1.5 font-mono text-xs`} value={f.user} aria-invalid={!userValid} onChange={(e) => set({ user: e.target.value })} placeholder="24-character id" />
        </div>
        <DateRange from={f.from} to={f.to} onChange={(r) => set(r)} />
      </div>
      {!userValid && <p className="mt-1 text-xs text-destructive">An account ID has 24 letters and digits.</p>}

      <div className="mt-6" aria-busy={logs.isFetching}>
        {logs.isLoading ? (
          <LoadingState variant="list" label="Loading audit log…" />
        ) : logs.error ? (
          <ErrorState error={logs.error} onRetry={logs.refetch} />
        ) : logs.data.items.length === 0 ? (
          <EmptyState title="No events match" />
        ) : (
          <>
            <div tabIndex={0} role="region" aria-label="Audit log entries (scrolls sideways)" className="overflow-x-auto rounded-2xl border bg-card">
              <table className="w-full text-left text-sm">
                <thead className="bg-muted text-xs uppercase tracking-wider text-muted-foreground">
                  <tr>
                    <th scope="col" className="px-4 py-3">When</th>
                    <th scope="col" className="px-4 py-3">Event</th>
                    <th scope="col" className="px-4 py-3">By</th>
                    <th scope="col" className="px-4 py-3">Account</th>
                    <th scope="col" className="px-4 py-3">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {logs.data.items.map((e) => (
                    <tr key={e.id}>
                      <td className="whitespace-nowrap px-4 py-3 text-muted-foreground">{formatDateTime(e.createdAt)}</td>
                      <td className="px-4 py-3 font-semibold">{AUDIT_ACTIONS[e.action] ?? e.action}</td>
                      <td className="px-4 py-3">{e.actor?.displayName ?? "—"}</td>
                      <td className="px-4 py-3">{e.target?.displayName ?? "—"}</td>
                      <td className="max-w-md break-words px-4 py-3 text-muted-foreground">{describeAuditDetails(e.details) ?? ""}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination meta={logs.data.meta} onPageChange={setPage} />
          </>
        )}
      </div>
    </div>
  );
}
