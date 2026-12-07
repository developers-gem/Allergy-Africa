import { buttonClass } from "@/components/common/button.js";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { vendorApi } from "@/api/services.js";
import { ConfirmButton } from "@/components/common/ConfirmButton.jsx";
import { Pagination } from "@/components/common/Pagination.jsx";
import { SignInPrompt } from "@/components/common/SignInPrompt.jsx";
import { inputClass } from "@/components/form/Field.jsx";
import { useAuth } from "@/context/AuthContext.jsx";
import { FEEDBACK_TOPICS, formatDate } from "./constants.js";

function FeedbackForm({ vendor, existing, onDone }) {
  const qc = useQueryClient();
  const [topic, setTopic] = useState(existing?.topic ?? "general");
  const [dish, setDish] = useState(existing?.dish?.id ?? "");
  const [text, setText] = useState(existing?.text ?? "");
  const save = useMutation({
    mutationFn: () => (existing ? vendorApi.editFeedback(existing.id, { topic, text }) : vendorApi.leaveFeedback(vendor.slug, { topic, text, dish: dish || null })),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["vendor-feedback", vendor.slug] });
      onDone?.();
    },
  });
  return (
    <form onSubmit={(e) => { e.preventDefault(); save.mutate(); }} className="space-y-3 rounded-xl border p-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-sm">
          <span className="mb-1 block font-semibold">Topic</span>
          <select className={inputClass} value={topic} onChange={(e) => setTopic(e.target.value)}>
            {Object.entries(FEEDBACK_TOPICS).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
          </select>
        </label>
        {!existing && (
          <label className="text-sm">
            <span className="mb-1 block font-semibold">Dish (optional)</span>
            <select className={inputClass} value={dish} onChange={(e) => setDish(e.target.value)}>
              <option value="">Not about one dish</option>
              {vendor.dishes.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            </select>
          </label>
        )}
      </div>
      <label className="block text-sm">
        <span className="mb-1 block font-semibold">Your feedback</span>
        <textarea className={inputClass} rows={3} minLength={10} maxLength={2000} required value={text} onChange={(e) => setText(e.target.value)} />
      </label>
      <p className="text-xs text-muted-foreground">Shown publicly with your display name. If you had an allergic reaction, please also use &ldquo;Report a problem&rdquo; so our team can follow up.</p>
      {save.error && <p role="alert" className="text-sm text-destructive">{save.error.details?.[0]?.message ?? save.error.message}</p>}
      <div className="flex gap-3">
        <button className={buttonClass()} disabled={save.isPending}>
          {save.isPending ? "Saving…" : existing ? "Save changes" : "Post feedback"}
        </button>
        {onDone && existing && <button type="button" className="text-sm" onClick={onDone}>Cancel</button>}
      </div>
    </form>
  );
}

/** Customer feedback and the business's public responses. */
export function FeedbackSection({ vendor }) {
  const { isAuthenticated } = useAuth();
  const qc = useQueryClient();
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState(false);
  const { data, error } = useQuery({ queryKey: ["vendor-feedback", vendor.slug, page, isAuthenticated], queryFn: () => vendorApi.feedback(vendor.slug, { page, limit: 10 }) });
  const mine = data?.meta?.mine;
  return (
    <section aria-labelledby="feedback-heading" className="space-y-4">
      <h2 id="feedback-heading" className="font-display text-2xl">Customer feedback</h2>
      <p className="text-sm text-muted-foreground">Other people&apos;s experiences can help you decide what to ask. They are not a guarantee for you.</p>
      {!isAuthenticated ? (
        <SignInPrompt label="Sign in to leave feedback" />
      ) : vendor.isOwner ? null : mine && !editing ? (
        <div className="flex items-center gap-3 text-sm">
          <span>You left feedback {formatDate(mine.createdAt)}{mine.status === "hidden" && " (hidden by our moderators)"}.</span>
          {mine.status === "published" && <button type="button" className="font-semibold text-primary-ink" onClick={() => setEditing(true)}>Edit</button>}
          <ConfirmButton title="Delete your feedback?" onConfirm={async () => { await vendorApi.deleteFeedback(mine.id); qc.invalidateQueries({ queryKey: ["vendor-feedback", vendor.slug] }); }} />
        </div>
      ) : (
        <FeedbackForm vendor={vendor} existing={editing ? mine : null} onDone={editing ? () => setEditing(false) : undefined} />
      )}
      {error && <p role="alert" className="text-sm text-destructive">{error.message}</p>}
      {data?.items.length === 0 && <p className="text-sm text-muted-foreground">No feedback yet.</p>}
      <ul className="space-y-3">
        {data?.items.map((f) => (
          <li key={f.id} className="rounded-xl border p-4">
            <div className="flex flex-wrap items-baseline gap-2 text-xs text-muted-foreground">
              <span className="font-semibold text-foreground">{f.author?.displayName ?? "Former member"}</span>
              <span>{FEEDBACK_TOPICS[f.topic]}</span>
              {f.dish?.name && <span>· {f.dish.name}</span>}
              <span>· {formatDate(f.createdAt)}{f.editedAt && " (edited)"}</span>
            </div>
            <p className="mt-2 whitespace-pre-line text-sm">{f.text}</p>
            {f.response && (
              <div className="mt-3 rounded-lg bg-muted p-3 text-sm">
                <p className="text-xs font-semibold">Response from {vendor.name}</p>
                <p className="mt-1 whitespace-pre-line">{f.response.text}</p>
              </div>
            )}
          </li>
        ))}
      </ul>
      <Pagination meta={data?.meta} onPageChange={setPage} />
    </section>
  );
}
