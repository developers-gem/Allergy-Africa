import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useId, useState } from "react";
import { Link } from "react-router";
import { languageAdminApi } from "@/api/services.js";
import { ConfirmButton } from "@/components/common/ConfirmButton.jsx";
import { ErrorState } from "@/components/common/ErrorState.jsx";
import { LoadingState } from "@/components/common/LoadingState.jsx";
import { useAuth } from "@/context/AuthContext.jsx";
import { useAllergens } from "@/hooks/queries.js";
import { CATEGORY_LABELS } from "@/features/languages/labels.js";
import { button, input, primary } from "./ui.js";

function PhraseForm({ phrase, onSubmit, pending, error, submitLabel, onCancel }) {
  const id = useId();
  const allergens = useAllergens();
  const [v, setV] = useState({ key: phrase?.key ?? "", english: phrase?.english ?? "", category: phrase?.category ?? "declare", allergens: phrase?.allergens ?? [], context: phrase?.context ?? "", order: phrase?.order ?? 100, isActive: phrase?.isActive ?? true });
  const errors = error?.fieldErrors?.() ?? {};
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const body = { english: v.english, category: v.category, allergens: v.allergens, context: v.context, order: Number(v.order) || 0, isActive: v.isActive };
        onSubmit(phrase ? { ...body, version: phrase.version } : { ...body, key: v.key.trim() });
      }}
      className="grid gap-2 sm:grid-cols-2"
    >
      {!phrase && (
        <div>
          <label htmlFor={`${id}-key`} className="text-xs font-semibold">
            Key (letters, digits, _) *
          </label>
          <input id={`${id}-key`} className={input} value={v.key} onChange={(e) => setV({ ...v, key: e.target.value })} />
          {errors.key && <p className="text-xs text-destructive">{errors.key}</p>}
        </div>
      )}
      <div>
        <label htmlFor={`${id}-category`} className="text-xs font-semibold">
          Category
        </label>
        <select id={`${id}-category`} className={input} value={v.category} onChange={(e) => setV({ ...v, category: e.target.value })}>
          {Object.entries(CATEGORY_LABELS).map(([k, label]) => (
            <option key={k} value={k}>
              {label}
            </option>
          ))}
        </select>
      </div>
      <div className="sm:col-span-2">
        <label htmlFor={`${id}-english`} className="text-xs font-semibold">
          English phrase *
        </label>
        <input id={`${id}-english`} className={input} value={v.english} onChange={(e) => setV({ ...v, english: e.target.value })} />
        {errors.english && <p className="text-xs text-destructive">{errors.english}</p>}
        {phrase && v.english !== phrase.english && <p className="text-xs text-accent-foreground">Changing the English sends every translation of this phrase back for review.</p>}
      </div>
      <div className="sm:col-span-2">
        <label htmlFor={`${id}-context`} className="text-xs font-semibold">
          Note for translators
        </label>
        <input id={`${id}-context`} className={input} value={v.context} onChange={(e) => setV({ ...v, context: e.target.value })} />
      </div>
      <fieldset className="sm:col-span-2">
        <legend className="text-xs font-semibold">About these allergens (used to suggest the phrase in AI answers)</legend>
        <div className="mt-1 flex flex-wrap gap-3 text-sm">
          {(allergens.data ?? []).map((a) => (
            <label key={a.slug} className="flex items-center gap-1">
              <input type="checkbox" checked={v.allergens.includes(a.slug)} onChange={(e) => setV({ ...v, allergens: e.target.checked ? [...v.allergens, a.slug] : v.allergens.filter((x) => x !== a.slug) })} />
              {a.name}
            </label>
          ))}
        </div>
      </fieldset>
      <div>
        <label htmlFor={`${id}-order`} className="text-xs font-semibold">
          Sort order
        </label>
        <input id={`${id}-order`} type="number" min={0} className={input} value={v.order} onChange={(e) => setV({ ...v, order: e.target.value })} />
      </div>
      <label className="flex items-center gap-2 self-end text-sm">
        <input type="checkbox" checked={v.isActive} onChange={(e) => setV({ ...v, isActive: e.target.checked })} /> Active (shown in the hub)
      </label>
      {error && !Object.keys(errors).length && <p className="text-sm text-destructive sm:col-span-2">{error.message}</p>}
      <div className="flex gap-2 sm:col-span-2">
        <button className={primary} disabled={pending}>
          {pending ? "Saving…" : submitLabel}
        </button>
        {onCancel && (
          <button type="button" className={button} onClick={onCancel}>
            Cancel
          </button>
        )}
      </div>
    </form>
  );
}

/** English allergy phrases: the source text every language translates. */
export function AdminPhrasesPage() {
  const { can } = useAuth();
  const qc = useQueryClient();
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState(null);
  const phrases = useQuery({ queryKey: ["admin-phrases"], queryFn: languageAdminApi.phrases, meta: { private: true } });
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["admin-phrases"] });
    qc.invalidateQueries({ queryKey: ["admin-languages"] });
    qc.invalidateQueries({ queryKey: ["language"] });
  };
  const create = useMutation({ mutationFn: languageAdminApi.createPhrase, onSuccess: () => (setAdding(false), refresh()) });
  const update = useMutation({ mutationFn: ({ key, body }) => languageAdminApi.updatePhrase(key, body), onSuccess: () => (setEditing(null), refresh()) });
  return (
    <div>
      <Link to="/admin/languages" className="text-sm text-primary-ink underline">
        ← All languages
      </Link>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-display text-3xl">Allergy phrases</h2>
        <button type="button" className={button} onClick={() => setAdding((s) => !s)} aria-expanded={adding}>
          {adding ? "Close" : "+ Add phrase"}
        </button>
      </div>
      {adding && (
        <div className="mt-4 rounded-2xl border-2 border-primary p-4">
          <PhraseForm onSubmit={(body) => create.mutate(body)} pending={create.isPending} error={create.error} submitLabel="Add phrase" />
        </div>
      )}
      {update.data?.translationsSentForReview > 0 && <p className="mt-3 text-sm" role="status">{update.data.translationsSentForReview} translation(s) were sent back for review.</p>}
      {phrases.isLoading && <LoadingState className="mt-6" />}
      {phrases.error && <ErrorState className="mt-6" error={phrases.error} onRetry={phrases.refetch} />}
      <ul className="mt-6 divide-y rounded-2xl border">
        {phrases.data?.map((p) => (
          <li key={p.key} className="p-4">
            {editing === p.key ? (
              <PhraseForm phrase={p} onSubmit={(body) => update.mutate({ key: p.key, body })} pending={update.isPending} error={update.error} submitLabel="Save" onCancel={() => setEditing(null)} />
            ) : (
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="font-semibold">{p.english}</p>
                  <p className="text-xs text-muted-foreground">
                    {CATEGORY_LABELS[p.category]} · {p.key} · translated in {p.translatedLanguages} language{p.translatedLanguages === 1 ? "" : "s"}
                    {p.allergens.length > 0 && ` · ${p.allergens.join(", ")}`}
                    {!p.isActive && " · inactive"}
                  </p>
                </div>
                <div className="flex gap-2">
                  <button type="button" className={button} onClick={() => setEditing(p.key)}>
                    Edit
                  </button>
                  {can("language:manage") && p.translatedLanguages === 0 && (
                    <ConfirmButton
                      className={button}
                      onConfirm={async () => {
                        await languageAdminApi.deletePhrase(p.key);
                        refresh();
                      }}
                    />
                  )}
                </div>
              </div>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
