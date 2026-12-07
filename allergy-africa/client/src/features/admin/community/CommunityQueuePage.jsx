import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Link, useSearchParams } from "react-router";
import { adminApi, communityAdminApi } from "@/api/services.js";
import { EmptyState } from "@/components/common/EmptyState.jsx";
import { ErrorState } from "@/components/common/ErrorState.jsx";
import { LoadingState } from "@/components/common/LoadingState.jsx";
import { Pagination } from "@/components/common/Pagination.jsx";
import { SearchInput } from "@/components/common/SearchInput.jsx";
import { HOLD_REASONS, SCREEN_LABELS } from "@/features/community/constants.js";
import { cn } from "@/lib/utils.js";
import { formatDateTime, TYPE_LABELS, useModerationSummary, VIEWS } from "./shared.js";
import { BulkBar } from "../ui/AdminUi.jsx";
import { ConfirmDialog } from "../ui/ConfirmDialog.jsx";
import { ExportButton } from "../ui/ExportButton.jsx";
import { bulkMessage, useSelection } from "../ui/selection.js";
import { btn } from "../ui/styles.js";

const BULK = {
  approve: { label: "Approve", from: ["pending"], reason: false, text: "They are published and their authors are told." },
  reject: { label: "Reject", from: ["pending"], reason: true, text: "Authors see your reason and can edit and resubmit." },
  hide: { label: "Hide", from: ["published", "pending"], reason: true, text: "They are hidden from everyone but their authors, who see your reason." },
  restore: { label: "Restore", from: ["hidden", "rejected"], reason: false, text: "They are published again." },
};

const pill = (active) => cn("rounded-full border px-3 py-1 text-sm", active ? "border-foreground bg-foreground text-background" : "border-border");

/** /admin/community: held, safety-flagged, removed and rejected posts. Oldest first, so nothing waits too long. */
export function CommunityQueuePage() {
  const [params, setParams] = useSearchParams();
  const view = VIEWS.find((v) => v.key === params.get("view")) ?? VIEWS[0];
  const type = TYPE_LABELS[params.get("type")] ? params.get("type") : "question";
  const q = params.get("q") ?? "";
  const page = Number(params.get("page")) || 1;
  const summary = useModerationSummary();
  const filters = { view: view.key, type, q: q || undefined, page, limit: 20 };
  const list = useQuery({ queryKey: ["admin-community", "queue", filters], queryFn: () => communityAdminApi.queue(filters), placeholderData: keepPreviousData, meta: { private: true } });
  const go = (patch) =>
    setParams((prev) => {
      const next = new URLSearchParams(prev);
      for (const [k, v] of Object.entries(patch)) (v ? next.set(k, v) : next.delete(k));
      return next;
    }, { replace: true });
  const s = summary.data;
  const qc = useQueryClient();
  const sel = useSelection();
  const [bulk, setBulk] = useState(null);
  const [message, setMessage] = useState(null);
  const items = list.data?.items ?? [];
  const chosen = items.filter((p) => sel.has(p.id));
  const actions = Object.entries(BULK).filter(([, a]) => chosen.some((p) => a.from.includes(p.status)));
  const decide = useMutation({
    mutationFn: ({ action, reason }) => adminApi.communityBulk({ type, ids: sel.ids, action, reason }),
    onSuccess: (r) => {
      setBulk(null);
      sel.clear();
      setMessage(bulkMessage(r, "Done:"));
      qc.invalidateQueries({ queryKey: ["admin-community"] });
    },
  });
  const goClear = (patch) => {
    sel.clear();
    setMessage(null);
    go(patch);
  };

  return (
    <div className="space-y-4">
      <title>Community moderation — Administration — AllergyAfrica</title>
      <nav aria-label="Queues" className="flex flex-wrap gap-2">
        {VIEWS.map((v) => (
          <button key={v.key} type="button" aria-pressed={view.key === v.key} className={pill(view.key === v.key)} onClick={() => goClear({ view: v.key, page: "" })}>
            {v.label}{v.count && s ? ` (${s[v.count].total})` : ""}
          </button>
        ))}
      </nav>
      <nav aria-label="Post type" className="flex flex-wrap gap-2">
        {Object.entries(TYPE_LABELS).map(([k, label]) => (
          <button key={k} type="button" aria-pressed={type === k} className={pill(type === k)} onClick={() => goClear({ type: k, page: "" })}>
            {label}{view.count && s ? ` (${s[view.count][k]})` : ""}
          </button>
        ))}
      </nav>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <SearchInput className="min-w-[220px] flex-1" size="sm" label="Search posts" value={q} onChange={(v) => goClear({ q: v, page: "" })} placeholder="Search text…" />
        <ExportButton path="/admin/community/questions/export.csv" label="Export questions (CSV)" />
      </div>
      {message && <p role="status" className="text-sm">{message}</p>}
      <BulkBar count={sel.size} onClear={sel.clear}>
        {actions.length ? actions.map(([k, a]) => <button key={k} type="button" className={btn} onClick={() => setBulk(k)}>{a.label}</button>) : <span className="text-xs text-muted-foreground">No decision applies to all of these</span>}
      </BulkBar>
      {items.length > 0 && (
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={items.every((p) => sel.has(p.id))} onChange={(e) => sel.setAll(items.map((p) => p.id), e.target.checked)} />
          Select all on this page
        </label>
      )}
      <div aria-busy={list.isFetching}>
        {list.isLoading ? (
          <LoadingState variant="list" label="Loading queue…" />
        ) : list.error ? (
          <ErrorState error={list.error} onRetry={list.refetch} />
        ) : list.data.items.length === 0 ? (
          <EmptyState title="Nothing here" >This queue is empty.</EmptyState>
        ) : (
          <ul className="space-y-3">
            {list.data.items.map((p) => (
              <li key={p.id} className="flex gap-3 rounded-2xl border bg-card p-4">
                <input type="checkbox" className="mt-1" checked={sel.has(p.id)} onChange={() => sel.toggle(p.id)} aria-label={`Select ${p.title ?? "post"}`} />
                <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                  <span className="font-semibold uppercase">{p.type}</span>
                  {p.origin === "ai" && <span className="rounded-full border border-secondary px-2 text-secondary">AI-generated</span>}
                  <span>· {p.author?.displayName ?? "Former member"}</span>
                  <span>· {formatDateTime(p.createdAt)}</span>
                  {p.openReports > 0 && <span className="rounded-full bg-destructive/15 px-2 font-semibold text-destructive">{p.openReports} open report{p.openReports === 1 ? "" : "s"}</span>}
                  {p.safety.flag !== "none" && p.safety.flag !== "cleared" && <span className="rounded-full bg-destructive/15 px-2 font-semibold text-destructive">Safety: {p.safety.flag}</span>}
                </div>
                <Link to={`/admin/community/posts/${p.type}/${p.id}`} className="mt-1 block font-semibold hover:underline">
                  {p.title ?? (p.body.length > 140 ? `${p.body.slice(0, 140)}…` : p.body)}
                </Link>
                {p.title && p.body && <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">{p.body}</p>}
                <div className="mt-2 flex flex-wrap gap-1.5 text-xs">
                  {p.holdReasons.map((r) => <span key={r} className="rounded-full bg-accent px-2 py-0.5">Held: {HOLD_REASONS[r] ?? r}</span>)}
                  {[...new Set(p.screening.map((f) => f.kind))].map((k) => <span key={k} className="rounded-full border px-2 py-0.5">{SCREEN_LABELS[k] ?? k}</span>)}
                </div>
                {p.reason && <p className="mt-1 text-xs text-muted-foreground">Moderator&apos;s note: {p.reason}</p>}
                </div>
              </li>
            ))}
          </ul>
        )}
        <Pagination meta={list.data?.meta} onPageChange={(n) => goClear({ page: String(n) })} />
      </div>
      <ConfirmDialog
        open={Boolean(bulk)}
        tone={bulk === "reject" || bulk === "hide" ? "danger" : "default"}
        title={`${BULK[bulk]?.label ?? ""} ${sel.size} ${sel.size === 1 ? "post" : "posts"}?`}
        confirmLabel={BULK[bulk]?.label}
        reason={BULK[bulk]?.reason ? { label: "Reason (the authors will see it)", min: 1, max: 500 } : undefined}
        busy={decide.isPending}
        error={decide.error}
        onCancel={() => setBulk(null)}
        onConfirm={(reason) => decide.mutate({ action: bulk, reason: reason ?? "" })}
      >
        <p>{BULK[bulk]?.text} Posts this decision doesn&apos;t apply to are skipped. Each decision is logged.</p>
      </ConfirmDialog>
    </div>
  );
}
