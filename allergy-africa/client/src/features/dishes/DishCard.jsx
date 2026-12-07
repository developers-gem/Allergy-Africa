import { Link } from "react-router";
import { AllergenChip } from "@/components/common/AllergenChip.jsx";
import { LangText } from "@/components/common/LangText.jsx";
import { NoAllergensRecorded } from "@/components/common/SafetyNote.jsx";
import { FoodImage } from "@/components/common/FoodImage.jsx";
import { RiskHighIcon, RiskPossibleIcon } from "@/components/common/icons.jsx";
import { VerificationBadge } from "@/components/common/VerificationBadge.jsx";
import { placeLine } from "@/lib/content.js";
import { cn } from "@/lib/utils.js";

/** Dish card migrated from the prototype home page, now driven by API data. */
export function DishCard({ dish, avoid = [] }) {
  const hits = dish.allergens.filter((a) => avoid.includes(a.slug));
  const containsHits = hits.filter((a) => a.level === "contains");
  const mayHits = hits.filter((a) => a.level === "may_contain");
  const hidden = dish.hiddenIngredients ?? [];

  return (
    <article className={cn("flex flex-col overflow-hidden rounded-2xl border bg-card shadow-sm transition hover:shadow-md", hits.length && "border-2 border-risk-high")}>
      <FoodImage image={dish.image} aspect={dish.image ? "aspect-[3/2]" : "aspect-[5/1]"} sizes="(min-width: 1024px) 360px, (min-width: 640px) 50vw, 100vw" />
      <div className="flex flex-1 flex-col p-5 sm:p-6">
        <div className="flex items-start justify-between gap-2">
          <div className="text-xs uppercase tracking-widest text-muted-foreground">{placeLine(dish)}</div>
          <VerificationBadge verification={dish.verification} className="shrink-0" />
        </div>
        <h3 className="mt-1 font-display text-2xl leading-tight">
          <Link to={`/dishes/${dish.slug}`} className="hover:underline">
            {dish.name}
          </Link>
        </h3>
        {dish.localNames.length > 0 && (
          <div className="text-sm italic text-secondary">
            {dish.localNames.map((l, i) => (
              <span key={`${l.text}-${i}`}>
                {i > 0 && " · "}
                <LangText lang={l.language}>{l.text}</LangText>
                {l.label && <span className="not-italic"> ({l.label})</span>}
              </span>
            ))}
          </div>
        )}
        <p className="mt-3 text-sm">{dish.description}</p>
        <div className="mt-4 flex flex-wrap gap-1.5">
          {dish.allergens.length === 0 && <NoAllergensRecorded />}
          {dish.allergens.map((a) => (
            <AllergenChip key={a.slug} name={a.name} level={a.level} highlight={avoid.includes(a.slug)} />
          ))}
        </div>
        {hidden.length > 0 && (
          <p className="mt-4 text-xs text-muted-foreground">
            <b className="text-foreground">Watch for:</b> {hidden.map((h) => h.name).join(" · ")}
          </p>
        )}
        <details className="group mt-auto pt-4">
          <summary className="cursor-pointer text-sm font-semibold text-primary-ink">Ingredients &amp; why ({dish.ingredients.length})</summary>
          <IngredientList ingredients={dish.ingredients} avoid={avoid} />
        </details>
        {containsHits.length > 0 && (
          <p className="mt-3 flex items-start gap-1.5 text-sm font-semibold text-risk-high">
            <RiskHighIcon className="mt-0.5" />
            <span>Contains {containsHits.map((a) => a.name).join(", ")} — avoid or ask.</span>
          </p>
        )}
        {mayHits.length > 0 && (
          <p className="mt-1 flex items-start gap-1.5 text-sm font-semibold text-risk-high">
            <RiskPossibleIcon className="mt-0.5" />
            <span>May contain {mayHits.map((a) => a.name).join(", ")} — ask the cook.</span>
          </p>
        )}
      </div>
    </article>
  );
}

const chipLevel = (ing, a) => (a.relation === "contains" || a.relation === "derived_from") && ing.prevalence === "always" ? "contains" : "may_contain";

export function IngredientList({ ingredients, avoid = [] }) {
  return (
    <ul className="mt-3 space-y-2">
      {ingredients.map((ing, i) => {
        const counted = ing.allergens.filter((a) => a.relation !== "cross_reactive");
        const crossReactive = ing.allergens.filter((a) => a.relation === "cross_reactive");
        const bad = counted.some((a) => avoid.includes(a.slug));
        return (
          <li key={`${ing.name}-${i}`} className={cn("rounded-xl border p-3 text-sm", bad ? "border-risk-high/50 bg-risk-high-bg" : "bg-card")}>
            <div className="flex flex-wrap items-center gap-1.5">
              {ing.slug ? (
                <Link to={`/ingredients/${ing.slug}`} className="font-medium hover:underline">
                  {ing.name}
                </Link>
              ) : (
                <span className="font-medium">{ing.name}</span>
              )}
              {counted.map((a) => (
                <AllergenChip key={a.slug} size="sm" name={a.name} level={chipLevel(ing, a)} highlight={avoid.includes(a.slug)} />
              ))}
            </div>
            {ing.note && <p className="mt-1 text-xs text-muted-foreground">{ing.note}</p>}
            {crossReactive.map((a) => (
              <p key={a.slug} className="mt-1 text-xs text-muted-foreground">
                Cross-reactivity: some people allergic to {a.name.toLowerCase()} also react to this ingredient. It does not contain {a.name.toLowerCase()}.
              </p>
            ))}
            {ing.labelWarning && <p className="mt-1 text-xs font-medium text-accent-foreground">{ing.labelWarning}</p>}
          </li>
        );
      })}
    </ul>
  );
}
