import { Notice } from "./Notice.jsx";

/** Shown wherever allergen filters are used: filtering can never prove a dish is safe. */
export function FilterSafetyNote({ className }) {
  return (
    <Notice tone="warning" className={className}>
      <b>Hiding allergens does not make a dish safe.</b> We hide dishes where an allergen appears at any level in our records, but recipes vary by
      cook and our data may be incomplete. Always ask what is in the food.
    </Notice>
  );
}

/** For dishes with no recorded allergens. */
export function NoAllergensRecorded() {
  return <span className="rounded-full bg-muted px-2.5 py-0.5 text-xs">No allergens recorded — this does not mean it is safe; always ask the cook</span>;
}
