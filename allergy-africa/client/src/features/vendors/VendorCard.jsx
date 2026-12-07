import { Link } from "react-router";
import { FoodImage } from "@/components/common/FoodImage.jsx";
import { StoreIcon } from "@/components/common/icons.jsx";
import { RISK } from "@/components/common/risk.js";
import { typeLabel } from "./constants.js";
import { IdentityBadge } from "./Verification.jsx";

/* Each line's risk level: what the vendor declares, what we know about the dish, or nothing known. */
const LINE_RISK = { declared_contains: "high", declared_may_contain: "possible", usually_contains: "possible", not_provided: "unknown", not_declared: "unknown" };

const AVOID_LINES = [
  ["declared_contains", (one) => (one ? "dish the vendor says contains them" : "dishes the vendor says contain them")],
  ["declared_may_contain", (one) => (one ? "dish the vendor says may contain them" : "dishes the vendor says may contain them")],
  ["usually_contains", (one) => (one ? "dish that usually contains them, though not declared" : "dishes that usually contain them, though not declared")],
  ["not_provided", (one) => (one ? "dish without allergen information" : "dishes without allergen information")],
  ["not_declared", (one) => (one ? "dish where the vendor doesn't declare them (not a guarantee)" : "dishes where the vendor doesn't declare them (not a guarantee)")],
];

/** Directory entry. Identity and checked dishes are shown separately; neither implies the other. */
export function VendorCard({ vendor, avoidNames }) {
  return (
    <article className="flex flex-col overflow-hidden rounded-2xl border bg-card shadow-sm transition hover:shadow-md">
      {vendor.cover ? (
        <FoodImage image={vendor.cover} aspect="aspect-[16/9]" sizes="(min-width: 1024px) 360px, 100vw" />
      ) : (
        <div className="flex h-16 items-center justify-center bg-secondary/10 text-secondary" aria-hidden="true">
          <StoreIcon className="size-6" />
        </div>
      )}
      <div className="flex flex-1 flex-col p-5">
        <div className="text-xs uppercase tracking-widest text-secondary">
          {typeLabel(vendor.type)} · {vendor.city}
          {vendor.country ? `, ${vendor.country.name}` : ""}
        </div>
        <h2 className="mt-1 font-display text-2xl">
          <Link to={`/vendors/${vendor.slug}`} className="hover:underline">
            {vendor.name}
          </Link>
        </h2>
        {vendor.tagline && <p className="mt-1 text-sm">{vendor.tagline}</p>}
        <div className="mt-3 flex flex-wrap gap-1.5">
          {vendor.featured && <span className="rounded-full bg-primary/10 px-2.5 py-0.5 text-xs font-medium text-primary-ink" title="Chosen by our team to showcase. Not an allergen endorsement.">Featured</span>}
          <IdentityBadge identity={vendor.identity} />
          <span className="rounded-full bg-muted px-2.5 py-0.5 text-xs">
            {vendor.checkedDishCount > 0 ? `${vendor.checkedDishCount} of ${vendor.dishCount} dishes checked by our team` : "Dish information from the vendor, not checked"}
          </span>
        </div>
        {vendor.dishNames.length > 0 && <p className="mt-3 text-sm text-muted-foreground">{vendor.dishNames.join(" · ")}</p>}
        {vendor.avoidSummary && (
          <div className="mt-3 rounded-xl border bg-background/60 p-3 text-xs">
            <p className="font-semibold">For {avoidNames}:</p>
            <ul className="mt-1.5 space-y-1">
              {AVOID_LINES.filter(([k]) => vendor.avoidSummary[k] > 0).map(([k, text]) => {
                const r = RISK[LINE_RISK[k]];
                return (
                  <li key={k} className="flex items-start gap-1.5">
                    <r.Icon className={`mt-px size-3.5 ${r.ink}`} />
                    <span>
                      <span className="sr-only">{r.label}: </span>
                      <span>{`${vendor.avoidSummary[k]} ${text(vendor.avoidSummary[k] === 1)}`}</span>
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </div>
    </article>
  );
}
