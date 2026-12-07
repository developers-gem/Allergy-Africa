import { useMutation, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { languageAdminApi } from "@/api/services.js";
import { SearchInput } from "@/components/common/SearchInput.jsx";
import { ROLE_LABELS } from "@/features/account/roleLabels.js";
import { useDebouncedValue } from "@/hooks/useDebouncedValue.js";
import { button, primary } from "./ui.js";

/** Who may approve translations into this language, and who is recorded as a native speaker. */
export function ReviewersPanel({ language, canManage, onChanged }) {
  const [q, setQ] = useState("");
  const [native, setNative] = useState(true);
  const search = useDebouncedValue(q.trim(), 250);
  const candidates = useQuery({ queryKey: ["reviewer-candidates", search], queryFn: () => languageAdminApi.reviewerCandidates(search || undefined), enabled: canManage, meta: { private: true } });
  const set = useMutation({ mutationFn: ({ userId, nativeSpeaker }) => languageAdminApi.setReviewer(language.code, userId, { nativeSpeaker }), onSuccess: onChanged });
  const remove = useMutation({ mutationFn: (userId) => languageAdminApi.removeReviewer(language.code, userId), onSuccess: onChanged });
  const assigned = new Set(language.reviewers.map((r) => r.user.id));
  return (
    <section>
      <p className="text-sm text-muted-foreground">
        Reviewers need the Language reviewer, Content editor or Administrator role. Only reviewers recorded as native speakers can mark a translation as checked by a native speaker. Nobody can approve text they wrote.
      </p>
      {language.reviewers.length === 0 && <p className="mt-4 text-sm">No reviewers assigned yet, so nothing in {language.name} can be approved.</p>}
      <ul className="mt-4 divide-y rounded-2xl border">
        {language.reviewers.map((r) => (
          <li key={r.user.id} className="flex flex-wrap items-center justify-between gap-2 p-3">
            <div>
              <div className="font-semibold">{r.user.displayName}</div>
              <div className="text-xs text-muted-foreground">
                {r.user.email} · {ROLE_LABELS[r.user.role] ?? r.user.role} · {r.nativeSpeaker ? "native speaker" : "not a native speaker"} · {r.reviews.approved} approved, {r.reviews.nativeVerified} native-checked
                {!r.canReview && " · their current role can't review"}
              </div>
            </div>
            {canManage && (
              <div className="flex gap-2">
                <button type="button" className={button} disabled={set.isPending} onClick={() => set.mutate({ userId: r.user.id, nativeSpeaker: !r.nativeSpeaker })}>
                  {r.nativeSpeaker ? "Not a native speaker" : "Native speaker"}
                </button>
                <button type="button" className={button} disabled={remove.isPending} onClick={() => remove.mutate(r.user.id)}>
                  Remove
                </button>
              </div>
            )}
          </li>
        ))}
      </ul>
      {(set.error || remove.error) && <p className="mt-2 text-sm text-destructive">{(set.error ?? remove.error).message}</p>}
      {canManage && (
        <div className="mt-6 rounded-2xl border p-4">
          <h3 className="font-semibold">Assign a reviewer</h3>
          <SearchInput className="mt-2" size="sm" label="Find staff by name or email" value={q} onChange={setQ} placeholder="Name or email…" />
          <label className="mt-2 flex items-center gap-2 text-sm">
            <input type="checkbox" checked={native} onChange={(e) => setNative(e.target.checked)} /> They are a native speaker of {language.name}
          </label>
          <ul className="mt-2 space-y-1">
            {(candidates.data ?? [])
              .filter((u) => !assigned.has(u.id))
              .map((u) => (
                <li key={u.id} className="flex items-center justify-between gap-2 text-sm">
                  <span>
                    {u.displayName} <span className="text-muted-foreground">· {u.email} · {ROLE_LABELS[u.role] ?? u.role}</span>
                  </span>
                  <button type="button" className={primary} disabled={set.isPending} onClick={() => set.mutate({ userId: u.id, nativeSpeaker: native })}>
                    Assign<span className="sr-only"> {u.displayName}</span>
                  </button>
                </li>
              ))}
          </ul>
        </div>
      )}
    </section>
  );
}
