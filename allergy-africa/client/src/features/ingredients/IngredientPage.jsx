import { Link, useParams } from "react-router";
import { AllergenChip } from "@/components/common/AllergenChip.jsx";
import { RiskBadge } from "@/components/common/Risk.jsx";
import { ErrorState } from "@/components/common/ErrorState.jsx";
import { LangText } from "@/components/common/LangText.jsx";
import { LoadingState } from "@/components/common/LoadingState.jsx";
import { Notice } from "@/components/common/Notice.jsx";
import { VerificationBadge, VerificationPanel } from "@/components/common/VerificationBadge.jsx";
import { PageHeader } from "@/components/layout/PageHeader.jsx";
import { SaveButton } from "@/features/personal/SaveButton.jsx";
import { useIngredient } from "@/hooks/queries.js";
import { NotFoundPage } from "@/pages/NotFoundPage.jsx";
import { CATEGORY_LABELS, RELATION_LABELS, SYNONYM_LABELS } from "./labels.js";

export function IngredientPage() {
  const { slug } = useParams();
  const { data: ing, isLoading, error, refetch } = useIngredient(slug);
  if (error?.status === 404) return <NotFoundPage />;
  const synonymGroups = ing ? Object.entries(ing.synonyms).filter(([, list]) => list.length) : [];

  return (
    <>
      <title>{ing ? `${ing.name} — Ingredients — AllergyAfrica` : "Ingredient — AllergyAfrica"}</title>
      <PageHeader
        title={ing?.name ?? "Ingredient"}
        eyebrow={ing ? `Ingredient · ${CATEGORY_LABELS[ing.category] ?? ing.category}` : undefined}
        subtitle={ing?.description || (ing ? CATEGORY_LABELS[ing.category] : undefined)}
      >
        {ing && (
          <div className="mt-5 flex flex-wrap items-center gap-3">
            <SaveButton type="ingredient" id={ing.id} name={ing.name} className="border-primary-foreground/60 hover:border-primary-foreground" />
            <VerificationBadge verification={ing.verification} />
          </div>
        )}
      </PageHeader>
      <section className="mx-auto max-w-4xl px-4 py-8 sm:px-6 sm:py-10">
        <Link to="/ingredients" className="text-sm font-semibold text-primary-ink hover:underline">← All ingredients</Link>
        {isLoading && <LoadingState variant="detail" className="mt-6" label="Loading ingredient…" />}
        {error && <ErrorState className="mt-6" error={error} onRetry={refetch} />}
        {ing && (
          <div className="mt-6 space-y-10">
            <VerificationPanel verification={ing.verification} what="ingredient entry" />
            <section aria-labelledby="ing-allergens">
              <h2 id="ing-allergens" className="font-display text-2xl sm:text-3xl">Allergens</h2>
              {ing.allergens.length === 0 ? (
                <p className="mt-3 flex flex-wrap items-center gap-2 rounded-2xl border bg-card p-4 text-sm text-muted-foreground">
                  <RiskBadge level="unknown" label="Nothing recorded" size="sm" />
                  No allergens recorded for this ingredient. That does not mean it is safe for you.
                </p>
              ) : (
                <ul className="mt-4 divide-y overflow-hidden rounded-2xl border bg-card">
                  {ing.allergens.map((a) => (
                    <li key={a.slug} className="p-4 text-sm">
                      <div className="flex flex-wrap items-center gap-2">
                      <RiskBadge level={a.relation === "may_contain" || a.relation === "cross_reactive" ? "possible" : "high"} size="sm" />
                      <span className="font-semibold">{RELATION_LABELS[a.relation] ?? a.relation}</span>
                      <Link to={`/allergens/${a.slug}`} className="rounded-full">
                        <AllergenChip name={a.name} level={a.relation === "may_contain" || a.relation === "cross_reactive" ? "may_contain" : "contains"} />
                      </Link>
                      </div>
                      {a.relation === "cross_reactive" && <span className="mt-1 block text-xs text-muted-foreground">It does not contain {a.name.toLowerCase()}, but some allergic people react to both.</span>}
                      {a.note && <p className="mt-1 text-xs text-muted-foreground">{a.note}</p>}
                    </li>
                  ))}
                </ul>
              )}
              {ing.labelWarning && <Notice tone="warning" className="mt-3">{ing.labelWarning}</Notice>}
            </section>

            {synonymGroups.length > 0 && (
              <section aria-labelledby="ing-names">
                <h2 id="ing-names" className="font-display text-2xl sm:text-3xl">Other names</h2>
                <dl className="mt-3 space-y-3">
                  {synonymGroups.map(([kind, list]) => (
                    <div key={kind}>
                      <dt className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">{SYNONYM_LABELS[kind] ?? kind}</dt>
                      <dd className="mt-1 flex flex-wrap gap-2">
                        {list.map((s) => (
                          <span key={`${s.term}-${s.language?.code}`} className="rounded-xl border bg-card px-3 py-1 text-sm">
                            <LangText lang={s.language?.code}>{s.term}</LangText>
                            {s.language && <span className="text-muted-foreground"> · {s.language.name}</span>}
                            {s.countries.length > 0 && <span className="text-muted-foreground"> · {s.countries.map((c) => c.name).join(", ")}</span>}
                            {s.verification.status !== "verified" && <span className="sr-only"> (not yet verified)</span>}
                          </span>
                        ))}
                      </dd>
                    </div>
                  ))}
                </dl>
                <p className="mt-2 text-xs text-muted-foreground">Local names and translations are awaiting native-speaker review unless marked as reviewed.</p>
              </section>
            )}

            {(ing.commonUses.length > 0 || ing.crossContactWarnings.length > 0) && (
              <section aria-labelledby="ing-uses" className="grid gap-6 sm:grid-cols-2">
                {ing.commonUses.length > 0 && (
                  <div>
                    <h2 id="ing-uses" className="font-display text-2xl sm:text-3xl">Common uses</h2>
                    <ul className="mt-3 list-disc space-y-1 rounded-2xl border bg-card p-4 pl-9 text-sm">{ing.commonUses.map((u) => <li key={u}>{u}</li>)}</ul>
                  </div>
                )}
                {ing.crossContactWarnings.length > 0 && (
                  <div>
                    <h2 className="font-display text-2xl sm:text-3xl">Cross-contact</h2>
                    <ul className="mt-3 list-disc space-y-1 rounded-2xl border bg-card p-4 pl-9 text-sm">{ing.crossContactWarnings.map((u) => <li key={u}>{u}</li>)}</ul>
                  </div>
                )}
              </section>
            )}

            <section aria-labelledby="ing-dishes">
              <h2 id="ing-dishes" className="font-display text-2xl sm:text-3xl">Used in</h2>
              {ing.dishes.length === 0 && ing.variations.length === 0 ? (
                <p className="mt-2 text-sm text-muted-foreground">No dishes in our directory use this ingredient yet.</p>
              ) : (
                <ul className="mt-3 grid gap-2 sm:grid-cols-2">
                  {ing.dishes.map((d) => (
                    <li key={d.slug} className="rounded-2xl border bg-card p-4 text-sm transition hover:border-foreground/40">
                      <Link to={`/dishes/${d.slug}`} className="font-semibold hover:underline">{d.name}</Link>
                      <div className="text-xs text-muted-foreground">
                        As “{d.asListed}” · {d.prevalence === "always" ? "usually included" : d.prevalence === "hidden" ? "hidden ingredient" : "in some recipes"}
                      </div>
                    </li>
                  ))}
                  {ing.variations.map((v) => (
                    <li key={`${v.dish.slug}-${v.slug}`} className="rounded-2xl border bg-card p-4 text-sm transition hover:border-foreground/40">
                      <Link to={`/dishes/${v.dish.slug}`} className="font-semibold hover:underline">{v.dish.name}</Link>
                      <div className="text-xs text-muted-foreground">Variation: {v.name}</div>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        )}
      </section>
    </>
  );
}
