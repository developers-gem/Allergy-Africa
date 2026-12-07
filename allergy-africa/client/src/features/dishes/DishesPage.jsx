import { useEffect, useId, useState } from "react";
import { useSearchParams } from "react-router";
import { AllergenFilter } from "@/components/common/AllergenFilter.jsx";
import { EmptyState } from "@/components/common/EmptyState.jsx";
import { buttonClass } from "@/components/common/button.js";
import { RiskLegend } from "@/components/common/Risk.jsx";
import { ErrorState } from "@/components/common/ErrorState.jsx";
import { LoadingState } from "@/components/common/LoadingState.jsx";
import { Pagination } from "@/components/common/Pagination.jsx";
import { FilterSafetyNote } from "@/components/common/SafetyNote.jsx";
import { SearchInput } from "@/components/common/SearchInput.jsx";
import { inputClass } from "@/components/form/Field.jsx";
import { PageHeader } from "@/components/layout/PageHeader.jsx";
import { useAllergens, useDishes, useDishFacets } from "@/hooks/queries.js";
import { useAvoidList } from "@/hooks/useAvoidList.js";
import { useDebouncedValue } from "@/hooks/useDebouncedValue.js";
import { cn } from "@/lib/utils.js";
import { DishCard } from "./DishCard.jsx";

const PAGE_SIZE = 12;
const csv = (v) => (v ? v.split(",").filter(Boolean) : []);

/** Browse every dish with filters kept in the URL, so a filtered view can be shared or bookmarked. */
export function DishesPage() {
  const [params, setParams] = useSearchParams();
  const [q, setQ] = useState(params.get("q") ?? "");
  const search = useDebouncedValue(q.trim());
  const { avoid } = useAvoidList();
  const facets = useDishFacets();
  const allergens = useAllergens();
  const ids = { country: useId(), cuisine: useId(), contains: useId() };

  const filters = {
    q: params.get("q") ?? "",
    country: csv(params.get("country")),
    region: csv(params.get("region")),
    cuisine: csv(params.get("cuisine")),
    exclude: csv(params.get("exclude")),
    contains: csv(params.get("contains")),
    page: Number(params.get("page")) || 1,
  };
  const set = (key, value) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        const v = Array.isArray(value) ? value.join(",") : value;
        if (v) next.set(key, v);
        else next.delete(key);
        if (key !== "page") next.delete("page");
        return next;
      },
      { replace: key === "q" },
    );
  const toggle = (key, value) => set(key, filters[key].includes(value) ? filters[key].filter((x) => x !== value) : [...filters[key], value]);

  useEffect(() => {
    if (search !== filters.q) set("q", search);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only react to the debounced search text
  }, [search]);

  const { data, isLoading, isFetching, error, refetch } = useDishes({ ...filters, limit: PAGE_SIZE });
  const active = filters.country.length + filters.region.length + filters.cuisine.length + filters.exclude.length + filters.contains.length;

  return (
    <>
      <title>Browse dishes — AllergyAfrica</title>
      <PageHeader title="African dishes" subtitle="Browse by country, region and cuisine, and see which allergens each dish commonly contains." />
      <section className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-10">
        <SearchInput label="Search dishes" value={q} onChange={setQ} placeholder="Search a dish, local name or ingredient (egusi, okporoko, injera…)" />

        <div className="mt-6 rounded-2xl border bg-card p-4 shadow-sm sm:p-6">
        <fieldset>
          <legend className="mb-2 text-sm font-semibold">Region</legend>
          <div className="flex flex-wrap gap-2">
            {(facets.data?.regions ?? []).map((r) => (
              <button
                key={r.code}
                type="button"
                aria-pressed={filters.region.includes(r.code)}
                onClick={() => toggle("region", r.code)}
                disabled={r.count === 0 && !filters.region.includes(r.code)}
                className={cn("min-h-9 rounded-full border px-3 text-sm disabled:opacity-40", filters.region.includes(r.code) ? "border-foreground bg-foreground text-background" : "border-foreground/20 bg-card hover:border-foreground")}
              >
                {r.name} <span className="opacity-70">({r.count})</span>
              </button>
            ))}
          </div>
        </fieldset>

        <div className="mt-4 grid gap-4 sm:grid-cols-3">
          <div>
            <label htmlFor={ids.country} className="mb-1 block text-sm font-semibold">Country</label>
            <select id={ids.country} className={inputClass} value={filters.country[0] ?? ""} onChange={(e) => set("country", e.target.value ? [e.target.value] : [])}>
              <option value="">All countries</option>
              {(facets.data?.countries ?? []).map((c) => (
                <option key={c.code} value={c.code}>
                  {c.name} ({c.count})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor={ids.cuisine} className="mb-1 block text-sm font-semibold">Cuisine</label>
            <select id={ids.cuisine} className={inputClass} value={filters.cuisine[0] ?? ""} onChange={(e) => set("cuisine", e.target.value ? [e.target.value] : [])}>
              <option value="">All cuisines</option>
              {(facets.data?.cuisines ?? []).map((c) => (
                <option key={c.slug} value={c.slug}>
                  {c.name} ({c.count})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor={ids.contains} className="mb-1 block text-sm font-semibold">Only dishes with</label>
            <select id={ids.contains} className={inputClass} value={filters.contains[0] ?? ""} onChange={(e) => set("contains", e.target.value ? [e.target.value] : [])}>
              <option value="">Any allergen</option>
              {(allergens.data ?? []).map((a) => (
                <option key={a.slug} value={a.slug}>
                  {a.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <AllergenFilter className="mt-5" label="Hide dishes with:" selected={filters.exclude} onToggle={(slug) => toggle("exclude", slug)} />
        {filters.exclude.length > 0 && <FilterSafetyNote className="mt-3" />}
        {active > 0 && (
          <button type="button" className={buttonClass({ variant: "ghost", size: "sm", className: "mt-3 -ml-3 text-primary-ink underline" })} onClick={() => setParams(filters.q ? { q: filters.q } : {})}>
            Clear filters ({active})
          </button>
        )}
        </div>

        <RiskLegend className="mt-6" levels={["high", "possible"]} title="Allergen labels on each dish" />

        <div className="mt-8" aria-busy={isFetching}>
          {isLoading ? (
            <LoadingState variant="cards" count={6} label="Loading dishes…" />
          ) : error ? (
            <ErrorState error={error} title="Couldn't load dishes" onRetry={refetch} />
          ) : data.items.length === 0 ? (
            <EmptyState
              title="No dishes match these filters"
              action={(active > 0 || filters.q) && (
                <button type="button" className={buttonClass({ variant: "outline" })} onClick={() => { setQ(""); setParams({}); }}>
                  Clear search and filters
                </button>
              )}
            >
              Try removing a filter, or search for a local name or ingredient.
            </EmptyState>
          ) : (
            <>
              <p className="mb-4 text-sm text-muted-foreground" aria-live="polite">
                {data.meta.total} {data.meta.total === 1 ? "dish" : "dishes"}
              </p>
              <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                {data.items.map((d) => (
                  <DishCard key={d.id} dish={d} avoid={avoid} />
                ))}
              </div>
              <Pagination meta={data.meta} onPageChange={(p) => set("page", p > 1 ? String(p) : "")} />
            </>
          )}
        </div>
      </section>
    </>
  );
}
