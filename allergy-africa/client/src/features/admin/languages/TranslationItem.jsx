import { useMutation } from "@tanstack/react-query";
import { useId, useState } from "react";
import { languageAdminApi } from "@/api/services.js";
import { ConfirmButton } from "@/components/common/ConfirmButton.jsx";
import { LangText } from "@/components/common/LangText.jsx";
import { ORIGIN_LABELS } from "@/features/languages/labels.js";
import { TranslationStatus } from "@/features/languages/TranslationStatus.jsx";
import { button, date, input, primary } from "./ui.js";

/**
 * One translation with its provenance and review history. Editors edit (which resets review);
 * reviewers assigned to the language approve, request changes, reject or reopen.
 */
export function TranslationItem({ t, language, dialects, me, reviewer, canManage, onChanged }) {
  const ids = { text: useId(), back: useId(), dialect: useId(), notes: useId() };
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState({ text: t.text, backTranslation: t.backTranslation, dialect: t.dialect?.id ?? "" });
  const [notes, setNotes] = useState("");
  const save = useMutation({
    mutationFn: () => languageAdminApi.updateTranslation(t.kind, t.id, { version: t.version, text: draft.text, backTranslation: draft.backTranslation, dialect: draft.dialect || null }),
    onSuccess: () => {
      setEditing(false);
      onChanged();
    },
  });
  const review = useMutation({
    mutationFn: (body) => languageAdminApi.review(t.kind, t.id, { ...body, notes }),
    onSuccess: () => {
      setNotes("");
      onChanged();
    },
  });
  const ownText = t.textBy?.id === me;
  const error = save.error ?? review.error;

  return (
    <li className="rounded-xl border bg-card p-3">
      {!editing ? (
        <>
          {t.dialect && <div className="text-xs font-semibold uppercase tracking-wider text-secondary">{t.dialect.name}</div>}
          <LangText lang={language.code} dir={language.direction} as="p" className="font-display text-lg">
            {t.text}
          </LangText>
          {t.backTranslation && <p className="text-sm text-muted-foreground">Literally: “{t.backTranslation}”</p>}
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <TranslationStatus translation={t} />
            <span className="text-xs text-muted-foreground">
              {ORIGIN_LABELS[t.origin]}
              {t.aiModel && ` (${t.aiModel})`}
              {t.textBy && ` · text by ${t.textBy.name}`}
              {t.kind === "ingredient" && ` · ${t.synonymKind.replace("_", " ")} · ${t.contentStatus === "published" ? "live in search" : `${t.contentStatus.replace("_", " ")}: not live until a content editor publishes it`}`}
              {t.kind === "dish" && t.field === "description" && " · description"}
            </span>
          </div>
          {(t.reviewedBy || t.reviewNotes) && (
            <p className="mt-1 text-xs text-muted-foreground">
              {t.reviewedBy && `Last review: ${t.reviewedBy.name}, ${date(t.reviewedAt)}. `}
              {t.nativeSpeakerVerifiedBy && `Native-speaker check: ${t.nativeSpeakerVerifiedBy.name}, ${date(t.nativeSpeakerVerifiedAt)}. `}
              {t.reviewNotes && `Notes: ${t.reviewNotes}`}
            </p>
          )}
          <div className="mt-2 flex flex-wrap gap-2">
            <button type="button" className={button} onClick={() => setEditing(true)}>
              Edit
            </button>
            {canManage && (
              <ConfirmButton
                className={button}
                onConfirm={async () => {
                  await languageAdminApi.deleteTranslation(t.kind, t.id);
                  onChanged();
                }}
              />
            )}
          </div>
          {reviewer ? (
            <div className="mt-3 rounded-lg bg-muted/60 p-2">
              <label htmlFor={ids.notes} className="text-xs font-semibold">
                Review notes (required to request changes or reject)
              </label>
              <textarea id={ids.notes} rows={2} className={`${input} mt-1`} value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={1000} />
              <div className="mt-2 flex flex-wrap gap-2">
                <button type="button" className={primary} disabled={review.isPending || ownText} onClick={() => review.mutate({ action: "approve" })} title={ownText ? "You wrote this text; another reviewer must approve it." : undefined}>
                  Approve
                </button>
                {reviewer.nativeSpeaker && (
                  <button type="button" className={primary} disabled={review.isPending || ownText} onClick={() => review.mutate({ action: "approve", nativeSpeakerVerified: true })}>
                    Approve as native speaker
                  </button>
                )}
                <button type="button" className={button} disabled={review.isPending} onClick={() => review.mutate({ action: "request_changes" })}>
                  Request changes
                </button>
                <button type="button" className={button} disabled={review.isPending} onClick={() => review.mutate({ action: "reject" })}>
                  Reject
                </button>
                {t.reviewStatus !== "unreviewed" && (
                  <button type="button" className={button} disabled={review.isPending} onClick={() => review.mutate({ action: "reopen" })}>
                    Reopen
                  </button>
                )}
              </div>
              {ownText && <p className="mt-1 text-xs text-muted-foreground">You wrote this text, so another reviewer must approve it.</p>}
            </div>
          ) : (
            <p className="mt-2 text-xs text-muted-foreground">Only reviewers assigned to {language.name} can approve or reject this.</p>
          )}
        </>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            save.mutate();
          }}
          className="space-y-2"
        >
          <label htmlFor={ids.text} className="text-xs font-semibold">
            Text in {language.name}
          </label>
          <textarea id={ids.text} rows={2} lang={language.code} dir={language.direction} className={input} value={draft.text} onChange={(e) => setDraft({ ...draft, text: e.target.value })} />
          <label htmlFor={ids.back} className="text-xs font-semibold">
            Literal English meaning (back-translation)
          </label>
          <input id={ids.back} className={input} value={draft.backTranslation} onChange={(e) => setDraft({ ...draft, backTranslation: e.target.value })} />
          <label htmlFor={ids.dialect} className="text-xs font-semibold">
            Dialect
          </label>
          <select id={ids.dialect} className={input} value={draft.dialect} onChange={(e) => setDraft({ ...draft, dialect: e.target.value })}>
            <option value="">General (all dialects)</option>
            {dialects.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
          <p className="text-xs text-muted-foreground">Saving a change sends it back for review and clears any native-speaker check.</p>
          <div className="flex gap-2">
            <button className={primary} disabled={save.isPending || !draft.text.trim()}>
              {save.isPending ? "Saving…" : "Save"}
            </button>
            <button type="button" className={button} onClick={() => setEditing(false)}>
              Cancel
            </button>
          </div>
        </form>
      )}
      {error && <p className="mt-2 text-sm text-destructive">{error.message}</p>}
    </li>
  );
}
