import { Link } from "react-router";
import { AllergenChip } from "@/components/common/AllergenChip.jsx";
import { RiskBadge } from "@/components/common/Risk.jsx";
import { cn } from "@/lib/utils.js";
import { AVOID_STATUS, claimMethodLabel, formatDate } from "./constants.js";
import { ClaimsBadge } from "./Verification.jsx";

const SOURCE_LABEL = { typical_dish: "usually in this dish", ingredient: "in a listed ingredient" };

/**
 * One dish as the vendor describes it: ingredients, declared allergens, cross-contact notes, the
 * status of any staff check, and what our database says the vendor may have missed. Never a "safe" label.
 */
export function DishDisclosure({ dish, avoid = [] }) {
  const assessment = dish.avoid ? AVOID_STATUS[dish.avoid.status] : null;
  return (
    <article className={cn("rounded-2xl border bg-card p-4", assessment?.tone)} aria-labelledby={`dish-${dish.id}`}>
      <div className="flex flex-wrap items-start gap-4">
        {dish.image && <img src={dish.image.url} alt={dish.image.alt} width={dish.image.width} height={dish.image.height} loading="lazy" className="h-20 w-28 rounded-xl object-cover" />}
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h3 id={`dish-${dish.id}`} className="font-semibold">
              {dish.name}
              {!dish.available && <span className="ml-2 text-xs font-normal text-muted-foreground">(not currently available)</span>}
            </h3>
            {dish.price && <span className="text-sm text-muted-foreground">{dish.price}</span>}
          </div>
          {dish.description && <p className="mt-1 text-sm">{dish.description}</p>}
          {dish.knowledgeDish && (
            <p className="mt-1 text-xs text-muted-foreground">
              Linked to <Link className="underline" to={`/dishes/${dish.knowledgeDish.slug}`}>{dish.knowledgeDish.name}</Link> in our food database
            </p>
          )}
          <div className="mt-2">
            <ClaimsBadge claims={dish.claims} />
            {dish.claims.status === "verified" && <span className="ml-2 text-xs text-muted-foreground">by {claimMethodLabel(dish.claims.method)}</span>}
          </div>
        </div>
      </div>

      {assessment && (
        <p className="mt-3 flex flex-wrap items-center gap-2 text-sm font-semibold">
          <RiskBadge level={assessment.risk} size="sm" />
          {assessment.label}
          {dish.avoid.declared.length > 0 && `: ${dish.avoid.declared.map((a) => a.name).join(", ")}`}
          {dish.avoid.status === "usually_contains" && `: ${dish.avoid.usual.map((a) => a.name).join(", ")}`}
        </p>
      )}
      {dish.claims.status === "disputed" && dish.claims.publicNote && (
        <p role="note" className="mt-2 rounded-lg bg-destructive/10 p-2 text-sm text-destructive">{dish.claims.publicNote}</p>
      )}

      <dl className="mt-3 space-y-2 text-sm">
        <div>
          <dt className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Allergens declared by the vendor</dt>
          <dd className="mt-1 flex flex-wrap gap-1.5">
            {dish.allergenDeclaration !== "declared" ? (
              <span className="text-sm">Not provided. Ask the vendor before ordering.</span>
            ) : dish.allergens.length === 0 ? (
              <span className="text-sm">The vendor lists none. That is their statement, not a guarantee: ask every time.</span>
            ) : (
              dish.allergens.map((a) => <AllergenChip key={a.slug} name={a.name} level={a.level} highlight={avoid.includes(a.slug)} />)
            )}
          </dd>
          {dish.declaredAt && <dd className="mt-1 text-xs text-muted-foreground">Last updated by the vendor {formatDate(dish.declaredAt)}</dd>}
        </div>
        {dish.knowledgeGaps.length > 0 && (
          <div>
            <dt className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Ask about these too</dt>
            <dd className="mt-1">
              <ul className="space-y-0.5">
                {dish.knowledgeGaps.map((g) => (
                  <li key={g.allergen.slug} className={cn(avoid.includes(g.allergen.slug) && "font-semibold text-destructive")}>
                    {g.allergen.name}: {g.sources.map((s) => SOURCE_LABEL[s]).join(" and ")} ({g.via.join(", ")}) according to our database, but not declared by the vendor
                  </li>
                ))}
              </ul>
            </dd>
          </div>
        )}
        {dish.ingredients.length > 0 && (
          <div>
            <dt className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Ingredients {dish.ingredientListComplete ? "(the vendor says this is the full list)" : "(partial list)"}
            </dt>
            <dd className="mt-1">
              {dish.ingredients.map((i, n) => (
                <span key={`${i.name}-${n}`}>
                  {n > 0 && ", "}
                  {i.ingredient ? <Link className="underline" to={`/ingredients/${i.ingredient.slug}`}>{i.name}</Link> : i.name}
                  {i.notes && <span className="text-muted-foreground"> ({i.notes})</span>}
                </span>
              ))}
            </dd>
          </div>
        )}
        {dish.allergenNotes && (
          <div>
            <dt className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Vendor&apos;s allergen notes</dt>
            <dd className="mt-1">{dish.allergenNotes}</dd>
          </div>
        )}
        {dish.crossContactNotes && (
          <div>
            <dt className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Cross-contact</dt>
            <dd className="mt-1">{dish.crossContactNotes}</dd>
          </div>
        )}
      </dl>
    </article>
  );
}
