import { Link, useParams } from "react-router";
import { AllergenChip } from "@/components/common/AllergenChip.jsx";
import { buttonClass } from "@/components/common/button.js";
import { FoodImage } from "@/components/common/FoodImage.jsx";
import { ArrowRightIcon } from "@/components/common/icons.jsx";
import { RiskBadge, RiskLegend } from "@/components/common/Risk.jsx";
import { ErrorState } from "@/components/common/ErrorState.jsx";
import { LangText } from "@/components/common/LangText.jsx";
import { LoadingState } from "@/components/common/LoadingState.jsx";
import { Notice } from "@/components/common/Notice.jsx";
import { NoAllergensRecorded } from "@/components/common/SafetyNote.jsx";
import { VerificationBadge, VerificationPanel } from "@/components/common/VerificationBadge.jsx";
import { PageHeader } from "@/components/layout/PageHeader.jsx";
import { SaveButton } from "@/features/personal/SaveButton.jsx";
import { useDish } from "@/hooks/queries.js";
import { useAvoidList } from "@/hooks/useAvoidList.js";
import { NotFoundPage } from "@/pages/NotFoundPage.jsx";
import { ALLERGEN_SOURCE_LABELS, placeLine } from "@/lib/content.js";
import { IngredientList } from "./DishCard.jsx";

const METHOD_LABELS = { deep_fried: "Deep-fried", pan_fried: "Pan-fried" };
const methodLabel = (m) => METHOD_LABELS[m] ?? m.charAt(0).toUpperCase() + m.slice(1).replace(/_/g, " ");
const DRAFT_SOURCES = new Set(["editorial_draft", "migration_inference"]);

function Section({ title, children, id, intro }) {
  return (
    <section aria-labelledby={id} className="scroll-mt-6">
      <h2 id={id} className="font-display text-2xl sm:text-3xl">
        {title}
      </h2>
      {intro && <p className="mt-1 text-sm text-muted-foreground">{intro}</p>}
      {children}
    </section>
  );
}

const sourceLine = (a) => (
  <>
    from {a.sources.map((s) => ALLERGEN_SOURCE_LABELS[s] ?? s).join(", ")}
    {a.via.length > 0 && <>: {a.via.join("; ")}</>}
  </>
);

/** Allergens grouped by risk level: high risk ("contains") first, then possible ("may contain"). */
function AllergenSummary({ dish, avoid }) {
  const groups = [
    { level: "high", label: "High risk · contains", items: dish.allergens.filter((a) => a.level === "contains") },
    { level: "possible", label: "Possible risk · may contain", items: dish.allergens.filter((a) => a.level !== "contains") },
  ].filter((g) => g.items.length);
  const hits = dish.allergens.filter((a) => avoid.includes(a.slug));
  return (
    <div className="rounded-2xl border bg-card p-5 shadow-sm">
      <h2 className="font-display text-xl">Allergens at a glance</h2>
      {hits.length > 0 && (
        <Notice tone="danger" role="alert" className="mt-3">
          <b>You avoid {hits.map((a) => a.name).join(", ")}.</b> {hits.some((a) => a.level === "contains") ? "Listed for this dish." : "Possible in this dish."} Ask the cook before eating.
        </Notice>
      )}
      {dish.allergens.length === 0 ? (
        <div className="mt-3">
          <RiskBadge level="unknown" label="Nothing recorded" size="sm" />
          <p className="mt-2 text-sm text-muted-foreground">We have no allergens recorded for this dish yet. That does not make it safe: ask about every ingredient, oil and seasoning.</p>
        </div>
      ) : (
        <div className="mt-4 space-y-4">
          {groups.map((g) => (
            <div key={g.level}>
              <RiskBadge level={g.level} label={g.label} size="sm" />
              <ul className="mt-2 flex flex-wrap gap-1.5">
                {g.items.map((a) => (
                  <li key={a.slug}>
                    <Link to={`/allergens/${a.slug}`} title={`About ${a.name}`} className="rounded-full">
                      <AllergenChip name={a.name} level={a.level} highlight={avoid.includes(a.slug)} />
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
      <p className="mt-4 border-t pt-3 text-xs text-muted-foreground">Nothing here means a dish is safe. Recipes vary by cook: always ask.</p>
      <Link to={`/checker?text=${encodeURIComponent(dish.name)}`} className={buttonClass({ className: "mt-4 w-full" })}>
        Check a specific version with AI
      </Link>
      <Link to={`/vendors?dish=${encodeURIComponent(dish.name)}`} className={buttonClass({ variant: "outline", className: "mt-2 w-full" })}>
        Find vendors listing it
      </Link>
    </div>
  );
}

export function DishPage() {
  const { slug } = useParams();
  const { data: dish, isLoading, error, refetch } = useDish(slug);
  const { avoid } = useAvoidList();

  if (error?.status === 404) return <NotFoundPage />;
  return (
    <>
      <title>{dish ? `${dish.name} — AllergyAfrica` : "Dish — AllergyAfrica"}</title>
      <PageHeader title={dish?.name ?? "Dish"} subtitle={dish?.description} eyebrow={dish ? placeLine(dish) : undefined}>
        {dish && (
          <div className="mt-5 flex flex-wrap items-center gap-3">
            <SaveButton type="dish" id={dish.id} name={dish.name} className="border-primary-foreground/60 hover:border-primary-foreground" />
            <VerificationBadge verification={dish.verification} />
          </div>
        )}
      </PageHeader>
      <section className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-10">
        <Link to="/dishes" className="text-sm font-semibold text-primary-ink hover:underline">
          ← All dishes
        </Link>
        {isLoading && <LoadingState variant="detail" className="mt-6" label="Loading dish…" />}
        {error && <ErrorState className="mt-6" error={error} title="Couldn't load this dish" onRetry={refetch} />}
        {dish && (
          <div className="mt-6 grid gap-8 lg:grid-cols-[minmax(0,1fr)_20rem] lg:gap-10">
          <aside aria-label="Allergen summary" className="lg:order-2">
            <div className="lg:sticky lg:top-6">
              <AllergenSummary dish={dish} avoid={avoid} />
            </div>
          </aside>
          <div className="min-w-0 space-y-12 lg:order-1">
            {dish.images.length > 0 && (
              <div className="grid grid-cols-3 gap-3">
                {dish.images.map((img, i) => (
                  <div key={img.id} className={i === 0 ? "col-span-3" : ""}>
                    <FoodImage image={img} priority={i === 0} aspect={i === 0 ? "aspect-[16/9]" : "aspect-square"} className="rounded-2xl" sizes={i === 0 ? "(min-width: 1024px) 720px, 100vw" : "240px"} />
                    {i === 0 && (img.credit || img.license) && <p className="mt-1 text-xs text-muted-foreground">{[img.credit, img.license].filter(Boolean).join(" · ")}</p>}
                  </div>
                ))}
              </div>
            )}

            <div>
              <div className="flex flex-wrap gap-2 text-sm">
                {dish.regions.map((r) => (
                  <Link key={r.code} to={`/dishes?region=${r.code}`} className="rounded-full border bg-card px-3 py-1 hover:border-foreground">
                    {r.name}
                  </Link>
                ))}
                {dish.cuisines.map((c) => (
                  <Link key={c.slug} to={`/dishes?cuisine=${c.slug}`} className="rounded-full border bg-card px-3 py-1 hover:border-foreground">
                    {c.name} cuisine
                  </Link>
                ))}
              </div>
              {dish.localNames.length > 0 && (
                <ul className="mt-3 flex flex-wrap gap-2" aria-label="Local names">
                  {dish.localNames.map((l, i) => (
                    <li key={i} className="rounded-xl bg-muted px-3 py-1.5 text-sm">
                      <LangText lang={l.language} className="font-semibold">
                        {l.text}
                      </LangText>
                      {l.label && <span className="text-muted-foreground"> · {l.label}</span>}
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <VerificationPanel verification={dish.verification} what="dish entry" />

            <Section title="Allergens" id="allergens" intro="Why each allergen is listed, and where it comes from.">
              {dish.allergens.length === 0 ? (
                <p className="mt-3 text-sm"><NoAllergensRecorded /></p>
              ) : (
                <ul className="mt-4 divide-y overflow-hidden rounded-2xl border bg-card">
                  {dish.allergens.map((a) => (
                    <li key={a.slug} className="flex flex-col gap-2 p-4 sm:flex-row sm:items-start">
                      <RiskBadge level={a.level === "contains" ? "high" : "possible"} size="sm" className="shrink-0 self-start sm:w-36" />
                      <p className="text-sm text-muted-foreground">
                        <Link to={`/allergens/${a.slug}`} className="font-semibold text-foreground hover:underline">{a.name}</Link> ({a.level === "contains" ? "contains" : "may contain"}) — {sourceLine(a)}
                        {avoid.includes(a.slug) && <span className="ml-1 font-semibold text-risk-high">· You avoid this</span>}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
              <p className="mt-2 text-xs text-muted-foreground">
                We combine the allergens originally listed for this dish with everything its ingredients, hidden ingredients, common variations and cross-contact
                risks suggest. Nothing listed is ever removed. Recipes vary by cook.
              </p>
              {dish.allergenReview.length > 0 && (
                <Notice tone="warning" className="mt-3">
                  <b>Awaiting expert review.</b> Our sources disagree about this dish:
                  <ul className="mt-1 list-disc pl-5">
                    {dish.allergenReview.map((r) => (
                      <li key={`${r.slug}-${r.issue}`}>{r.message}</li>
                    ))}
                  </ul>
                  Until an expert checks it, we show every allergen from either source.
                </Notice>
              )}
              {dish.originalListing && (
                <p className="mt-2 text-xs text-muted-foreground">
                  Originally listed as: {dish.originalListing.allergens.length ? dish.originalListing.allergens.join(", ") : "no major allergens"} ({dish.originalListing.region}).
                </p>
              )}
            </Section>

            {dish.hiddenIngredients.length > 0 && (
              <Section title="Hidden ingredients" id="hidden" intro="Often added without being mentioned. Ask about these by name.">
                <ul className="mt-4 grid gap-3 sm:grid-cols-2">
                  {dish.hiddenIngredients.map((h) => (
                    <li key={h.name} className="rounded-2xl border border-l-4 border-l-risk-possible bg-card p-4 text-sm">
                      {h.ingredient ? <Link to={`/ingredients/${h.ingredient.slug}`} className="font-semibold underline">{h.name}</Link> : <b>{h.name}</b>}
                      {h.note && <p className="mt-1 text-muted-foreground">{h.note}</p>}
                    </li>
                  ))}
                </ul>
              </Section>
            )}

            <Section title="Ingredients &amp; why" id="ingredients">
              <IngredientList ingredients={dish.ingredients} avoid={avoid} />
            </Section>

            {dish.variations.length > 0 && (
              <Section title="Common variations" id="variations">
                <div className="mt-3 space-y-3">
                  {dish.variations.map((v) => (
                    <article key={v.id} className="rounded-2xl border bg-card p-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h3 className="font-semibold">{v.name}</h3>
                        <VerificationBadge verification={v.verification} />
                      </div>
                      {v.description && <p className="mt-1 text-sm">{v.description}</p>}
                      {v.regions.length > 0 && <p className="mt-1 text-xs text-muted-foreground">{v.regions.map((r) => r.name).join(" · ")}</p>}
                      {v.addedIngredients.length > 0 && (
                        <>
                          <p className="mt-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Adds</p>
                          <IngredientList ingredients={v.addedIngredients.map((i) => ({ ...i, prevalence: "sometimes" }))} avoid={avoid} />
                        </>
                      )}
                      {v.removedIngredients.length > 0 && <p className="mt-2 text-sm">Leaves out: {v.removedIngredients.map((r) => r.name).join(", ")}</p>}
                      {v.sourceNote && <p className="mt-2 text-xs text-muted-foreground">{v.sourceNote}</p>}
                    </article>
                  ))}
                </div>
                <p className="mt-2 text-xs text-muted-foreground">Allergens a variation adds are included in this dish&apos;s allergens as &quot;may contain&quot;.</p>
              </Section>
            )}

            {dish.preparationMethods.length > 0 && (
              <Section title="How it's made" id="preparation">
                <ul className="mt-2 space-y-2 text-sm">
                  {dish.preparationMethods.map((p, i) => (
                    <li key={i}>
                      <b>{methodLabel(p.method)}.</b> {p.description}
                    </li>
                  ))}
                </ul>
                {dish.preparationMethods.some((p) => DRAFT_SOURCES.has(p.source)) && <p className="mt-2 text-xs text-muted-foreground">Drafted by our editors; not yet checked by an expert.</p>}
              </Section>
            )}

            <Section title="Cross-contact" id="cross-contact">
              {dish.crossContamination.length ? (
                <ul className="mt-2 list-disc space-y-1 pl-5 text-sm">
                  {dish.crossContamination.map((c, i) => (
                    <li key={i}>
                      {c.note}
                      {c.allergens.length > 0 && <span className="text-muted-foreground"> ({c.allergens.map((a) => a.name).join(", ")})</span>}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-2 text-sm text-muted-foreground">No cross-contact notes recorded yet. Ask about shared oil, grills, pots and grinders.</p>
              )}
            </Section>

            {dish.related.length > 0 && (
              <Section title="Related dishes" id="related">
                <ul className="mt-3 grid gap-3 sm:grid-cols-2">
                  {dish.related.map((r) => (
                    <li key={r.slug} className="rounded-2xl border bg-card p-4 transition hover:border-foreground/40 hover:shadow-sm">
                      <Link to={`/dishes/${r.slug}`} className="font-display text-lg hover:underline">
                        {r.name}
                      </Link>
                      <p className="text-xs text-muted-foreground">{r.reason}</p>
                      <div className="mt-2 flex flex-wrap gap-1">
                        {r.allergens.map((a) => (
                          <AllergenChip key={a.slug} size="sm" name={a.name} level={a.level} highlight={avoid.includes(a.slug)} />
                        ))}
                      </div>
                    </li>
                  ))}
                </ul>
              </Section>
            )}

            <RiskLegend levels={["high", "possible"]} />

            <Link to={`/checker?text=${encodeURIComponent(dish.name)}`} className={buttonClass({ size: "lg" })}>
              Ask the AI about a specific version <ArrowRightIcon />
            </Link>
          </div>
          </div>
        )}
      </section>
    </>
  );
}
