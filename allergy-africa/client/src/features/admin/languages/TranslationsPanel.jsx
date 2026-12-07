import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Link, useSearchParams } from "react-router";
import { languageAdminApi } from "@/api/services.js";
import { EmptyState } from "@/components/common/EmptyState.jsx";
import { ErrorState } from "@/components/common/ErrorState.jsx";
import { LoadingState } from "@/components/common/LoadingState.jsx";
import { Pagination } from "@/components/common/Pagination.jsx";
import { SearchInput } from "@/components/common/SearchInput.jsx";
import { useAiStatus } from "@/hooks/queries.js";
import { useDebouncedValue } from "@/hooks/useDebouncedValue.js";
import { CATEGORY_LABELS } from "@/features/languages/labels.js";
import { AddTranslation } from "./AddTranslation.jsx";
import { TranslationItem } from "./TranslationItem.jsx";
import { button, primary } from "./ui.js";

const KINDS = [
  ["phrase", "Allergy phrases"],
  ["ingredient", "Ingredients"],
  ["dish", "Dishes"],
];
const STATES = [
  ["all", "All"],
  ["missing", "Missing"],
  ["unreviewed", "Not reviewed"],
  ["ai_unreviewed", "AI-generated, not reviewed"],
  ["needs_revision", "Changes requested"],
  ["approved", "Approved"],
  ["native_verified", "Native-speaker checked"],
  ["rejected", "Rejected"],
];

/** Every phrase, ingredient or dish with its translations in this language, filterable by review state. */
export function TranslationsPanel({ language, me, reviewer, canManage }) {
  const [params, setParams] = useSearchParams();
  const kind = KINDS.some(([k]) => k === params.get("kind")) ? params.get("kind") : "phrase";
  const state = STATES.some(([k]) => k === params.get("state")) ? params.get("state") : "all";
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const search = useDebouncedValue(q.trim(), 250);
  const qc = useQueryClient();
  const aiStatus = useAiStatus();
  const set = (changes) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(changes)) (v ? next.set(k, v) : next.delete(k));
    setParams(next, { replace: true });
    setPage(1);
  };
  const key = ["admin-language-rows", language.code, kind, state, search, page];
  const rows = useQuery({ queryKey: key, queryFn: () => languageAdminApi.rows(language.code, { kind, state, q: search || undefined, page, limit: 15 }), placeholderData: keepPreviousData, meta: { private: true } });
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["admin-language-rows", language.code] });
    qc.invalidateQueries({ queryKey: ["admin-language", language.code] });
    qc.invalidateQueries({ queryKey: ["admin-languages"] });
    qc.invalidateQueries({ queryKey: ["language", language.code] });
  };
  const drafts = useMutation({ mutationFn: () => languageAdminApi.aiDrafts(language.code), onSuccess: refresh });
  const canDraft = kind === "phrase" && language.code !== "en" && aiStatus.data?.configured && language.coverage.phrases.missing > 0;

  return (
    <section>
      <div className="flex flex-wrap gap-2" role="group" aria-label="What to translate">
        {KINDS.map(([k, label]) => (
          <button key={k} type="button" aria-pressed={kind === k} onClick={() => set({ kind: k === "phrase" ? "" : k })} className={kind === k ? primary : button}>
            {label}
          </button>
        ))}
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <label className="text-sm">
          <span className="mr-2 font-semibold">Show</span>
          <select value={state} onChange={(e) => set({ state: e.target.value === "all" ? "" : e.target.value })} className="rounded-full border bg-card px-3 py-1.5">
            {STATES.map(([k, label]) => (
              <option key={k} value={k}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <SearchInput className="min-w-[220px] flex-1" size="sm" label="Search" value={q} onChange={(v) => (setQ(v), setPage(1))} placeholder="Search English or translated text…" />
      </div>

      {kind === "phrase" && language.code !== "en" && (
        <div className="mt-4 rounded-xl border p-3 text-sm">
          {canDraft ? (
            <>
              <button type="button" className={button} onClick={() => drafts.mutate()} disabled={drafts.isPending}>
                {drafts.isPending ? "Drafting…" : `Draft missing phrases with AI (up to 20)`}
              </button>
              <span className="ml-2 text-muted-foreground">Drafts are labelled AI-generated and stay unreviewed until a {language.name} reviewer approves them.</span>
            </>
          ) : (
            <span className="text-muted-foreground">
              {aiStatus.data?.configured === false ? "AI drafting is unavailable: the AI gateway isn't configured." : "Every active phrase has a translation, or AI drafting is unavailable."}
            </span>
          )}
          {drafts.data && (
            <p className="mt-2" role="status">
              {drafts.data.created.length} AI draft(s) added for review.
              {drafts.data.skipped.length > 0 && ` Skipped: ${drafts.data.skipped.map((s) => `${s.key} (${s.reason})`).join("; ")}.`}
            </p>
          )}
          {drafts.error && <p className="mt-2 text-destructive">{drafts.error.message}</p>}
        </div>
      )}

      {rows.isLoading && <LoadingState className="mt-6" />}
      {rows.error && <ErrorState className="mt-6" error={rows.error} onRetry={rows.refetch} />}
      {rows.data?.items.length === 0 && <EmptyState className="mt-6" title="Nothing matches" />}
      <ul className="mt-4 space-y-4" aria-busy={rows.isFetching}>
        {rows.data?.items.map(({ target, translations }) => (
          <li key={target.id} className="rounded-2xl border p-4">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div>
                {kind === "phrase" ? (
                  <p lang="en" className="font-semibold">
                    {target.label}
                  </p>
                ) : (
                  <Link to={`/${kind === "dish" ? "dishes" : "ingredients"}/${target.slug}`} className="font-semibold text-primary-ink underline">
                    {target.label}
                  </Link>
                )}
                <div className="text-xs text-muted-foreground">
                  {kind === "phrase" ? `${CATEGORY_LABELS[target.category]} · ${target.key}${target.active ? "" : " · inactive"}` : target.contentStatus}
                  {target.context && ` · Translator note: ${target.context}`}
                </div>
              </div>
              {translations.filter((t) => t.reviewStatus !== "rejected").length === 0 && <span className="rounded-full bg-accent px-2.5 py-0.5 text-xs text-accent-foreground">Missing</span>}
            </div>
            <ul className="mt-3 space-y-2">
              {translations.map((t) => (
                <TranslationItem key={t.id} t={t} language={language} dialects={language.dialects} me={me} reviewer={reviewer} canManage={canManage} onChanged={refresh} />
              ))}
            </ul>
            <div className="mt-3">
              <AddTranslation kind={kind} target={target} language={language} dialects={language.dialects} onAdded={refresh} />
            </div>
          </li>
        ))}
      </ul>
      <Pagination meta={rows.data?.meta} onPageChange={setPage} />
    </section>
  );
}
