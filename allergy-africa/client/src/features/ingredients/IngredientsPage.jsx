import { useId, useState } from "react";
import { Link } from "react-router";
import { AllergenChip } from "@/components/common/AllergenChip.jsx";
import { EmptyState } from "@/components/common/EmptyState.jsx";
import { ErrorState } from "@/components/common/ErrorState.jsx";
import { LoadingState } from "@/components/common/LoadingState.jsx";
import { Pagination } from "@/components/common/Pagination.jsx";
import { SearchInput } from "@/components/common/SearchInput.jsx";
import { inputClass } from "@/components/form/Field.jsx";
import { PageHeader } from "@/components/layout/PageHeader.jsx";
import { useAllergens, useIngredients } from "@/hooks/queries.js";
import { useDebouncedValue } from "@/hooks/useDebouncedValue.js";
import { CATEGORY_LABELS } from "./labels.js";

export function IngredientsPage() {
  const [q, setQ] = useState("");
  const [allergen, setAllergen] = useState("");
  const [category, setCategory] = useState("");
  const [page, setPage] = useState(1);
  const search = useDebouncedValue(q.trim());
  const allergens = useAllergens();
  const ids = { allergen: useId(), category: useId() };
  const { data, isLoading, isFetching, error, refetch } = useIngredients({ q: search, allergen: allergen ? [allergen] : [], category, page, limit: 30 });
  const reset = (fn) => (v) => {
    fn(v);
    setPage(1);
  };

  return (
    <>
      <title>Ingredients — AllergyAfrica</title>
      <PageHeader title="Ingredients" subtitle="What goes into African dishes, their local names and the allergens they carry." />
      <section className="mx-auto max-w-5xl px-6 py-10">
        <SearchInput label="Search ingredients" value={q} onChange={reset(setQ)} placeholder="Search by name or local name (iru, okporoko, yaji…)" />
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor={ids.allergen} className="mb-1 block text-sm font-semibold">Allergen</label>
            <select id={ids.allergen} className={inputClass} value={allergen} onChange={(e) => reset(setAllergen)(e.target.value)}>
              <option value="">Any</option>
              {(allergens.data ?? []).map((a) => (
                <option key={a.slug} value={a.slug}>{a.name}</option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor={ids.category} className="mb-1 block text-sm font-semibold">Type</label>
            <select id={ids.category} className={inputClass} value={category} onChange={(e) => reset(setCategory)(e.target.value)}>
              <option value="">All types</option>
              {Object.entries(CATEGORY_LABELS).map(([k, v]) => (
                <option key={k} value={k}>{v}</option>
              ))}
            </select>
          </div>
        </div>
        <div className="mt-8" aria-busy={isFetching}>
          {isLoading ? (
            <LoadingState variant="cards" count={6} label="Loading ingredients…" />
          ) : error ? (
            <ErrorState error={error} onRetry={refetch} />
          ) : data.items.length === 0 ? (
            <EmptyState title="No ingredients found" />
          ) : (
            <>
              <ul className="divide-y rounded-2xl border">
                {data.items.map((i) => (
                  <li key={i.id} className="flex flex-wrap items-center justify-between gap-2 p-4">
                    <div>
                      <Link to={`/ingredients/${i.slug}`} className="font-semibold hover:underline">{i.name}</Link>
                      <div className="text-xs text-muted-foreground">{CATEGORY_LABELS[i.category] ?? i.category}</div>
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {i.allergens.filter((a) => a.relation !== "cross_reactive").map((a) => (
                        <AllergenChip key={a.slug} size="sm" name={a.name} level={a.relation === "may_contain" ? "may_contain" : "contains"} />
                      ))}
                    </div>
                  </li>
                ))}
              </ul>
              <Pagination meta={data.meta} onPageChange={setPage} />
            </>
          )}
        </div>
      </section>
    </>
  );
}
