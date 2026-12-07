import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useId, useState } from "react";
import { Link, useParams } from "react-router";
import { communityAdminApi } from "@/api/services.js";
import { ErrorState } from "@/components/common/ErrorState.jsx";
import { LoadingState } from "@/components/common/LoadingState.jsx";
import { Notice } from "@/components/common/Notice.jsx";
import { Field, inputClass } from "@/components/form/Field.jsx";
import { HOLD_REASONS, STATUS_LABELS } from "@/features/community/constants.js";
import { PostBody } from "@/features/community/PostParts.jsx";
import { ReportRow } from "./ReportRow.jsx";
import { formatDateTime, STANDING, TYPE_SINGULAR } from "./shared.js";

const btn = "rounded-full border px-4 py-1.5 text-sm font-semibold disabled:opacity-50";

/** A decision that needs a reason the author will see (reject, remove, flag). */
function ReasonAction({ label, placeholder, tone = "danger", onSubmit, pending }) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  if (!open)
    return (
      <button type="button" className={`${btn} ${tone === "danger" ? "border-destructive text-destructive" : ""}`} onClick={() => setOpen(true)}>
        {label}
      </button>
    );
  return (
    <form className="w-full space-y-2 rounded-xl border p-3" onSubmit={(e) => { e.preventDefault(); onSubmit(reason, () => setOpen(false)); }}>
      <label htmlFor={id} className="text-sm font-semibold">{label}: reason</label>
      <textarea id={id} className={inputClass} rows={2} maxLength={500} placeholder={placeholder} value={reason} onChange={(e) => setReason(e.target.value)} />
      <div className="flex gap-3">
        <button className={`${btn} border-foreground`} disabled={pending || reason.trim().length < 3}>{label}</button>
        <button type="button" className="text-sm" onClick={() => setOpen(false)}>Cancel</button>
      </div>
    </form>
  );
}

function EditForm({ post, onSave, pending, error }) {
  const [f, setF] = useState({ title: post.title ?? "", body: post.body, reason: "" });
  const errors = error?.fieldErrors?.() ?? {};
  return (
    <form className="space-y-3 rounded-2xl border p-4" onSubmit={(e) => { e.preventDefault(); onSave({ ...(post.type === "question" ? { title: f.title } : {}), ...(post.origin === "ai" ? {} : { body: f.body }), reason: f.reason }); }}>
      <h3 className="font-semibold">Edit as a moderator</h3>
      <p className="text-xs text-muted-foreground">Use this to remove personal details or a dangerous sentence. The previous text is kept below, and the author is told why.</p>
      {post.type === "question" && <Field label="Title" error={errors.title}><input className={inputClass} maxLength={200} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></Field>}
      {post.origin !== "ai" && <Field label="Text" error={errors.body}><textarea className={inputClass} rows={6} maxLength={5000} value={f.body} onChange={(e) => setF({ ...f, body: e.target.value })} /></Field>}
      <Field label="Reason (shown to the author)" error={errors.reason}><input className={inputClass} maxLength={500} value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} /></Field>
      {error && !Object.keys(errors).length && <p role="alert" className="text-sm text-destructive">{error.message}</p>}
      <button className={`${btn} border-foreground`} disabled={pending}>Save edit</button>
    </form>
  );
}

/** /admin/community/posts/:type/:id: everything needed to decide on one post. */
export function CommunityPostPage() {
  const { type, id } = useParams();
  const qc = useQueryClient();
  const [editing, setEditing] = useState(false);
  const key = ["admin-community", "post", type, id];
  const post = useQuery({ queryKey: key, queryFn: () => communityAdminApi.post(type, id), meta: { private: true } });
  const done = (data) => {
    qc.setQueryData(key, data);
    qc.invalidateQueries({ queryKey: ["admin-community"] });
    qc.invalidateQueries({ queryKey: ["questions"] });
  };
  const moderate = useMutation({ mutationFn: (body) => communityAdminApi.moderate(type, id, body), onSuccess: done });
  const safety = useMutation({ mutationFn: (body) => communityAdminApi.safety(type, id, body), onSuccess: done });
  const edit = useMutation({ mutationFn: (body) => communityAdminApi.edit(type, id, body), onSuccess: (d) => { done(d); setEditing(false); } });

  if (post.isLoading) return <LoadingState label="Loading post…" />;
  if (post.error) return <ErrorState error={post.error} onRetry={post.refetch} />;
  const p = post.data;
  const pending = moderate.isPending || safety.isPending || edit.isPending;
  const act = (action) => (reason, close) => moderate.mutate({ action, reason }, { onSuccess: close });
  const publicPath = `/community/questions/${p.questionId}${type === "answer" ? `#answer-${p.id}` : type === "comment" ? `#comment-${p.id}` : ""}`;
  const error = moderate.error ?? safety.error;

  return (
    <div className="space-y-6">
      <title>{`Moderate ${TYPE_SINGULAR[type]} — AllergyAfrica`}</title>
      <Link to="/admin/community" className="text-sm font-semibold text-primary-ink">← Queue</Link>
      <article className="rounded-2xl border bg-card p-5">
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <span className="font-semibold uppercase">{p.type}</span>
          <span className="rounded-full bg-muted px-2 py-0.5 font-semibold text-foreground">{STATUS_LABELS[p.status] ?? p.status}</span>
          {p.locked && <span className="rounded-full bg-muted px-2 py-0.5">Locked</span>}
          {p.origin === "ai" && <span className="rounded-full border border-secondary px-2 text-secondary">AI-generated</span>}
          <span>· {formatDateTime(p.createdAt)}</span>
          <Link className="underline" to={publicPath}>View in discussion</Link>
        </div>
        {p.question && <p className="mt-1 text-sm text-muted-foreground">In: {p.question.title}</p>}
        {p.title && <h3 className="mt-2 font-display text-2xl">{p.title}</h3>}
        <PostBody className="mt-2" text={p.body} flags={p.screening} />
        {p.holdReasons.length > 0 && <p className="mt-2 text-xs">Held because {p.holdReasons.map((r) => HOLD_REASONS[r] ?? r).join("; ")}.</p>}
        {p.reason && <p className="mt-1 text-xs text-muted-foreground">Moderator&apos;s note: {p.reason}</p>}
        {p.safety.flag !== "none" && (
          <Notice tone={p.safety.flag === "cleared" ? "info" : "danger"} className="mt-3">
            Safety: <b>{p.safety.flag}</b>{p.safety.note ? ` — ${p.safety.note}` : ""}
          </Notice>
        )}
        {p.moderatorEdited && <p className="mt-2 text-xs text-muted-foreground">Edited by a moderator {formatDateTime(p.moderatorEdited.at)}: {p.moderatorEdited.reason}</p>}
      </article>

      <section aria-labelledby="decide" className="space-y-3">
        <h3 id="decide" className="font-semibold">Decide</h3>
        <div className="flex flex-wrap gap-2">
          {p.status === "pending" && <button type="button" className={`${btn} border-foreground bg-foreground text-background`} disabled={pending} onClick={() => moderate.mutate({ action: "approve" })}>Approve</button>}
          {p.status === "pending" && <ReasonAction label="Reject" placeholder="What should the author change?" onSubmit={act("reject")} pending={pending} />}
          {["published", "pending"].includes(p.status) && <ReasonAction label="Remove" placeholder="Why is it being removed?" onSubmit={act("hide")} pending={pending} />}
          {["hidden", "rejected"].includes(p.status) && <button type="button" className={btn} disabled={pending} onClick={() => moderate.mutate({ action: "restore" })}>Restore</button>}
          {p.type === "question" && (
            <button type="button" className={btn} disabled={pending} onClick={() => moderate.mutate({ action: p.locked ? "unlock" : "lock" })}>
              {p.locked ? "Reopen discussion" : "Lock discussion"}
            </button>
          )}
          {!editing && p.origin !== "ai" && <button type="button" className={btn} onClick={() => setEditing(true)}>Edit</button>}
        </div>
        <div className="flex flex-wrap gap-2">
          {p.safety.flag !== "flagged" && (
            <ReasonAction label="Flag as possible misinformation" placeholder="Public note: what is wrong or uncertain, and what readers should do" onSubmit={(note, close) => safety.mutate({ flag: "flagged", note }, { onSuccess: close })} pending={pending} />
          )}
          {["flagged", "reported"].includes(p.safety.flag) && (
            <button type="button" className={btn} disabled={pending} onClick={() => safety.mutate({ flag: "cleared", note: "" })}>Clear safety warning</button>
          )}
        </div>
        {error && <p role="alert" className="text-sm text-destructive">{error.fieldErrors?.().reason ?? error.fieldErrors?.().note ?? error.message}</p>}
        {p.origin === "ai" && <p className="text-xs text-muted-foreground">AI-generated answers can't be edited, so they are never shown as AI text that a person changed. Remove the answer instead.</p>}
        {editing && <EditForm post={p} pending={edit.isPending} error={edit.error} onSave={(body) => edit.mutate(body)} />}
        {editing && <button type="button" className="text-sm" onClick={() => setEditing(false)}>Close editor</button>}
        <p className="text-xs text-muted-foreground">Every decision is recorded in the moderation log, and the author is notified. Acting on a post closes its open reports.</p>
      </section>

      <section aria-labelledby="author" className="rounded-2xl border p-4">
        <h3 id="author" className="font-semibold">Author</h3>
        <p className="mt-1 text-sm">
          <Link className="font-semibold underline" to={`/admin/community/members/${p.authorStanding.id}`}>{p.authorStanding.displayName}</Link> · {p.authorStanding.role} · joined {formatDateTime(p.authorStanding.joinedAt)}
        </p>
        <p className="mt-1 text-sm">Community standing: <b>{STANDING[p.authorStanding.status]}</b>{p.authorStanding.until ? ` until ${formatDateTime(p.authorStanding.until)}` : ""}{p.authorStanding.reason ? ` — ${p.authorStanding.reason}` : ""}</p>
      </section>

      <section aria-labelledby="reports">
        <h3 id="reports" className="font-semibold">Reports ({p.reports.length})</h3>
        {p.reports.length === 0 ? <p className="mt-1 text-sm text-muted-foreground">No reports.</p> : <ul className="mt-2 space-y-3">{p.reports.map((r) => <ReportRow key={r.id} report={r} showTarget={false} />)}</ul>}
      </section>

      <section aria-labelledby="revisions">
        <h3 id="revisions" className="font-semibold">Edit history ({p.revisions.length})</h3>
        {p.revisions.length === 0 ? (
          <p className="mt-1 text-sm text-muted-foreground">Never edited.</p>
        ) : (
          <ol className="mt-2 space-y-3">
            {p.revisions.map((r) => (
              <li key={r.id} className="rounded-xl border p-3 text-sm">
                <p className="text-xs text-muted-foreground">
                  {formatDateTime(r.createdAt)} · {r.byModerator ? `moderator ${r.editor?.displayName ?? ""}` : "author"}{r.reason ? ` — ${r.reason}` : ""}
                </p>
                <p className="mt-1 text-xs font-semibold">Text before this edit:</p>
                {r.previous.title && <p className="font-semibold">{r.previous.title}</p>}
                <p className="whitespace-pre-line">{r.previous.body}</p>
              </li>
            ))}
          </ol>
        )}
      </section>
    </div>
  );
}
