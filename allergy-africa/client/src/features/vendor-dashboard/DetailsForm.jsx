import { useState } from "react";
import { vendorDashboardApi } from "@/api/services.js";
import { Field, inputClass } from "@/components/form/Field.jsx";
import { DAYS, LINK_TYPES, SERVICES, SHARED_EQUIPMENT, TYPES } from "@/features/vendors/constants.js";
import { useAllergens, useReference } from "@/hooks/queries.js";
import { cn } from "@/lib/utils.js";
import { useVendorMutation } from "./hooks.js";
import { MutationError, panel, primary, secondary } from "./shared.jsx";

const fromVendor = (v) => ({
  name: v.name,
  type: v.type,
  tagline: v.tagline,
  description: v.description,
  cuisines: v.cuisines.join(", "),
  services: v.services,
  country: v.country?.code ?? "",
  city: v.city,
  address: { line1: v.address.line1, line2: v.address.line2, area: v.address.area, postalCode: v.address.postalCode, directions: v.address.directions },
  showAddress: v.showAddress,
  contact: { phone: v.contact.phone, whatsapp: v.contact.whatsapp, email: v.contact.email, notes: v.contact.notes },
  links: v.links,
  hours: v.hours,
  hoursNote: v.hoursNote,
  kitchen: { allergensHandled: v.kitchen.allergensHandled.map((a) => a.slug), sharedEquipment: v.kitchen.sharedEquipment, crossContactNotes: v.kitchen.crossContactNotes, allergyPractices: v.kitchen.allergyPractices },
});

function Toggles({ options, selected, onChange, label }) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-1.5">
      {Object.entries(options).map(([value, text]) => {
        const on = selected.includes(value);
        return (
          <button key={value} type="button" aria-pressed={on} onClick={() => onChange(on ? selected.filter((s) => s !== value) : [...selected, value])}
            className={cn("rounded-full border px-3 py-1 text-xs", on ? "border-secondary bg-secondary text-primary-foreground" : "border-border")}>
            {text}
          </button>
        );
      })}
    </div>
  );
}

/** Business details, contact, hours, links and kitchen practices. Saved together with the version loaded. */
export function DetailsForm({ vendor }) {
  const [f, setF] = useState(() => fromVendor(vendor));
  const reference = useReference();
  const { data: allergens } = useAllergens();
  const save = useVendorMutation(vendor.id, () =>
    vendorDashboardApi.update(vendor.id, { version: vendor.version, ...f, cuisines: f.cuisines.split(",").map((c) => c.trim()).filter(Boolean) }),
  );
  const errors = save.error?.fieldErrors?.() ?? {};
  const set = (patch) => setF((x) => ({ ...x, ...patch }));
  const sub = (key, patch) => setF((x) => ({ ...x, [key]: { ...x[key], ...patch } }));
  const countries = reference.data?.worldCountries ?? [];

  return (
    <form className="space-y-6" onSubmit={(e) => { e.preventDefault(); save.mutate(); }} noValidate>
      <section className={`${panel} grid gap-4 sm:grid-cols-2`} aria-label="About the business">
        <Field label="Business name" hint={vendor.identity.status === "verified" ? "Changing the name sends your identity verification back for a new check." : undefined} error={errors.name}>
          <input className={inputClass} maxLength={120} value={f.name} onChange={(e) => set({ name: e.target.value })} />
        </Field>
        <Field label="Type" error={errors.type}>
          <select className={inputClass} value={f.type} onChange={(e) => set({ type: e.target.value })}>
            {TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
          </select>
        </Field>
        <Field className="sm:col-span-2" label="Tagline" error={errors.tagline}>
          <input className={inputClass} maxLength={160} value={f.tagline} onChange={(e) => set({ tagline: e.target.value })} />
        </Field>
        <Field className="sm:col-span-2" label="Description" hint="What you make and how. Don't describe food as allergen-free or safe; say what it contains and how it is prepared." error={errors.description}>
          <textarea className={inputClass} rows={5} maxLength={3000} value={f.description} onChange={(e) => set({ description: e.target.value })} />
        </Field>
        <Field label="Cuisines" hint="Comma-separated, e.g. Yoruba, Ghanaian" error={errors.cuisines}>
          <input className={inputClass} value={f.cuisines} onChange={(e) => set({ cuisines: e.target.value })} />
        </Field>
        <div>
          <p className="mb-1 text-sm font-semibold">Services</p>
          <Toggles label="Services" options={SERVICES} selected={f.services} onChange={(services) => set({ services })} />
        </div>
      </section>

      <section className={`${panel} grid gap-4 sm:grid-cols-2`} aria-label="Location">
        <Field label="Country" error={errors.country}>
          <select className={inputClass} value={f.country} onChange={(e) => set({ country: e.target.value })}>
            <option value="">Choose a country</option>
            {countries.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}
          </select>
        </Field>
        <Field label="City or town" error={errors.city}><input className={inputClass} value={f.city} onChange={(e) => set({ city: e.target.value })} /></Field>
        <Field label="Address line 1" error={errors.address}><input className={inputClass} value={f.address.line1} onChange={(e) => sub("address", { line1: e.target.value })} /></Field>
        <Field label="Address line 2"><input className={inputClass} value={f.address.line2} onChange={(e) => sub("address", { line2: e.target.value })} /></Field>
        <Field label="Area or neighbourhood" hint="Always shown"><input className={inputClass} value={f.address.area} onChange={(e) => sub("address", { area: e.target.value })} /></Field>
        <Field label="Postal code"><input className={inputClass} value={f.address.postalCode} onChange={(e) => sub("address", { postalCode: e.target.value })} /></Field>
        <Field className="sm:col-span-2" label="Directions"><input className={inputClass} value={f.address.directions} onChange={(e) => sub("address", { directions: e.target.value })} /></Field>
        <label className="flex items-center gap-2 text-sm sm:col-span-2">
          <input type="checkbox" checked={f.showAddress} onChange={(e) => set({ showAddress: e.target.checked })} />
          Show the street address publicly (turn off if you trade from home; your city and area are still shown)
        </label>
      </section>

      <section className={`${panel} grid gap-4 sm:grid-cols-2`} aria-label="Contact and links">
        <Field label="Phone" hint="Shown publicly" error={errors.contact}><input className={inputClass} value={f.contact.phone} onChange={(e) => sub("contact", { phone: e.target.value })} /></Field>
        <Field label="WhatsApp" hint="Shown publicly"><input className={inputClass} value={f.contact.whatsapp} onChange={(e) => sub("contact", { whatsapp: e.target.value })} /></Field>
        <Field label="Email" hint="Shown publicly"><input type="email" className={inputClass} value={f.contact.email} onChange={(e) => sub("contact", { email: e.target.value })} /></Field>
        <Field label="Contact notes" hint="e.g. Orders by WhatsApp only"><input className={inputClass} value={f.contact.notes} onChange={(e) => sub("contact", { notes: e.target.value })} /></Field>
        <div className="sm:col-span-2">
          <p className="mb-1 text-sm font-semibold">Website and social links</p>
          {errors.links && <p className="text-xs text-destructive">{errors.links}</p>}
          {f.links.map((l, i) => (
            <div key={i} className="mb-2 flex gap-2">
              <select aria-label={`Link ${i + 1} type`} className={`${inputClass} max-w-40`} value={l.type} onChange={(e) => set({ links: f.links.map((x, n) => (n === i ? { ...x, type: e.target.value } : x)) })}>
                {Object.entries(LINK_TYPES).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
              </select>
              <input aria-label={`Link ${i + 1} address`} className={inputClass} placeholder="https://" value={l.url} onChange={(e) => set({ links: f.links.map((x, n) => (n === i ? { ...x, url: e.target.value } : x)) })} />
              <button type="button" className="text-sm text-destructive" onClick={() => set({ links: f.links.filter((_, n) => n !== i) })}>Remove</button>
            </div>
          ))}
          {f.links.length < 10 && <button type="button" className={secondary} onClick={() => set({ links: [...f.links, { type: "website", url: "" }] })}>+ Add link</button>}
        </div>
      </section>

      <section className={panel} aria-label="Opening hours">
        <h2 className="font-semibold">Opening hours</h2>
        <p className="text-xs text-muted-foreground">Local time, 24-hour clock. A closing time earlier than the opening time means past midnight.</p>
        {errors.hours && <p className="text-xs text-destructive">{errors.hours}</p>}
        <div className="mt-2 space-y-2">
          {f.hours.map((h, i) => (
            <div key={i} className="flex flex-wrap items-center gap-2">
              <select aria-label={`Period ${i + 1} day`} className={`${inputClass} max-w-40`} value={h.day} onChange={(e) => set({ hours: f.hours.map((x, n) => (n === i ? { ...x, day: Number(e.target.value) } : x)) })}>
                {DAYS.map((d, n) => <option key={d} value={n}>{d}</option>)}
              </select>
              <input aria-label={`Period ${i + 1} opens`} type="time" className={`${inputClass} max-w-32`} value={h.opens} onChange={(e) => set({ hours: f.hours.map((x, n) => (n === i ? { ...x, opens: e.target.value } : x)) })} />
              <span>to</span>
              <input aria-label={`Period ${i + 1} closes`} type="time" className={`${inputClass} max-w-32`} value={h.closes} onChange={(e) => set({ hours: f.hours.map((x, n) => (n === i ? { ...x, closes: e.target.value } : x)) })} />
              <button type="button" className="text-sm text-destructive" onClick={() => set({ hours: f.hours.filter((_, n) => n !== i) })}>Remove</button>
            </div>
          ))}
        </div>
        <button type="button" className={`${secondary} mt-2`} onClick={() => set({ hours: [...f.hours, { day: 1, opens: "09:00", closes: "17:00" }] })}>+ Add opening period</button>
        <Field className="mt-3" label="Hours note" hint="e.g. Closed on public holidays; orders by appointment" error={errors.hoursNote}>
          <input className={inputClass} value={f.hoursNote} onChange={(e) => set({ hoursNote: e.target.value })} />
        </Field>
      </section>

      <section className={`${panel} space-y-4`} aria-label="Kitchen and cross-contact">
        <h2 className="font-semibold">Kitchen and cross-contact</h2>
        <div>
          <p className="mb-1 text-sm font-semibold">Allergens used anywhere in your kitchen</p>
          <Toggles label="Allergens handled" options={Object.fromEntries((allergens ?? []).map((a) => [a.slug, a.name]))} selected={f.kitchen.allergensHandled} onChange={(allergensHandled) => sub("kitchen", { allergensHandled })} />
        </div>
        <div>
          <p className="mb-1 text-sm font-semibold">Equipment shared between dishes</p>
          <Toggles label="Shared equipment" options={SHARED_EQUIPMENT} selected={f.kitchen.sharedEquipment} onChange={(sharedEquipment) => sub("kitchen", { sharedEquipment })} />
        </div>
        <Field label="Cross-contact notes" error={errors.kitchen}>
          <textarea className={inputClass} rows={3} value={f.kitchen.crossContactNotes} onChange={(e) => sub("kitchen", { crossContactNotes: e.target.value })} />
        </Field>
        <Field label="How you handle allergy requests" hint="e.g. We can cook a separate pot with notice; we cannot avoid groundnut dust">
          <textarea className={inputClass} rows={3} value={f.kitchen.allergyPractices} onChange={(e) => sub("kitchen", { allergyPractices: e.target.value })} />
        </Field>
      </section>

      <div className="flex items-center gap-3">
        <button className={primary} disabled={save.isPending}>{save.isPending ? "Saving…" : "Save details"}</button>
        {save.isSuccess && <span role="status" className="text-sm">Saved.</span>}
      </div>
      <MutationError error={save.error} />
    </form>
  );
}
