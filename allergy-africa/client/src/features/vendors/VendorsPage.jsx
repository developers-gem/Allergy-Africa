import { buttonClass } from "@/components/common/button.js";
import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { AllergenFilter } from "@/components/common/AllergenFilter.jsx";
import { EmptyState } from "@/components/common/EmptyState.jsx";
import { ErrorState } from "@/components/common/ErrorState.jsx";
import { LoadingState } from "@/components/common/LoadingState.jsx";
import { Notice } from "@/components/common/Notice.jsx";
import { Pagination } from "@/components/common/Pagination.jsx";
import { SearchInput } from "@/components/common/SearchInput.jsx";
import { PageHeader } from "@/components/layout/PageHeader.jsx";
import { useAuth } from "@/context/AuthContext.jsx";
import { useReference, useVendorFacets, useVendors } from "@/hooks/queries.js";
import { useAvoidList } from "@/hooks/useAvoidList.js";
import { useDebouncedValue } from "@/hooks/useDebouncedValue.js";
import { cn } from "@/lib/utils.js";
import { TYPES } from "./constants.js";
import { VendorCard } from "./VendorCard.jsx";

const select = "rounded-lg border bg-background px-3 py-2 text-sm";
const FILTER_KEYS = ["q", "dish", "type", "country", "city", "identity", "claims", "featured", "hide", "page"];

/** Public vendor directory. Filters live in the URL so searches can be shared. */
export function VendorsPage() {
  const { isAuthenticated } = useAuth();
  const { avoid, toggle, clear } = useAvoidList();
  const [params, setParams] = useSearchParams();
  const get = (k) => params.get(k) ?? "";
  const set = (patch) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        for (const [k, v] of Object.entries({ page: "", ...patch })) (v ? next.set(k, v) : next.delete(k));
        return next;
      },
      { replace: true },
    );

  const [q, setQ] = useState(get("q"));
  const [dish, setDish] = useState(get("dish"));
  const search = useDebouncedValue(q.trim());
  const dishSearch = useDebouncedValue(dish.trim());
  useEffect(() => {
    if (search !== get("q") || dishSearch !== get("dish")) set({ q: search, dish: dishSearch });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search, dishSearch]);

  const country = get("country");
  const reference = useReference();
  const facets = useVendorFacets(country || undefined);
  const filters = {
    q: get("q") || undefined,
    dish: get("dish") || undefined,
    type: get("type") || undefined,
    country: country || undefined,
    city: get("city") || undefined,
    identity: get("identity") || undefined,
    claims: get("claims") || undefined,
    featured: get("featured") === "true",
    avoid,
    hideDeclaring: avoid.length > 0 && get("hide") === "true",
    page: Number(get("page")) || 1,
    limit: 12,
  };
  const { data, isLoading, isFetching, error, refetch } = useVendors(filters);
  const avoidNames = data?.meta?.avoid?.map((a) => a.name).join(", ");
  const countryName = (code) => reference.data?.worldCountries?.find((c) => c.code === code)?.name ?? code;
  const anyFilter = FILTER_KEYS.some((k) => k !== "page" && get(k));

  return (
    <>
      <title>Vendor directory — AllergyAfrica</title>
      <PageHeader
        title="African food vendor directory"
        subtitle="Restaurants, food markets, home cooks, caterers and producers: what they make, what goes into it, and how they handle allergens."
      />
      <section className="mx-auto max-w-6xl px-6 py-10">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="grid min-w-[260px] flex-1 gap-3 sm:grid-cols-2">
            <SearchInput size="sm" label="Search vendors" value={q} onChange={setQ} placeholder="Name, area or cuisine…" />
            <SearchInput size="sm" label="Search by dish" value={dish} onChange={setDish} placeholder="Dish name, e.g. suya" />
          </div>
          <Link to={isAuthenticated ? "/vendor-dashboard" : "/login?next=/vendor-dashboard"} className={buttonClass({ size: "lg" })}>
            List your business
          </Link>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-2" role="group" aria-label="Vendor type">
          {[{ value: "", label: "All types" }, ...TYPES].map((t) => (
            <button
              key={t.value || "all"}
              type="button"
              aria-pressed={get("type") === t.value}
              onClick={() => set({ type: t.value })}
              className={cn("rounded-full border px-3 py-1 text-sm", get("type") === t.value ? "border-secondary bg-secondary text-primary-foreground" : "border-border")}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-3">
          <label className="text-sm">
            <span className="sr-only">Country</span>
            <select className={select} value={country} onChange={(e) => set({ country: e.target.value, city: "" })} aria-label="Country">
              <option value="">All countries</option>
              {facets.data?.countries.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.name} ({c.count})
                </option>
              ))}
            </select>
          </label>
          {country && (
            <select className={select} value={get("city")} onChange={(e) => set({ city: e.target.value })} aria-label="City">
              <option value="">All cities in {countryName(country)}</option>
              {facets.data?.cities.map((c) => (
                <option key={c.name} value={c.name}>
                  {c.name} ({c.count})
                </option>
              ))}
            </select>
          )}
          <select className={select} value={get("identity")} onChange={(e) => set({ identity: e.target.value })} aria-label="Business identity">
            <option value="">Any identity status</option>
            <option value="verified">Business identity verified</option>
            <option value="not_verified">Identity not verified</option>
          </select>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={get("claims") === "checked"} onChange={(e) => set({ claims: e.target.checked ? "checked" : "" })} />
            Has dishes checked by our team
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={get("featured") === "true"} onChange={(e) => set({ featured: e.target.checked ? "true" : "" })} />
            Featured
          </label>
          {anyFilter && (
            <button type="button" className="text-sm font-semibold text-primary-ink" onClick={() => { setQ(""); setDish(""); setParams({}, { replace: true }); }}>
              Clear filters
            </button>
          )}
        </div>

        <AllergenFilter className="mt-4" selected={avoid} onToggle={(slug) => { toggle(slug); set({}); }} />
        {avoid.length > 0 && (
          <div className="mt-3 space-y-3">
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={get("hide") === "true"} onChange={(e) => set({ hide: e.target.checked ? "true" : "" })} />
              Hide dishes the vendor says contain these
            </label>
            <Notice tone="warning">
              <b>No listing here is labelled allergen-safe.</b> Allergen information comes from vendors. Dishes left after filtering have not been confirmed free of
              your allergens: the vendor may not have declared them, kitchens share equipment, and recipes change. Always ask.{" "}
              <button type="button" className="font-semibold underline" onClick={clear}>
                Clear my allergens
              </button>
            </Notice>
          </div>
        )}

        <div className="mt-8" aria-busy={isFetching}>
          {isLoading ? (
            <LoadingState variant="cards" count={6} label="Loading vendors…" />
          ) : error ? (
            <ErrorState error={error} title="Couldn't load vendors" onRetry={refetch} />
          ) : data.items.length === 0 ? (
            <EmptyState title={anyFilter ? "No vendors match these filters" : "No vendors listed yet"}>
              {anyFilter ? "Try fewer filters." : "Listings appear here after our team reviews them."}
            </EmptyState>
          ) : (
            <>
              <p className="mb-4 text-sm text-muted-foreground" aria-live="polite">
                {data.meta.total} {data.meta.total === 1 ? "vendor" : "vendors"}
              </p>
              <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
                {data.items.map((v) => (
                  <VendorCard key={v.id} vendor={v} avoidNames={avoidNames} />
                ))}
              </div>
              <Pagination meta={data.meta} onPageChange={(page) => set({ page: String(page) })} />
            </>
          )}
        </div>
        <p className="mt-10 text-xs text-muted-foreground">
          Listings are reviewed by our team before they appear. &ldquo;Business identity verified&rdquo; means we checked who runs the business; it says nothing
          about the food. &ldquo;Checked by our team&rdquo; on a dish means we reviewed the vendor&apos;s ingredient and allergen statement on that date; it is not a
          guarantee. Always confirm with the vendor.
        </p>
      </section>
    </>
  );
}
