import { useState } from "react";
import { Link } from "react-router";
import { EmptyState } from "@/components/common/EmptyState.jsx";
import { ErrorState } from "@/components/common/ErrorState.jsx";
import { LangText } from "@/components/common/LangText.jsx";
import { LoadingState } from "@/components/common/LoadingState.jsx";
import { Pagination } from "@/components/common/Pagination.jsx";
import { SearchInput } from "@/components/common/SearchInput.jsx";
import { useLanguageIngredients } from "@/hooks/queries.js";
import { useDebouncedValue } from "@/hooks/useDebouncedValue.js";
import { TranslationStatus } from "./TranslationStatus.jsx";

const KIND = { local_name: "Local name", translation: "Translation", alternative_spelling: "Spelling" };

/** Ingredient names in one language: the same names the AI checker matches against. */
export function LanguageIngredients({ language, dialect, copy }) {
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const search = useDebouncedValue(q.trim(), 250);
  const list = useLanguageIngredients(language.code, { q: search || undefined, dialect, page, limit: 20 });
  return (
    <section aria-label={`Ingredient names in ${language.name}`}>
      <SearchInput size="sm" label="Search ingredients" value={q} onChange={(v) => (setQ(v), setPage(1))} placeholder={`Search in English or ${language.name}…`} />
      {list.isLoading && <LoadingState className="mt-4" />}
      {list.error && <ErrorState className="mt-4" error={list.error} onRetry={list.refetch} />}
      {list.data?.items.length === 0 && <EmptyState className="mt-6" title={`No ingredient names in ${language.name}${search ? ` match “${search}”` : " yet"}`} />}
      <ul className="mt-4 divide-y rounded-2xl border">
        {list.data?.items.map((t) => {
          const id = `ing-${t.id}`;
          return (
            <li key={t.id} className="flex flex-wrap items-start justify-between gap-3 p-4">
              <div>
                <LangText lang={language.code} dir={language.direction} className="font-display text-xl">
                  {t.text}
                </LangText>
                <div className="text-sm text-muted-foreground">
                  {KIND[t.kind] ?? t.kind} for{" "}
                  <Link to={`/ingredients/${t.ingredient.slug}`} className="font-semibold text-primary-ink underline">
                    {t.ingredient.name}
                  </Link>
                  {t.dialect && ` · ${t.dialect.name}`}
                </div>
                <TranslationStatus translation={t} className="mt-1" />
              </div>
              <button type="button" onClick={() => copy.copy(id, t.text)} className="rounded-full border px-4 py-1.5 text-sm font-semibold hover:border-primary">
                <span aria-live="polite">{copy.copiedId === id ? (copy.copyFailed ? "Couldn't copy" : "Copied ✓") : "Copy"}</span>
                <span className="sr-only"> {t.text}</span>
              </button>
            </li>
          );
        })}
      </ul>
      <Pagination meta={list.data?.meta} onPageChange={setPage} />
    </section>
  );
}
