import { buttonClass } from "@/components/common/button.js";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useId, useState } from "react";
import { Link, useParams } from "react-router";
import { adminApi, contentAdminApi } from "@/api/services.js";
import { EmptyState } from "@/components/common/EmptyState.jsx";
import { ErrorState } from "@/components/common/ErrorState.jsx";
import { LoadingState } from "@/components/common/LoadingState.jsx";
import { Pagination } from "@/components/common/Pagination.jsx";
import { SearchInput } from "@/components/common/SearchInput.jsx";
import { VerificationBadge } from "@/components/common/VerificationBadge.jsx";
import { VERIFICATION_LABELS } from "@/lib/content.js";
import { inputClass } from "@/components/form/Field.jsx";
import { useDebouncedValue } from "@/hooks/useDebouncedValue.js";
import { formatDate } from "@/lib/utils.js";
import { NotFoundPage } from "@/pages/NotFoundPage.jsx";
import { useAuth } from "@/context/AuthContext.jsx";
import { BulkBar } from "../ui/AdminUi.jsx";
import { ConfirmDialog } from "../ui/ConfirmDialog.jsx";
import { ExportButton } from "../ui/ExportButton.jsx";
import { bulkMessage, useSelection } from "../ui/selection.js";
import { btn } from "../ui/styles.js";
import { CONTENT_TYPES, STATUS_LABELS } from "./contentTypes.js";

export function ContentListPage() {
  const { type } = useParams();
  const config = CONTENT_TYPES[type];
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [verification, setVerification] = useState("");
  const [page, setPage] = useState(1);
  const { can } = useAuth();
  const qc = useQueryClient();
  const sel = useSelection();
  const [bulk, setBulk] = useState(null);
  const [message, setMessage] = useState(null);
  const search = useDebouncedValue(q.trim());
  const ids = { status: useId(), verification: useId() };
  const filters = { q: search, status, verification, page, limit: 25 };
  const list = useQuery({ queryKey: ["admin-content", type, filters], queryFn: () => contentAdminApi.list(type, filters), placeholderData: keepPreviousData, enabled: Boolean(config), meta: { private: true } });
  const bulkStatus = useMutation({
    mutationFn: (to) => adminApi.contentBulkStatus(type, { ids: sel.ids, status: to }),
    onSuccess: (r) => {
      setBulk(null);
      sel.clear();
      setMessage(bulkMessage(r, "Changed"));
      qc.invalidateQueries({ queryKey: ["admin-content", type] });
    },
  });
  if (!config) return <NotFoundPage />;
  const reset = (fn) => (v) => {
    fn(v);
    setPage(1);
    sel.clear();
  };
  const items = list.data?.items ?? [];
  // Editors can move records to review; publishing, unpublishing and archiving need content:publish (checked per record by the server).
  const targets = can("content:publish") ? ["in_review", "published", "draft", "archived"] : ["in_review", "draft"];

  return (
    <div>
      <title>{`${config.plural} — Content — AllergyAfrica`}</title>
      <div className="rounded-2xl border bg-card p-4 shadow-sm grid grid-cols-1 gap-3 min-[420px]:grid-cols-2 md:flex md:flex-wrap md:items-end [&>*:first-child]:min-[420px]:col-span-2 [&_select]:w-full md:[&_select]:w-auto">
        <SearchInput className="min-w-[220px] flex-1" size="sm" label={`Search ${config.plural.toLowerCase()}`} value={q} onChange={reset(setQ)} placeholder={`Search ${config.plural.toLowerCase()}…`} />
        <div>
          <label htmlFor={ids.status} className="mb-1 block text-xs font-semibold text-muted-foreground">Status</label>
          <select id={ids.status} className={inputClass} value={status} onChange={(e) => reset(setStatus)(e.target.value)}>
            <option value="">Any status</option>
            {Object.entries(STATUS_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor={ids.verification} className="mb-1 block text-xs font-semibold text-muted-foreground">Review</label>
          <select id={ids.verification} className={inputClass} value={verification} onChange={(e) => reset(setVerification)(e.target.value)}>
            <option value="">Any review state</option>
            {Object.entries(VERIFICATION_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </div>
        <Link to={`/admin/content/${type}/new`} className={buttonClass()}>
          New {config.label.toLowerCase()}
        </Link>
        <ExportButton path={`/admin/content/${type}/export.csv`} query={{ q: search || undefined, status: status || undefined, verification: verification || undefined }} />
      </div>
      {message && <p role="status" className="mt-3 text-sm">{message}</p>}

      <div className="mt-6" aria-busy={list.isFetching}>
        {list.isLoading ? (
          <LoadingState variant="list" label={`Loading ${config.plural.toLowerCase()}…`} />
        ) : list.error ? (
          <ErrorState error={list.error} onRetry={list.refetch} />
        ) : list.data.items.length === 0 ? (
          <EmptyState title={`No ${config.plural.toLowerCase()} match`} />
        ) : (
          <>
            <BulkBar count={sel.size} onClear={sel.clear}>
              {targets.map((t) => <button key={t} type="button" className={btn} onClick={() => setBulk(t)}>{t === "published" ? "Publish" : t === "archived" ? "Archive" : t === "draft" ? "Back to draft" : "Send to review"}</button>)}
            </BulkBar>
            <div tabIndex={0} role="region" aria-label="Records (scrolls sideways)" className="overflow-x-auto rounded-2xl border">
              <table className="w-full text-left text-sm">
                <thead className="bg-muted text-xs uppercase tracking-wider text-muted-foreground">
                  <tr>
                    <th scope="col" className="w-8 p-3">
                      <input type="checkbox" aria-label="Select all on this page" checked={items.length > 0 && items.every((r) => sel.has(r.id))} onChange={(e) => sel.setAll(items.map((r) => r.id), e.target.checked)} />
                    </th>
                    <th scope="col" className="p-3">{config.titleField === "title" ? "Title" : "Name"}</th>
                    <th scope="col" className="p-3">Status</th>
                    <th scope="col" className="p-3">Review</th>
                    <th scope="col" className="p-3">Updated</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {list.data.items.map((r) => (
                    <tr key={r.id}>
                      <td className="p-3"><input type="checkbox" aria-label={`Select ${r[config.titleField]}`} checked={sel.has(r.id)} onChange={() => sel.toggle(r.id)} /></td>
                      <td className="p-3">
                        <Link to={`/admin/content/${type}/${r.id}`} className="font-semibold hover:underline">{r[config.titleField]}</Link>
                        {r.ingredient?.label && <div className="text-xs text-muted-foreground">{r.ingredient.label}</div>}
                        {r.dish?.label && <div className="text-xs text-muted-foreground">{r.dish.label}</div>}
                        {r.allergenReview > 0 && <div className="text-xs text-destructive">{r.allergenReview} allergen disagreement(s)</div>}
                      </td>
                      <td className="p-3">{STATUS_LABELS[r.status]}</td>
                      <td className="p-3"><VerificationBadge verification={r.verification} /></td>
                      <td className="p-3 text-muted-foreground">{formatDate(r.updatedAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination meta={list.data.meta} onPageChange={(p) => { sel.clear(); setPage(p); }} />
          </>
        )}
      </div>
      <ConfirmDialog
        open={Boolean(bulk)}
        title={`Change ${sel.size} ${sel.size === 1 ? config.label.toLowerCase() : config.plural.toLowerCase()} to “${STATUS_LABELS[bulk] ?? ""}”?`}
        confirmLabel="Change status"
        busy={bulkStatus.isPending}
        error={bulkStatus.error}
        onCancel={() => setBulk(null)}
        onConfirm={() => bulkStatus.mutate(bulk)}
      >
        <p>Each record is checked separately; any you aren&apos;t allowed to change (for example, published records without the publish permission) are skipped and listed. Publishing makes records public whether or not they have been expert-verified, so check the Review column first. Every change is recorded in the audit log.</p>
      </ConfirmDialog>
    </div>
  );
}
