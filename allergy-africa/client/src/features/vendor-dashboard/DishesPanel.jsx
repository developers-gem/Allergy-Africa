import { useRef, useState } from "react";
import { contentApi, vendorDashboardApi } from "@/api/services.js";
import { ConfirmButton } from "@/components/common/ConfirmButton.jsx";
import { Field, inputClass } from "@/components/form/Field.jsx";
import { ClaimsBadge } from "@/features/vendors/Verification.jsx";
import { useAllergens } from "@/hooks/queries.js";
import { cn } from "@/lib/utils.js";
import { useVendorMutation } from "./hooks.js";
import { MutationError, panel, primary, RecordPicker, secondary } from "./shared.jsx";

const blank = { name: "", description: "", section: "", price: "", available: true, dish: null, ingredients: [], ingredientListComplete: false, allergenDeclaration: "not_provided", allergens: [], allergenNotes: "", crossContactNotes: "" };

const fromDish = (d) => ({
  name: d.name,
  description: d.description,
  section: d.section,
  price: d.price,
  available: d.available,
  dish: d.knowledgeDish ? { id: d.knowledgeDish.id, name: d.knowledgeDish.name } : null,
  ingredients: d.ingredients.map((i) => ({ name: i.name, notes: i.notes, ingredient: i.ingredient ? { id: i.ingredient.id, name: i.ingredient.name } : null })),
  ingredientListComplete: d.ingredientListComplete,
  allergenDeclaration: d.allergenDeclaration,
  allergens: d.allergens.map((a) => ({ slug: a.slug, level: a.level, note: a.note })),
  allergenNotes: d.allergenNotes,
  crossContactNotes: d.crossContactNotes,
});

const toBody = (f) => ({
  ...f,
  dish: f.dish?.id ?? null,
  ingredients: f.ingredients.filter((i) => i.name.trim()).map((i) => ({ name: i.name, notes: i.notes, ingredient: i.ingredient?.id ?? null })),
  allergens: f.allergenDeclaration === "declared" ? f.allergens : [],
});

/** Add or edit one dish: description, ingredients, declared allergens and cross-contact notes. */
function DishEditor({ vendor, dish, onDone }) {
  const [f, setF] = useState(() => (dish ? fromDish(dish) : blank));
  const { data: allergens } = useAllergens();
  const save = useVendorMutation(vendor.id, () => (dish ? vendorDashboardApi.updateDish(vendor.id, dish.id, { version: dish.version, ...toBody(f) }) : vendorDashboardApi.addDish(vendor.id, toBody(f))), { onSuccess: onDone });
  const errors = save.error?.fieldErrors?.() ?? {};
  const set = (patch) => setF((x) => ({ ...x, ...patch }));
  const level = (slug) => f.allergens.find((a) => a.slug === slug)?.level ?? null;
  const cycle = (slug) => {
    const current = level(slug);
    const next = current === null ? "contains" : current === "contains" ? "may_contain" : null;
    set({ allergens: next ? [...f.allergens.filter((a) => a.slug !== slug), { slug, level: next, note: "" }] : f.allergens.filter((a) => a.slug !== slug) });
  };
  const checked = dish && dish.claims.status !== "vendor_declared";

  return (
    <form className={`${panel} space-y-4 border-2 border-primary`} onSubmit={(e) => { e.preventDefault(); save.mutate(); }} noValidate aria-label={dish ? `Edit ${dish.name}` : "Add a dish"}>
      <h3 className="font-display text-xl">{dish ? `Edit ${dish.name}` : "Add a dish or product"}</h3>
      {checked && (
        <p className="rounded-lg bg-accent p-3 text-sm">
          Our team {dish.claims.status === "verified" ? "checked" : "flagged"} this dish&apos;s information. Changing its name, ingredients, allergens or notes
          returns it to &ldquo;vendor&apos;s own information, not checked&rdquo;.
        </p>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Name" error={errors.name}><input className={inputClass} maxLength={120} value={f.name} onChange={(e) => set({ name: e.target.value })} /></Field>
        <Field label="Menu section" hint="e.g. Soups, Snacks"><input className={inputClass} maxLength={60} value={f.section} onChange={(e) => set({ section: e.target.value })} /></Field>
        <Field className="sm:col-span-2" label="Description" error={errors.description}><textarea className={inputClass} rows={2} maxLength={1000} value={f.description} onChange={(e) => set({ description: e.target.value })} /></Field>
        <Field label="Price" hint="As you'd write it, e.g. ₦2,500"><input className={inputClass} maxLength={40} value={f.price} onChange={(e) => set({ price: e.target.value })} /></Field>
        <label className="flex items-center gap-2 self-end text-sm">
          <input type="checkbox" checked={f.available} onChange={(e) => set({ available: e.target.checked })} />
          Currently available
        </label>
        <div className="sm:col-span-2">
          <p className="mb-1 text-sm font-semibold">Same dish in our food database (optional)</p>
          <p className="mb-2 text-xs text-muted-foreground">Linking lets customers see what this dish usually contains, so they know what to ask about.</p>
          <RecordPicker label="Database dish" placeholder="Search dishes, e.g. egusi" value={f.dish} onChange={(dishRef) => set({ dish: dishRef })} search={(q) => contentApi.dishes({ q, limit: 8 })} />
        </div>
      </div>

      <fieldset className="space-y-2">
        <legend className="text-sm font-semibold">Ingredients</legend>
        {errors.ingredients && <p className="text-xs text-destructive">{errors.ingredients}</p>}
        {f.ingredients.map((ing, i) => (
          <div key={i} className="grid gap-2 rounded-lg bg-muted p-3 sm:grid-cols-[1fr_1fr_auto]">
            <input aria-label={`Ingredient ${i + 1}`} className={inputClass} placeholder="Ingredient as you call it" value={ing.name} onChange={(e) => set({ ingredients: f.ingredients.map((x, n) => (n === i ? { ...x, name: e.target.value } : x)) })} />
            <RecordPicker label={`Ingredient ${i + 1} in our database`} placeholder="Match to our database (optional)" value={ing.ingredient} onChange={(ref) => set({ ingredients: f.ingredients.map((x, n) => (n === i ? { ...x, ingredient: ref } : x)) })} search={(q) => contentApi.ingredients({ q, limit: 8 })} />
            <button type="button" className="text-sm text-destructive" onClick={() => set({ ingredients: f.ingredients.filter((_, n) => n !== i) })}>Remove</button>
          </div>
        ))}
        <button type="button" className={secondary} onClick={() => set({ ingredients: [...f.ingredients, { name: "", notes: "", ingredient: null }] })}>+ Add ingredient</button>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={f.ingredientListComplete} onChange={(e) => set({ ingredientListComplete: e.target.checked })} />
          This is the full ingredient list, including seasonings, stock cubes and oils
        </label>
      </fieldset>

      <fieldset className="space-y-2">
        <legend className="text-sm font-semibold">Allergens</legend>
        <div className="flex flex-wrap gap-4 text-sm" role="radiogroup" aria-label="Allergen information">
          <label className="flex items-center gap-2">
            <input type="radio" name="declaration" checked={f.allergenDeclaration === "declared"} onChange={() => set({ allergenDeclaration: "declared" })} />
            I have checked this dish&apos;s allergens
          </label>
          <label className="flex items-center gap-2">
            <input type="radio" name="declaration" checked={f.allergenDeclaration === "not_provided"} onChange={() => set({ allergenDeclaration: "not_provided" })} />
            Not provided yet
          </label>
        </div>
        {f.allergenDeclaration === "declared" && (
          <>
            <p className="text-xs text-muted-foreground">Tap once for &ldquo;contains&rdquo;, twice for &ldquo;may contain&rdquo; (for example from shared pots or oil), three times to clear. Leaving all clear tells customers you list none: they will still be told to ask.</p>
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Allergens in this dish">
              {allergens?.map((a) => {
                const l = level(a.slug);
                return (
                  <button key={a.slug} type="button" aria-pressed={Boolean(l)} onClick={() => cycle(a.slug)}
                    className={cn("rounded-full border px-2.5 py-0.5 text-xs", l === "contains" ? "border-destructive bg-destructive text-destructive-foreground" : l === "may_contain" ? "border-destructive bg-destructive/10 text-destructive" : "border-border bg-card")}>
                    {a.name}{l === "may_contain" ? " · may contain" : l === "contains" ? " · contains" : ""}
                  </button>
                );
              })}
            </div>
          </>
        )}
        {errors.allergenDeclaration && <p className="text-xs text-destructive">{errors.allergenDeclaration}</p>}
        <Field label="Allergen notes" hint="e.g. Crayfish in every pot; can leave it out with a day's notice" error={errors.allergenNotes}>
          <textarea className={inputClass} rows={2} value={f.allergenNotes} onChange={(e) => set({ allergenNotes: e.target.value })} />
        </Field>
        <Field label="Cross-contact notes" hint="e.g. Fried in the same oil as fish" error={errors.crossContactNotes}>
          <textarea className={inputClass} rows={2} value={f.crossContactNotes} onChange={(e) => set({ crossContactNotes: e.target.value })} />
        </Field>
      </fieldset>

      <MutationError error={save.error} />
      <div className="flex gap-3">
        <button className={primary} disabled={save.isPending}>{save.isPending ? "Saving…" : dish ? "Save dish" : "Add dish"}</button>
        <button type="button" className="text-sm" onClick={onDone}>Cancel</button>
      </div>
    </form>
  );
}

function DishPhoto({ vendor, dish }) {
  const file = useRef();
  const [alt, setAlt] = useState("");
  const upload = useVendorMutation(vendor.id, () => vendorDashboardApi.setDishImage(vendor.id, dish.id, file.current.files[0], alt), { onSuccess: () => setAlt("") });
  const remove = useVendorMutation(vendor.id, () => vendorDashboardApi.removeDishImage(vendor.id, dish.id));
  return (
    <div className="mt-2 text-xs">
      {dish.image ? (
        <div className="flex items-center gap-2">
          <img src={dish.image.url} alt={dish.image.alt} loading="lazy" decoding="async" className="h-12 w-16 rounded object-cover" />
          <button type="button" className="text-destructive" onClick={() => remove.mutate()}>Remove photo</button>
        </div>
      ) : (
        <form className="flex flex-wrap items-center gap-2" onSubmit={(e) => { e.preventDefault(); upload.mutate(); }}>
          <input ref={file} type="file" accept="image/jpeg,image/png,image/webp" aria-label={`Photo of ${dish.name}`} required />
          <input className="rounded border px-2 py-1" placeholder="Describe the photo" aria-label={`Description of the photo of ${dish.name}`} value={alt} onChange={(e) => setAlt(e.target.value)} required minLength={3} />
          <button className="font-semibold text-primary-ink" disabled={upload.isPending}>{upload.isPending ? "Uploading…" : "Add photo"}</button>
        </form>
      )}
      <MutationError error={upload.error ?? remove.error} />
    </div>
  );
}

export function DishesPanel({ vendor }) {
  const [editing, setEditing] = useState(null); // null | "new" | dish id
  const askCheck = useVendorMutation(vendor.id, (dishId) => vendorDashboardApi.requestClaimsCheck(vendor.id, dishId));
  const removeMutation = useVendorMutation(vendor.id, (dishId) => vendorDashboardApi.removeDish(vendor.id, dishId));

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        Your dish information is shown as your own statement. Customers are always told to confirm with you, and no dish is ever labelled allergen-safe. Once your
        listing is published you can ask our team to check a dish&apos;s ingredients and allergens.
      </p>
      {editing === "new" ? (
        <DishEditor vendor={vendor} onDone={() => setEditing(null)} />
      ) : (
        <button type="button" className={primary} onClick={() => setEditing("new")}>+ Add a dish or product</button>
      )}
      <ul className="space-y-3">
        {vendor.dishes.map((d) =>
          editing === d.id ? (
            <li key={d.id}><DishEditor vendor={vendor} dish={d} onDone={() => setEditing(null)} /></li>
          ) : (
            <li key={d.id} className={panel}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h3 className="font-semibold">{d.name}{!d.available && <span className="ml-2 text-xs font-normal text-muted-foreground">(not available)</span>}</h3>
                  <p className="text-xs text-muted-foreground">
                    {d.allergenDeclaration === "declared" ? (d.allergens.length ? `Declared: ${d.allergens.map((a) => `${a.name}${a.level === "may_contain" ? " (may contain)" : ""}`).join(", ")}` : "Declared: none listed") : "Allergens not provided yet"}
                    {" · "}
                    {d.ingredients.length} ingredients{d.ingredientListComplete ? " (full list)" : ""}
                  </p>
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    <ClaimsBadge claims={d.claims} />
                    {d.claims.status === "disputed" && <span className="text-xs text-destructive">{d.claims.publicNote}</span>}
                    {d.claims.checkRequestedAt && d.claims.status !== "verified" && <span className="text-xs">Check requested</span>}
                  </div>
                  <DishPhoto vendor={vendor} dish={d} />
                </div>
                <div className="flex flex-col items-end gap-2">
                  <button type="button" className="text-sm font-semibold text-primary-ink" onClick={() => setEditing(d.id)}>Edit</button>
                  {vendor.listing.status === "approved" && d.allergenDeclaration === "declared" && d.claims.status !== "verified" && !d.claims.checkRequestedAt && (
                    <button type="button" className="text-xs font-semibold" onClick={() => askCheck.mutate(d.id)}>Ask our team to check</button>
                  )}
                  <ConfirmButton title={`Delete ${d.name}?`} description="It is removed from your listing. This can't be undone." onConfirm={() => removeMutation.mutateAsync(d.id)} />
                </div>
              </div>
            </li>
          ),
        )}
      </ul>
      <MutationError error={askCheck.error} />
    </div>
  );
}
