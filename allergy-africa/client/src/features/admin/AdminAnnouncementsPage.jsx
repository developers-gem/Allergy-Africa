import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useId, useState } from "react";
import { Link } from "react-router";
import { adminApi } from "@/api/services.js";
import { EmptyState } from "@/components/common/EmptyState.jsx";
import { ErrorState } from "@/components/common/ErrorState.jsx";
import { LoadingState } from "@/components/common/LoadingState.jsx";
import { Pagination } from "@/components/common/Pagination.jsx";
import { FormError, inputClass } from "@/components/form/Field.jsx";
import { useAuth } from "@/context/AuthContext.jsx";
import { ROLE_LABELS } from "@/features/account/roleLabels.js";
import { formatDateTime } from "@/lib/utils.js";
import { ROLES } from "./roles.js";
import { AdminPageHeader } from "./ui/AdminUi.jsx";
import { ConfirmDialog } from "./ui/ConfirmDialog.jsx";
import { btn, btnDanger, btnPrimary, pill } from "./ui/styles.js";

const EMPTY = { title: "", body: "", link: "", audience: { type: "all", roles: [], users: [] } };
const describeAudience = (a) =>
  a.type === "all" ? "All members" : a.type === "roles" ? a.roles.map((r) => ROLE_LABELS[r] ?? r).join(", ") : `${a.users.length} chosen ${a.users.length === 1 ? "member" : "members"}`;

/** /admin/announcements: in-app notifications to members. Members who muted announcements don't get them. */
export function AdminAnnouncementsPage() {
  const qc = useQueryClient();
  const [page, setPage] = useState(1);
  const [withdrawing, setWithdrawing] = useState(null);
  const list = useQuery({ queryKey: ["admin-announcements", page], queryFn: () => adminApi.announcements({ page, limit: 10 }), placeholderData: keepPreviousData, meta: { private: true } });
  const withdraw = useMutation({
    mutationFn: (id) => adminApi.withdrawAnnouncement(id),
    onSuccess: () => {
      setWithdrawing(null);
      qc.invalidateQueries({ queryKey: ["admin-announcements"] });
    },
  });

  return (
    <div className="space-y-8">
      <title>Announcements — Administration — AllergyAfrica</title>
      <AdminPageHeader
        title="Notifications & announcements"
        description="Send an in-app notification to all members, to members with certain roles, or to chosen members. Members who turned announcements off in their notification settings don't receive them. For a message on every page, use the site banner in Platform settings."
      />
      <Compose onSent={() => { setPage(1); qc.invalidateQueries({ queryKey: ["admin-announcements"] }); }} />

      <section aria-labelledby="sent" className="space-y-3">
        <h2 id="sent" className="font-display text-2xl">Sent</h2>
        <div aria-busy={list.isFetching}>
          {list.isLoading ? (
            <LoadingState variant="list" label="Loading announcements…" />
          ) : list.error ? (
            <ErrorState error={list.error} onRetry={list.refetch} />
          ) : list.data.items.length === 0 ? (
            <EmptyState title="No announcements sent yet" />
          ) : (
            <>
              <ul className="space-y-2">
                {list.data.items.map((a) => (
                  <li key={a.id} className="rounded-2xl border bg-card p-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="font-semibold">{a.title} {a.withdrawnAt && <span className={pill("muted")}>Withdrawn</span>}</p>
                        {a.body && <p className="mt-1 whitespace-pre-line break-words text-sm text-muted-foreground">{a.body}</p>}
                        {a.link && <p className="mt-1 text-xs">Link: <Link className="underline" to={a.link}>{a.link}</Link></p>}
                        <p className="mt-1 text-xs text-muted-foreground">
                          {formatDateTime(a.createdAt)} by {a.sentBy?.displayName ?? "staff"} · {describeAudience(a.audience)} · {a.recipients.toLocaleString()} {a.recipients === 1 ? "recipient" : "recipients"}
                          {a.withdrawnAt && ` · withdrawn ${formatDateTime(a.withdrawnAt)}${a.withdrawnBy ? ` by ${a.withdrawnBy.displayName}` : ""}`}
                        </p>
                      </div>
                      {!a.withdrawnAt && <button type="button" className={btnDanger} onClick={() => setWithdrawing(a)}>Withdraw</button>}
                    </div>
                  </li>
                ))}
              </ul>
              <Pagination meta={list.data.meta} onPageChange={setPage} />
            </>
          )}
        </div>
      </section>

      <ConfirmDialog open={Boolean(withdrawing)} tone="danger" title="Withdraw this announcement?" confirmLabel="Withdraw" busy={withdraw.isPending} error={withdraw.error} onCancel={() => setWithdrawing(null)} onConfirm={() => withdraw.mutate(withdrawing.id)}>
        <p>“{withdrawing?.title}” is removed from every member&apos;s notifications, including ones already read. The record stays here, marked withdrawn.</p>
      </ConfirmDialog>
    </div>
  );
}

function Compose({ onSent }) {
  const { can } = useAuth();
  const [f, setF] = useState(EMPTY);
  const [chosen, setChosen] = useState([]);
  const [confirm, setConfirm] = useState(null);
  const [sentMessage, setSentMessage] = useState(null);
  const ids = { title: useId(), body: useId(), link: useId() };
  const audience = { ...f.audience, users: chosen.map((u) => u.id) };
  const preview = useMutation({ mutationFn: () => adminApi.previewAudience(audience), onSuccess: (r) => setConfirm(r.recipients) });
  const send = useMutation({
    mutationFn: () => adminApi.sendAnnouncement({ title: f.title, body: f.body, link: f.link, audience }),
    onSuccess: (a) => {
      setConfirm(null);
      setF(EMPTY);
      setChosen([]);
      setSentMessage(`Sent to ${a.recipients.toLocaleString()} ${a.recipients === 1 ? "member" : "members"}.`);
      onSent();
    },
  });
  const setAudience = (patch) => setF({ ...f, audience: { ...f.audience, ...patch } });
  const audienceOk = f.audience.type === "all" || (f.audience.type === "roles" ? f.audience.roles.length > 0 : chosen.length > 0);
  const ready = f.title.trim().length >= 3 && audienceOk;

  return (
    <form
      className="space-y-4 rounded-2xl border bg-card p-5"
      onSubmit={(e) => {
        e.preventDefault();
        setSentMessage(null);
        if (ready) preview.mutate();
      }}
    >
      <h2 className="font-semibold">New announcement</h2>
      <div>
        <label htmlFor={ids.title} className="text-sm font-semibold">Title</label>
        <input id={ids.title} className={inputClass} maxLength={120} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} required minLength={3} />
      </div>
      <div>
        <label htmlFor={ids.body} className="text-sm font-semibold">Message (optional)</label>
        <textarea id={ids.body} rows={4} maxLength={1000} className={inputClass} value={f.body} onChange={(e) => setF({ ...f, body: e.target.value })} />
      </div>
      <div>
        <label htmlFor={ids.link} className="text-sm font-semibold">Link (optional, a page on this site)</label>
        <input id={ids.link} className={inputClass} value={f.link} placeholder="/learn/eating-out" onChange={(e) => setF({ ...f, link: e.target.value })} />
      </div>
      <fieldset className="space-y-2">
        <legend className="text-sm font-semibold">Who receives it</legend>
        {[["all", "All active members"], ["roles", "Members with these roles"], ["users", "Chosen members"]].map(([k, l]) => (
          <label key={k} className="flex items-center gap-2 text-sm">
            <input type="radio" name="audience" value={k} checked={f.audience.type === k} onChange={() => setAudience({ type: k })} disabled={k === "users" && !can("user:manage")} />
            {l}
          </label>
        ))}
        {f.audience.type === "roles" && (
          <div className="flex flex-wrap gap-3 pl-6">
            {ROLES.map((r) => (
              <label key={r} className="flex items-center gap-1.5 text-sm">
                <input type="checkbox" checked={f.audience.roles.includes(r)} onChange={(e) => setAudience({ roles: e.target.checked ? [...f.audience.roles, r] : f.audience.roles.filter((x) => x !== r) })} />
                {ROLE_LABELS[r] ?? r}
              </label>
            ))}
          </div>
        )}
        {f.audience.type === "users" && <MemberPicker chosen={chosen} onChange={setChosen} />}
      </fieldset>
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" className={btnPrimary} disabled={!ready || preview.isPending}>{preview.isPending ? "Counting recipients…" : "Review and send"}</button>
        {sentMessage && <span role="status" className="text-sm">{sentMessage}</span>}
      </div>
      <FormError error={preview.error} />

      <ConfirmDialog open={confirm !== null} title="Send this announcement?" confirmLabel={`Send to ${confirm ?? 0}`} busy={send.isPending} error={send.error} onCancel={() => setConfirm(null)} onConfirm={() => send.mutate()}>
        <p><strong className="text-foreground">{f.title}</strong></p>
        <p>
          {confirm === 0 ? "Nobody would receive it: no active member matches, or they all turned announcements off." : `${confirm?.toLocaleString()} ${confirm === 1 ? "member" : "members"} (${describeAudience(audience)}) will see it in their notifications.`} You can withdraw it later.
        </p>
      </ConfirmDialog>
    </form>
  );
}

function MemberPicker({ chosen, onChange }) {
  const [q, setQ] = useState("");
  const id = useId();
  const results = useQuery({ queryKey: ["admin-users-pick", q], queryFn: () => adminApi.users({ q, status: "active", limit: 8 }), enabled: q.trim().length >= 2, meta: { private: true } });
  const add = (u) => {
    if (!chosen.some((c) => c.id === u.id)) onChange([...chosen, { id: u.id, displayName: u.displayName, email: u.email }]);
    setQ("");
  };
  return (
    <div className="space-y-2 pl-6">
      {chosen.length > 0 && (
        <ul className="flex flex-wrap gap-2" aria-label="Chosen members">
          {chosen.map((u) => (
            <li key={u.id} className="flex items-center gap-1 rounded-full border px-3 py-1 text-sm">
              {u.displayName}
              <button type="button" className="text-muted-foreground hover:text-destructive" aria-label={`Remove ${u.displayName}`} onClick={() => onChange(chosen.filter((c) => c.id !== u.id))}>×</button>
            </li>
          ))}
        </ul>
      )}
      <label htmlFor={id} className="text-xs font-semibold text-muted-foreground">Find a member by name or email</label>
      <input id={id} type="search" className={`${inputClass} max-w-md`} value={q} onChange={(e) => setQ(e.target.value)} autoComplete="off" />
      {results.data?.items?.length > 0 && (
        <ul className="max-w-md divide-y rounded-xl border bg-background">
          {results.data.items.map((u) => (
            <li key={u.id}>
              <button type="button" className={`${btn} w-full rounded-none border-0 text-left font-normal`} onClick={() => add(u)}>
                {u.displayName} <span className="text-xs text-muted-foreground">{u.email}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {results.data && results.data.items.length === 0 && <p className="text-xs text-muted-foreground">No active member matches.</p>}
    </div>
  );
}
