import { Link, useParams } from "react-router";
import { AllergenChip } from "@/components/common/AllergenChip.jsx";
import { ErrorState } from "@/components/common/ErrorState.jsx";
import { LoadingState } from "@/components/common/LoadingState.jsx";
import { VerificationPanel } from "@/components/common/VerificationBadge.jsx";
import { PageHeader } from "@/components/layout/PageHeader.jsx";
import { RELATION_LABELS } from "@/features/ingredients/labels.js";
import { useAllergen } from "@/hooks/queries.js";
import { NotFoundPage } from "@/pages/NotFoundPage.jsx";

export function AllergenPage() {
  const { slug } = useParams();
  const { data: a, isLoading, error, refetch } = useAllergen(slug);
  if (error?.status === 404) return <NotFoundPage />;
  return (
    <>
      <title>{a ? `${a.name} allergy — AllergyAfrica` : "Allergen — AllergyAfrica"}</title>
      <PageHeader title={a?.name ?? "Allergen"} subtitle={a?.description} />
      <section className="mx-auto max-w-4xl px-6 py-10">
        <Link to="/allergens" className="text-sm font-semibold text-primary-ink">← All allergens</Link>
        {isLoading && <LoadingState variant="detail" className="mt-6" label="Loading allergen…" />}
        {error && <ErrorState className="mt-6" error={error} onRetry={refetch} />}
        {a && (
          <div className="mt-6 space-y-10">
            <VerificationPanel verification={a.verification} what="explanation" />
            <section aria-labelledby="hides">
              <h2 id="hides" className="font-display text-2xl">Where it hides</h2>
              {a.whereItHides && <p className="mt-2">{a.whereItHides}</p>}
              {a.commonSources.length > 0 && <ul className="mt-3 list-disc pl-5 text-sm">{a.commonSources.map((s) => <li key={s}>{s}</li>)}</ul>}
            </section>
            {a.labelTerms.length > 0 && (
              <section aria-labelledby="labels">
                <h2 id="labels" className="font-display text-2xl">Words to look for on labels</h2>
                <ul className="mt-3 flex flex-wrap gap-2">{a.labelTerms.map((t) => <li key={t} className="rounded-full bg-muted px-3 py-1 text-sm">{t}</li>)}</ul>
              </section>
            )}
            {a.crossReactivity && (
              <section aria-labelledby="cross">
                <h2 id="cross" className="font-display text-2xl">Related allergies</h2>
                <p className="mt-2 text-sm">{a.crossReactivity}</p>
              </section>
            )}
            <section aria-labelledby="a-ingredients">
              <h2 id="a-ingredients" className="font-display text-2xl">Ingredients</h2>
              <ul className="mt-3 flex flex-wrap gap-2">
                {a.ingredients.map((i) => (
                  <li key={i.slug}>
                    <Link to={`/ingredients/${i.slug}`} className="inline-block rounded-xl border px-3 py-1.5 text-sm hover:border-foreground">
                      {i.name} <span className="text-xs text-muted-foreground">· {RELATION_LABELS[i.relation]?.toLowerCase()}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
            <section aria-labelledby="a-dishes">
              <h2 id="a-dishes" className="font-display text-2xl">Dishes ({a.dishCount})</h2>
              <ul className="mt-3 grid gap-2 sm:grid-cols-2">
                {a.dishes.map((d) => (
                  <li key={d.slug} className="flex items-center justify-between gap-2 rounded-xl border p-3 text-sm">
                    <Link to={`/dishes/${d.slug}`} className="font-semibold hover:underline">{d.name}</Link>
                    <AllergenChip size="sm" name={a.name} level={d.level} />
                  </li>
                ))}
              </ul>
              {a.dishCount > a.dishes.length && (
                <Link to={`/dishes?contains=${a.slug}`} className="mt-3 inline-block text-sm font-semibold text-primary-ink underline">See all {a.dishCount} dishes →</Link>
              )}
            </section>
            {a.articles.length > 0 && (
              <section aria-labelledby="a-articles">
                <h2 id="a-articles" className="font-display text-2xl">Read more</h2>
                <ul className="mt-3 space-y-2">{a.articles.map((x) => <li key={x.slug}><Link to={`/learn/${x.slug}`} className="font-semibold text-primary-ink underline">{x.title}</Link></li>)}</ul>
              </section>
            )}
          </div>
        )}
      </section>
    </>
  );
}
