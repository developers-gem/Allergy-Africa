import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useId, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { adminApi } from "@/api/services.js";
import { EmptyState } from "@/components/common/EmptyState.jsx";
import { ErrorState } from "@/components/common/ErrorState.jsx";
import { LoadingState } from "@/components/common/LoadingState.jsx";
import { Pagination } from "@/components/common/Pagination.jsx";
import { inputClass } from "@/components/form/Field.jsx";
import { FEEDBACK_CATEGORIES, FEEDBACK_STATUS } from "@/features/feedback/categories.js";
import { formatDateTime } from "@/lib/utils.js";
import { AdminPageHeader, BulkBar } from "./ui/AdminUi.jsx";
import { ConfirmDialog } from "./ui/ConfirmDialog.jsx";
import { DateRange } from "./ui/DateRange.jsx";
import { ExportButton } from "./ui/ExportButton.jsx";
import { useSelection } from "./ui/selection.js";
import { btn, btnDanger, pill } from "./ui/styles.js";

const KEYS = ["q", "status", "category", "from", "to"];

/** /admin/feedback: what visitors and members sent through the feedback form. */
export function AdminFeedbackPage() {
  const qc = useQueryClient();
  const [params, setParams] = useSearchParams();
  const f = Object.fromEntries(KEYS.map((k) => [k, params.get(k) || undefined]));
  const page = Number(params.get("page")) || 1;
  const ids = { q: useId(), status: useId(), category: useId() };
  const sel = useSelection();
  const [bulk, setBulk] = useState(null);
  const [message, setMessage] = useState(null);
  const set = (patch) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(patch)) v ? next.set(k, v) : next.delete(k);
    next.delete("page");
    setParams(next, { replace: true });
    sel.clear();
  };
  const setPage = (p) => {
    const next = new URLSearchParams(params);
    next.set("page", String(p));
    setParams(next);
    sel.clear();
  };
  const list = useQuery({ queryKey: ["admin-feedback", f, page], queryFn: () => adminApi.feedback({ ...f, page, limit: 20 }), placeholderData: keepPreviousData, meta: { private: true } });
  const refresh = () => qc.invalidateQueries({ queryKey: ["admin-feedback"] });
  const bulkUpdate = useMutation({
    mutationFn: (status) => adminApi.bulkFeedback({ ids: sel.ids, status }),
    onSuccess: (r) => {
      setBulk(null);
      sel.clear();
      setMessage(`Updated ${r.updated} of ${r.matched}.`);
      refresh();
    },
  });
  const items = list.data?.items ?? [];
  const counts = list.data?.meta.counts ?? {};

  return (
    <div>
      <title>User feedback — Administration — AllergyAfrica</title>
      <AdminPageHeader
        title="User feedback"
        description="Messages sent through the site's feedback form. Reply by email where an address is shown; record what you did in the notes. Status changes are recorded in the audit log."
        actions={<ExportButton path="/admin/feedback/export.csv" query={f} />}
      />
      <p className="mb-3 flex flex-wrap gap-2 text-xs">
        {Object.entries(FEEDBACK_STATUS).map(([k, [label, tone]]) => (
          <button key={k} type="button" onClick={() => set({ status: f.status === k ? "" : k })} className={pill(f.status === k ? "info" : tone)} aria-pressed={f.status === k}>
            {label}: {counts[k] ?? 0}
          </button>
        ))}
      </p>
      <div className="rounded-2xl border bg-card p-4 shadow-sm grid grid-cols-1 gap-3 min-[420px]:grid-cols-2 md:flex md:flex-wrap md:items-end [&>*:first-child]:min-[420px]:col-span-2 [&_select]:w-full md:[&_select]:w-auto">
        <div>
          <label htmlFor={ids.q} className="mb-1 block text-xs font-semibold text-muted-foreground">Search messages</label>
          <input id={ids.q} type="search" className={`${inputClass} py-1.5`} defaultValue={f.q ?? ""} onKeyDown={(e) => e.key === "Enter" && set({ q: e.currentTarget.value.trim() })} onBlur={(e) => e.currentTarget.value.trim() !== (f.q ?? "") && set({ q: e.currentTarget.value.trim() })} />
        </div>
        <div>
          <label htmlFor={ids.status} className="mb-1 block text-xs font-semibold text-muted-foreground">Status</label>
          <select id={ids.status} className={`${inputClass} py-1.5`} value={f.status ?? ""} onChange={(e) => set({ status: e.target.value })}>
            <option value="">Any</option>
            {Object.entries(FEEDBACK_STATUS).map(([k, [l]]) => <option key={k} value={k}>{l}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor={ids.category} className="mb-1 block text-xs font-semibold text-muted-foreground">Category</label>
          <select id={ids.category} className={`${inputClass} py-1.5`} value={f.category ?? ""} onChange={(e) => set({ category: e.target.value })}>
            <option value="">Any</option>
            {Object.entries(FEEDBACK_CATEGORIES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
        </div>
        <DateRange from={f.from} to={f.to} onChange={(r) => set({ from: r.from, to: r.to })} />
      </div>

      {message && <p role="status" className="mt-3 text-sm">{message}</p>}
      <div className="mt-6" aria-busy={list.isFetching}>
        {list.isLoading ? (
          <LoadingState variant="list" label="Loading feedback…" />
        ) : list.error ? (
          <ErrorState error={list.error} onRetry={list.refetch} />
        ) : items.length === 0 ? (
          <EmptyState title="No feedback matches" />
        ) : (
          <>
            <BulkBar count={sel.size} onClear={sel.clear}>
              <button type="button" className={btn} onClick={() => setBulk("in_review")}>Mark in review</button>
              <button type="button" className={btn} onClick={() => setBulk("resolved")}>Mark resolved</button>
              <button type="button" className={btn} onClick={() => setBulk("dismissed")}>Dismiss</button>
            </BulkBar>
            <label className="mb-2 flex items-center gap-2 text-sm">
              <input type="checkbox" checked={items.length > 0 && items.every((i) => sel.has(i.id))} onChange={(e) => sel.setAll(items.map((i) => i.id), e.target.checked)} />
              Select all on this page
            </label>
            <ul className="space-y-2">
              {items.map((item) => <FeedbackItem key={item.id} item={item} selected={sel.has(item.id)} onToggle={() => sel.toggle(item.id)} onChanged={refresh} />)}
            </ul>
            <Pagination meta={list.data.meta} onPageChange={setPage} />
          </>
        )}
      </div>

      <ConfirmDialog
        open={Boolean(bulk)}
        title={`Change ${sel.size} ${sel.size === 1 ? "item" : "items"} to “${FEEDBACK_STATUS[bulk]?.[0] ?? ""}”?`}
        confirmLabel="Change status"
        busy={bulkUpdate.isPending}
        error={bulkUpdate.error}
        onCancel={() => setBulk(null)}
        onConfirm={() => bulkUpdate.mutate(bulk)}
      />
    </div>
  );
}

function FeedbackItem({ item, selected, onToggle, onChanged }) {
  const [notes, setNotes] = useState(item.staffNotes ?? "");
  const [deleting, setDeleting] = useState(false);
  const notesId = useId();
  const update = useMutation({ mutationFn: (body) => adminApi.updateFeedback(item.id, body), onSuccess: onChanged });
  const remove = useMutation({ mutationFn: () => adminApi.deleteFeedback(item.id), onSuccess: () => { setDeleting(false); onChanged(); } });
  const [label, tone] = FEEDBACK_STATUS[item.status] ?? [item.status, "muted"];

  return (
    <li className="rounded-2xl border bg-card p-4">
      <div className="flex items-start gap-3">
        <input type="checkbox" className="mt-1" checked={selected} onChange={onToggle} aria-label={`Select feedback from ${item.from.displayName}`} />
        <div className="min-w-0 flex-1 space-y-2">
          <p className="flex flex-wrap items-center gap-2 text-xs">
            <span className={pill(tone)}>{label}</span>
            <span className="font-semibold">{FEEDBACK_CATEGORIES[item.category] ?? item.category}</span>
            <span className="text-muted-foreground">
              {formatDateTime(item.createdAt)} · {item.from.guest ? "Visitor" : item.from.displayName}
              {item.from.email && <> · <a className="underline" href={`mailto:${item.from.email}`}>{item.from.email}</a></>}
              {item.page && <> · on <Link className="underline" to={item.page}>{item.page}</Link></>}
            </span>
          </p>
          <p className="whitespace-pre-wrap break-words text-sm">{item.message}</p>
          <div>
            <label htmlFor={notesId} className="text-xs font-semibold text-muted-foreground">Staff notes (not shown to the sender)</label>
            <textarea id={notesId} rows={2} maxLength={2000} className={inputClass} value={notes} onChange={(e) => setNotes(e.target.value)} />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className={btn} disabled={update.isPending || notes === (item.staffNotes ?? "")} onClick={() => update.mutate({ staffNotes: notes })}>Save notes</button>
            {item.status !== "in_review" && <button type="button" className={btn} disabled={update.isPending} onClick={() => update.mutate({ status: "in_review" })}>In review</button>}
            {item.status !== "resolved" && <button type="button" className={btn} disabled={update.isPending} onClick={() => update.mutate({ status: "resolved", staffNotes: notes })}>Resolved</button>}
            {item.status !== "dismissed" && <button type="button" className={btn} disabled={update.isPending} onClick={() => update.mutate({ status: "dismissed", staffNotes: notes })}>Dismiss</button>}
            <button type="button" className={btnDanger} onClick={() => setDeleting(true)}>Delete</button>
            {item.handledBy && <span className="text-xs text-muted-foreground">Last handled by {item.handledBy.displayName}, {formatDateTime(item.handledAt)}</span>}
          </div>
          {update.error && <p role="alert" className="text-sm text-destructive">{update.error.message}</p>}
        </div>
      </div>
      <ConfirmDialog open={deleting} tone="danger" title="Delete this feedback?" confirmLabel="Delete" busy={remove.isPending} error={remove.error} onCancel={() => setDeleting(false)} onConfirm={() => remove.mutate()}>
        <p>The message is removed permanently. The deletion is recorded in the audit log.</p>
      </ConfirmDialog>
    </li>
  );
}
