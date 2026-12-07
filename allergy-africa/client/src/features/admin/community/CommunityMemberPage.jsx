import { buttonClass } from "@/components/common/button.js";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Link, useParams } from "react-router";
import { communityAdminApi } from "@/api/services.js";
import { ErrorState } from "@/components/common/ErrorState.jsx";
import { LoadingState } from "@/components/common/LoadingState.jsx";
import { Notice } from "@/components/common/Notice.jsx";
import { Field, inputClass } from "@/components/form/Field.jsx";
import { useAuth } from "@/context/AuthContext.jsx";
import { ReportRow } from "./ReportRow.jsx";
import { describeLogDetails, formatDateTime, LOG_ACTIONS, STANDING } from "./shared.js";

function StandingForm({ member, onSaved }) {
  const qc = useQueryClient();
  const [f, setF] = useState({ status: member.standing.status === "active" ? "premoderated" : "active", until: "", reason: "" });
  const save = useMutation({
    mutationFn: () => communityAdminApi.setStanding(member.id, { status: f.status, until: f.status === "active" || !f.until ? null : new Date(`${f.until}T23:59:59`).toISOString(), reason: f.reason }),
    onSuccess: (data) => {
      qc.invalidateQueries({ queryKey: ["admin-community"] });
      onSaved(data);
      setF({ ...f, reason: "" });
    },
  });
  const errors = save.error?.fieldErrors?.() ?? {};
  return (
    <form className="space-y-3 rounded-2xl border p-4" noValidate onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
      <h3 className="font-semibold">Change community standing</h3>
      <p className="text-xs text-muted-foreground">
        Pre-moderation sends every post to the approval queue. Suspension stops posting, voting and AI use; the member can still read and save. Signing-in suspension is separate, in Users (admins only).
      </p>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Standing" error={errors.status}>
          <select className={inputClass} value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })}>
            {Object.entries(STANDING).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </Field>
        {f.status !== "active" && (
          <Field label="Until (optional)" hint="Leave empty for no end date" error={errors.until}>
            <input type="date" className={inputClass} value={f.until} min={new Date(Date.now() + 864e5).toISOString().slice(0, 10)} onChange={(e) => setF({ ...f, until: e.target.value })} />
          </Field>
        )}
      </div>
      {f.status !== "active" && (
        <Field label="Reason (shown to the member)" error={errors.reason}>
          <input className={inputClass} maxLength={500} value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} />
        </Field>
      )}
      {save.error && !Object.keys(errors).length && <p role="alert" className="text-sm text-destructive">{save.error.message}</p>}
      {save.isSuccess && <p role="status" className="text-sm">Saved. The member has been notified.</p>}
      <button className={buttonClass()} disabled={save.isPending}>Save standing</button>
    </form>
  );
}

/** /admin/community/members/:id: a member's moderation record. */
export function CommunityMemberPage() {
  const { id } = useParams();
  const { user, can } = useAuth();
  const qc = useQueryClient();
  const key = ["admin-community", "member", id];
  const member = useQuery({ queryKey: key, queryFn: () => communityAdminApi.member(id), meta: { private: true } });
  if (member.isLoading) return <LoadingState label="Loading member…" />;
  if (member.error) return <ErrorState error={member.error} onRetry={member.refetch} />;
  const m = member.data;
  const self = user?.id === m.id;

  return (
    <div className="space-y-6">
      <title>{`${m.displayName} — Community moderation — AllergyAfrica`}</title>
      <Link to="/admin/community/members" className="text-sm font-semibold text-primary-ink">← Members</Link>
      <div>
        <h3 className="font-display text-3xl">{m.displayName}</h3>
        <p className="text-sm text-muted-foreground">
          {m.role} · joined {formatDateTime(m.joinedAt)} · account {m.accountStatus} · <Link className="underline" to={`/community/members/${m.id}`}>public profile</Link>
          {can("user:manage") && <> · <Link className="underline" to="/admin/users">manage the account in Users</Link></>}
        </p>
      </div>
      <Notice tone={m.standing.status === "active" ? "info" : "warning"}>
        Community standing: <b>{STANDING[m.standing.status]}</b>
        {m.standing.until && ` until ${formatDateTime(m.standing.until)}`}
        {m.standing.reason && ` — ${m.standing.reason}`}
      </Notice>
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[["Questions", m.counts.questions], ["Answers", m.counts.answers], ["Comments", m.counts.comments], ["Removed or not approved", m.counts.removed]].map(([label, n]) => (
          <div key={label} className="rounded-2xl border bg-card p-3">
            <dt className="text-xs uppercase tracking-wider text-muted-foreground">{label}</dt>
            <dd className="font-display text-2xl">{n}</dd>
          </div>
        ))}
      </dl>
      {self ? <p className="text-sm text-muted-foreground">You can&apos;t change your own standing.</p> : <StandingForm member={m} onSaved={(d) => qc.setQueryData(key, d)} />}

      <section aria-labelledby="member-reports">
        <h3 id="member-reports" className="font-semibold">Reports about this member&apos;s posts ({m.reports.length})</h3>
        {m.reports.length === 0 ? <p className="mt-1 text-sm text-muted-foreground">None.</p> : <ul className="mt-2 space-y-3">{m.reports.map((r) => <ReportRow key={r.id} report={r} />)}</ul>}
      </section>
      <section aria-labelledby="member-history">
        <h3 id="member-history" className="font-semibold">Moderation history</h3>
        {m.history.length === 0 ? (
          <p className="mt-1 text-sm text-muted-foreground">No moderation actions.</p>
        ) : (
          <ul className="mt-2 space-y-2 text-sm">
            {m.history.map((h) => (
              <li key={h.id} className="rounded-xl border p-3">
                <span className="font-semibold">{LOG_ACTIONS[h.action] ?? h.action}</span>
                <span className="text-muted-foreground"> · {formatDateTime(h.createdAt)} · {h.actor?.displayName ?? "automatic"}</span>
                {describeLogDetails(h.details) && <p className="text-xs text-muted-foreground">{describeLogDetails(h.details)}</p>}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
