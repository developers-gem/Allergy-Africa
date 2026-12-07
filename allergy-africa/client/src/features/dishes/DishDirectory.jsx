import { useState } from "react";
import { AllergenFilter } from "@/components/common/AllergenFilter.jsx";
import { EmptyState } from "@/components/common/EmptyState.jsx";
import { ErrorState } from "@/components/common/ErrorState.jsx";
import { LoadingState } from "@/components/common/LoadingState.jsx";
import { Pagination } from "@/components/common/Pagination.jsx";
import { FilterSafetyNote } from "@/components/common/SafetyNote.jsx";
import { SearchInput } from "@/components/common/SearchInput.jsx";
import { Link } from "react-router";
import { buttonClass } from "@/components/common/button.js";
import { ArrowRightIcon } from "@/components/common/icons.jsx";
import { useDishes } from "@/hooks/queries.js";
import { useAvoidList } from "@/hooks/useAvoidList.js";
import { useDebouncedValue } from "@/hooks/useDebouncedValue.js";
import { DishCard } from "./DishCard.jsx";

const PAGE_SIZE = 9;

export function DishDirectory() {
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const [hideAvoided, setHideAvoided] = useState(false);
  const { avoid, toggle } = useAvoidList();
  const search = useDebouncedValue(q.trim());
  const { data, isLoading, isFetching, error, refetch } = useDishes({
    q: search,
    exclude: hideAvoided ? avoid : [],
    page,
    limit: PAGE_SIZE,
  });

  const update = (fn) => (value) => {
    fn(value);
    setPage(1);
  };

  return (
    <section id="dishes" aria-labelledby="dishes-heading" className="mx-auto max-w-6xl scroll-mt-4 px-4 py-14 sm:px-6 sm:py-16">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="dishes-heading" className="font-display text-3xl sm:text-4xl">
            Check a dish
          </h2>
          <p className="mt-1 text-muted-foreground">Search by name, local name or ingredient. Pick what you avoid to highlight it.</p>
        </div>
        <Link to="/dishes" className={buttonClass({ variant: "outline", size: "sm" })}>
          Browse all dishes by country, region and allergen <ArrowRightIcon />
        </Link>
      </div>
      <SearchInput className="mt-6" label="Search dishes and ingredients" value={q} onChange={update(setQ)} placeholder="Search egusi, suya, injera, crayfish…" />
      <AllergenFilter className="mt-5" selected={avoid} onToggle={update(toggle)} />
      {avoid.length > 0 && (
        <label className="mt-3 flex items-center gap-2 text-sm">
          <input type="checkbox" checked={hideAvoided} className="size-4 accent-[var(--primary)]" onChange={(e) => update(setHideAvoided)(e.target.checked)} />
          Hide dishes that contain or may contain these
        </label>
      )}
      {hideAvoided && avoid.length > 0 && <FilterSafetyNote className="mt-3" />}


      <div className="mt-8" aria-busy={isFetching}>
        {isLoading ? (
          <LoadingState variant="cards" count={6} label="Loading dishes…" />
        ) : error ? (
          <ErrorState error={error} title="Couldn't load dishes" onRetry={refetch} />
        ) : data.items.length === 0 ? (
          <EmptyState title="No dishes found">Try another name, a local name, or an ingredient.</EmptyState>
        ) : (
          <>
            <p className="sr-only" aria-live="polite">
              {data.meta.total} dishes found
            </p>
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {data.items.map((d) => (
                <DishCard key={d.id} dish={d} avoid={avoid} />
              ))}
            </div>
            <Pagination meta={data.meta} onPageChange={setPage} />
          </>
        )}
      </div>
    </section>
  );
}
