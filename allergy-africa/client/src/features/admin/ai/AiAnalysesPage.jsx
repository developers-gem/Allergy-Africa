import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useId } from "react";
import { Link, useSearchParams } from "react-router";
import { adminApi } from "@/api/services.js";
import { EmptyState } from "@/components/common/EmptyState.jsx";
import { ErrorState } from "@/components/common/ErrorState.jsx";
import { LoadingState } from "@/components/common/LoadingState.jsx";
import { Pagination } from "@/components/common/Pagination.jsx";
import { inputClass } from "@/components/form/Field.jsx";
import { MODES } from "@/features/checker/labels.js";
import { formatDateTime } from "@/lib/utils.js";
import { AdminPageHeader } from "../ui/AdminUi.jsx";
import { DateRange } from "../ui/DateRange.jsx";
import { ExportButton } from "../ui/ExportButton.jsx";
import { pill } from "../ui/styles.js";

const KEYS = ["q", "mode", "who", "user", "feedback", "injection", "emergency", "from", "to"];

/** /admin/ai/analyses: stored AI checks. The list shows an excerpt; opening one is audited. */
export function AiAnalysesPage() {
  const [params, setParams] = useSearchParams();
  const f = Object.fromEntries(KEYS.map((k) => [k, params.get(k) || undefined]));
  const page = Number(params.get("page")) || 1;
  const ids = { q: useId(), mode: useId(), who: useId(), feedback: useId() };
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
  const list = useQuery({ queryKey: ["admin-ai-analyses", f, page], queryFn: () => adminApi.aiAnalyses({ ...f, page, limit: 25 }), placeholderData: keepPreviousData, meta: { private: true } });

  return (
    <div>
      <title>AI analyses — Administration — AllergyAfrica</title>
      <AdminPageHeader
        title="AI analysis history"
        description="Checks people ran with the AI checker, newest first. Opening a check shows what the person typed and is recorded in the audit log. Members' allergy profiles are never stored with a check. The export holds metadata only, never the typed text."
        actions={<ExportButton path="/admin/ai/analyses/export.csv" query={f} />}
      />
      <div className="rounded-2xl border bg-card p-4 shadow-sm grid grid-cols-1 gap-3 min-[420px]:grid-cols-2 md:flex md:flex-wrap md:items-end [&>*:first-child]:min-[420px]:col-span-2 [&_select]:w-full md:[&_select]:w-auto">
        <div>
          <label htmlFor={ids.q} className="mb-1 block text-xs font-semibold text-muted-foreground">Identified dish</label>
          <input id={ids.q} type="search" className={`${inputClass} py-1.5`} defaultValue={f.q ?? ""} onKeyDown={(e) => e.key === "Enter" && set({ q: e.currentTarget.value.trim() })} onBlur={(e) => e.currentTarget.value.trim() !== (f.q ?? "") && set({ q: e.currentTarget.value.trim() })} placeholder="e.g. Egusi" />
        </div>
        <div>
          <label htmlFor={ids.mode} className="mb-1 block text-xs font-semibold text-muted-foreground">Input type</label>
          <select id={ids.mode} className={`${inputClass} py-1.5`} value={f.mode ?? ""} onChange={(e) => set({ mode: e.target.value })}>
            <option value="">All</option>
            {Object.entries(MODES).map(([k, m]) => <option key={k} value={k}>{m.label}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor={ids.who} className="mb-1 block text-xs font-semibold text-muted-foreground">By</label>
          <select id={ids.who} className={`${inputClass} py-1.5`} value={f.user ? "" : f.who ?? ""} disabled={Boolean(f.user)} onChange={(e) => set({ who: e.target.value })}>
            <option value="">Everyone</option>
            <option value="members">Members</option>
            <option value="guests">Guests</option>
          </select>
        </div>
        <div>
          <label htmlFor={ids.feedback} className="mb-1 block text-xs font-semibold text-muted-foreground">Feedback</label>
          <select id={ids.feedback} className={`${inputClass} py-1.5`} value={f.feedback ?? ""} onChange={(e) => set({ feedback: e.target.value })}>
            <option value="">Any or none</option>
            <option value="any">Has feedback</option>
            <option value="helpful">Helpful</option>
            <option value="not_helpful">Not helpful</option>
          </select>
        </div>
        <label className="flex items-center gap-2 pb-2 text-sm"><input type="checkbox" checked={f.emergency === "true"} onChange={(e) => set({ emergency: e.target.checked ? "true" : "" })} />Emergency shown</label>
        <label className="flex items-center gap-2 pb-2 text-sm"><input type="checkbox" checked={f.injection === "true"} onChange={(e) => set({ injection: e.target.checked ? "true" : "" })} />Injection suspected</label>
        <DateRange from={f.from} to={f.to} onChange={(r) => set({ from: r.from, to: r.to })} />
      </div>
      {f.user && (
        <p className="mt-2 text-sm">Showing one member&apos;s checks. <button type="button" className="underline" onClick={() => set({ user: "" })}>Show everyone</button></p>
      )}

      <div className="mt-6" aria-busy={list.isFetching}>
        {list.isLoading ? (
          <LoadingState variant="list" label="Loading analyses…" />
        ) : list.error ? (
          <ErrorState error={list.error} onRetry={list.refetch} />
        ) : list.data.items.length === 0 ? (
          <EmptyState title="No analyses match" />
        ) : (
          <>
            <p className="mb-2 text-sm text-muted-foreground">{list.data.meta.total.toLocaleString()} {list.data.meta.total === 1 ? "analysis" : "analyses"}</p>
            <div tabIndex={0} role="region" aria-label="AI analyses (scrolls sideways)" className="overflow-x-auto rounded-2xl border bg-card">
              <table className="w-full text-left text-sm">
                <thead className="bg-muted text-xs uppercase tracking-wider text-muted-foreground">
                  <tr>
                    <th scope="col" className="px-4 py-3">When</th>
                    <th scope="col" className="px-4 py-3">Asked</th>
                    <th scope="col" className="px-4 py-3">By</th>
                    <th scope="col" className="px-4 py-3">Result</th>
                    <th scope="col" className="px-4 py-3">Flags</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {list.data.items.map((a) => (
                    <tr key={a.id}>
                      <td className="whitespace-nowrap px-4 py-3 text-muted-foreground">{formatDateTime(a.createdAt)}</td>
                      <td className="max-w-xs px-4 py-3">
                        <Link to={`/admin/ai/analyses/${a.id}`} className="font-semibold hover:underline">{a.identifiedDish || "Unidentified"}</Link>
                        <span className="block truncate text-xs text-muted-foreground">{MODES[a.mode]?.label ?? a.mode}: {a.excerpt}</span>
                      </td>
                      <td className="px-4 py-3">
                        {a.user ? <button type="button" className="hover:underline" onClick={() => set({ user: a.user.id, who: "" })}>{a.user.displayName}</button> : <span className="text-muted-foreground">Guest</span>}
                      </td>
                      <td className="px-4 py-3 text-xs">
                        {a.allergenCount} {a.allergenCount === 1 ? "allergen" : "allergens"}
                        {a.highLikelihood.length > 0 && <span className="block text-muted-foreground">Likely: {a.highLikelihood.join(", ")}</span>}
                      </td>
                      <td className="px-4 py-3">
                        <span className="flex flex-wrap gap-1">
                          {a.emergency && <span className={pill("bad")}>Emergency</span>}
                          {a.injectionSuspected && <span className={pill("warn")}>Injection</span>}
                          {a.feedback && <span className={pill(a.feedback === "helpful" ? "good" : "muted")}>{a.feedback === "helpful" ? "Helpful" : "Not helpful"}</span>}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination meta={list.data.meta} onPageChange={setPage} />
          </>
        )}
      </div>
    </div>
  );
}
