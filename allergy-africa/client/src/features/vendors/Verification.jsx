import { cn } from "@/lib/utils.js";
import { formatDate, IDENTITY_METHODS } from "./constants.js";

const pill = "inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium";

/** Business identity: who runs the business. Says nothing about the food. */
export function IdentityBadge({ identity, className }) {
  const verified = identity?.status === "verified";
  return (
    <span className={cn(pill, verified ? "bg-secondary/15 text-secondary" : "bg-muted text-muted-foreground", className)}>
      {verified ? "✓ Business identity verified" : "Business identity not verified"}
    </span>
  );
}

/** Ingredient and allergen statement of one dish. Never "safe". */
export function ClaimsBadge({ claims, className }) {
  const status = claims?.status ?? "vendor_declared";
  const style = { verified: "bg-secondary/15 text-secondary", disputed: "bg-destructive/15 text-destructive", vendor_declared: "bg-muted text-muted-foreground" }[status];
  const label = { verified: `Checked by Allergy Africa ${formatDate(claims.checkedAt)}`, disputed: "Reported as possibly inaccurate", vendor_declared: "Vendor's own information, not checked" }[status];
  return <span className={cn(pill, style, className)}>{label}</span>;
}

/**
 * The two kinds of verification side by side, each with what it does and does not mean.
 * Neither implies the other, and neither makes food allergen-safe.
 */
export function VerificationExplainer({ vendor }) {
  const verified = vendor.identity.status === "verified";
  return (
    <section aria-labelledby="verification-heading" className="rounded-2xl border p-5">
      <h2 id="verification-heading" className="font-display text-xl">What has been checked</h2>
      <div className="mt-3 grid gap-4 sm:grid-cols-2">
        <div className="rounded-xl bg-muted p-4 text-sm">
          <h3 className="font-semibold">Business identity</h3>
          <p className="mt-1">
            {verified
              ? `Verified ${formatDate(vendor.identity.verifiedAt)} by ${IDENTITY_METHODS[vendor.identity.method] ?? "a check by our team"}.`
              : "Not verified. We have not confirmed who runs this business."}
          </p>
          <p className="mt-2 text-xs text-muted-foreground">{vendor.identity.notice}</p>
        </div>
        <div className="rounded-xl bg-muted p-4 text-sm">
          <h3 className="font-semibold">Ingredients and allergens</h3>
          <p className="mt-1">
            {vendor.checkedDishCount > 0
              ? `${vendor.checkedDishCount} of ${vendor.dishCount} dishes had their ingredient and allergen statement checked by our team. The rest are the vendor's own information.`
              : "All dish information comes from the vendor and has not been checked by our team."}
          </p>
          <p className="mt-2 text-xs text-muted-foreground">{vendor.dishes?.[0]?.claims.notice}</p>
        </div>
      </div>
      <p className="mt-3 text-sm font-semibold">{vendor.allergenNotice}</p>
    </section>
  );
}
