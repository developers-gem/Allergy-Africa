import { useState } from "react";
import { Link } from "react-router";
import { EmptyState } from "@/components/common/EmptyState.jsx";
import { ErrorState } from "@/components/common/ErrorState.jsx";
import { LangText } from "@/components/common/LangText.jsx";
import { LoadingState } from "@/components/common/LoadingState.jsx";
import { Pagination } from "@/components/common/Pagination.jsx";
import { SearchInput } from "@/components/common/SearchInput.jsx";
import { useLanguageDishes } from "@/hooks/queries.js";
import { useDebouncedValue } from "@/hooks/useDebouncedValue.js";
import { TranslationStatus } from "./TranslationStatus.jsx";

/** Dish names (and descriptions where translated) in one language. */
export function LanguageDishes({ language, dialect, copy }) {
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const search = useDebouncedValue(q.trim(), 250);
  const list = useLanguageDishes(language.code, { q: search || undefined, dialect, page, limit: 20 });
  return (
    <section aria-label={`Dish names in ${language.name}`}>
      <SearchInput size="sm" label="Search dishes" value={q} onChange={(v) => (setQ(v), setPage(1))} placeholder={`Search in English or ${language.name}…`} />
      {list.isLoading && <LoadingState className="mt-4" />}
      {list.error && <ErrorState className="mt-4" error={list.error} onRetry={list.refetch} />}
      {list.data?.items.length === 0 && (
        <EmptyState className="mt-6" title={`No dish names in ${language.name}${search ? ` match “${search}”` : " yet"}`}>
          Many dishes are simply called by their original name.
        </EmptyState>
      )}
      <ul className="mt-4 grid gap-3 sm:grid-cols-2">
        {list.data?.items.map((d) => (
          <li key={d.dish.slug} className="rounded-xl border p-4">
            <Link to={`/dishes/${d.dish.slug}`} className="font-semibold text-primary-ink underline">
              {d.dish.name}
            </Link>
            {d.dish.originLabel && <span className="ml-2 text-xs text-muted-foreground">{d.dish.originLabel}</span>}
            <ul className="mt-2 space-y-2">
              {d.names.map((t) => {
                const id = `dish-${t.id}`;
                return (
                  <li key={t.id} className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <LangText lang={language.code} dir={language.direction} className="font-display text-xl">
                        {t.text}
                      </LangText>
                      {(t.dialect || t.label) && <span className="ml-2 text-xs text-muted-foreground">{t.dialect?.name ?? t.label}</span>}
                      <TranslationStatus translation={t} className="mt-1 flex" />
                    </div>
                    <button type="button" onClick={() => copy.copy(id, t.text)} className="rounded-full border px-3 py-1 text-sm font-semibold hover:border-primary">
                      <span aria-live="polite">{copy.copiedId === id ? (copy.copyFailed ? "Couldn't copy" : "Copied ✓") : "Copy"}</span>
                      <span className="sr-only"> {t.text}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
            {d.descriptions.map((t) => (
              <div key={t.id} className="mt-3 border-t pt-2">
                <LangText lang={language.code} dir={language.direction} as="p" className="text-sm">
                  {t.text}
                </LangText>
                <TranslationStatus translation={t} className="mt-1" />
              </div>
            ))}
          </li>
        ))}
      </ul>
      <Pagination meta={list.data?.meta} onPageChange={setPage} />
    </section>
  );
}
