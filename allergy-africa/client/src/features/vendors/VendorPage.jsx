import { Link, useParams } from "react-router";
import { AllergenChip } from "@/components/common/AllergenChip.jsx";
import { AllergenFilter } from "@/components/common/AllergenFilter.jsx";
import { ErrorState } from "@/components/common/ErrorState.jsx";
import { LoadingState } from "@/components/common/LoadingState.jsx";
import { Notice } from "@/components/common/Notice.jsx";
import { PageHeader } from "@/components/layout/PageHeader.jsx";
import { SaveButton } from "@/features/personal/SaveButton.jsx";
import { useVendor } from "@/hooks/queries.js";
import { useAvoidList } from "@/hooks/useAvoidList.js";
import { DAYS, LINK_TYPES, LISTING_STATUS, SERVICES, SHARED_EQUIPMENT, typeLabel } from "./constants.js";
import { DishDisclosure } from "./DishDisclosure.jsx";
import { FeedbackSection } from "./FeedbackSection.jsx";
import { ReportForm } from "./ReportForm.jsx";
import { IdentityBadge, VerificationExplainer } from "./Verification.jsx";

function OpeningHours({ hours, note }) {
  if (!hours.length && !note) return <p className="text-sm text-muted-foreground">Opening hours not provided.</p>;
  const byDay = DAYS.map((name, day) => ({ name, periods: hours.filter((h) => h.day === day) }));
  return (
    <>
      {hours.length > 0 && (
        <table className="w-full text-sm">
          <caption className="sr-only">Opening hours (local time)</caption>
          <tbody>
            {byDay.map((d) => (
              <tr key={d.name}>
                <th scope="row" className="py-0.5 pr-4 text-left font-normal text-muted-foreground">{d.name}</th>
                <td className="py-0.5">{d.periods.length ? d.periods.map((p) => `${p.opens}–${p.closes}${p.closes < p.opens ? " (next day)" : ""}`).join(", ") : "Closed"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {note && <p className="mt-2 text-sm">{note}</p>}
    </>
  );
}

export function VendorPage() {
  const { slug } = useParams();
  const { avoid, toggle } = useAvoidList();
  const { data: v, isLoading, error, refetch } = useVendor(slug, avoid);

  if (isLoading) return <LoadingState variant="detail" className="mx-auto max-w-6xl px-6 py-16" label="Loading vendor…" />;
  if (error) return <ErrorState className="mx-auto max-w-6xl px-6 py-16" error={error} title="Couldn't load this vendor" onRetry={refetch} />;

  const address = [v.address.line1, v.address.line2, v.address.area, v.city, v.address.postalCode, v.country?.name].filter(Boolean).join(", ");
  const sections = [...new Set(v.dishes.map((d) => d.section))];
  return (
    <>
      <title>{`${v.name} — AllergyAfrica vendors`}</title>
      <PageHeader title={v.name} subtitle={`${typeLabel(v.type)} · ${v.city}${v.country ? `, ${v.country.name}` : ""}${v.tagline ? ` · ${v.tagline}` : ""}`}>
        {!v.preview && <div className="mt-5"><SaveButton type="vendor" id={v.id} name={v.name} className="border-primary-foreground/60 hover:border-primary-foreground" /></div>}
      </PageHeader>
      <section className="mx-auto max-w-6xl space-y-8 px-6 py-10">
        <Link to="/vendors" className="text-sm font-semibold text-primary-ink">← All vendors</Link>
        {v.preview && (
          <Notice tone="warning" role="status">
            Preview: this listing is <b>{LISTING_STATUS[v.preview.status]?.label.toLowerCase() ?? v.preview.status}</b> and is not visible to the public.
          </Notice>
        )}
        <div className="flex flex-wrap gap-2">
          {v.featured && <span className="rounded-full bg-primary/10 px-2.5 py-0.5 text-xs font-medium text-primary">Featured by our team (not an allergen endorsement)</span>}
          <IdentityBadge identity={v.identity} />
        </div>

        {v.images.length > 0 && (
          <ul className="flex snap-x gap-3 overflow-x-auto pb-2" aria-label="Photos">
            {v.images.map((img) => (
              <li key={img.id} className="shrink-0 snap-start">
                <img src={img.url} alt={img.alt} width={img.width} height={img.height} loading="lazy" className="h-56 w-auto rounded-xl object-cover" />
              </li>
            ))}
          </ul>
        )}

        <div className="grid gap-8 lg:grid-cols-[2fr_1fr]">
          <div className="space-y-4">
            {v.description && <p className="whitespace-pre-line">{v.description}</p>}
            {(v.cuisines.length > 0 || v.services.length > 0) && (
              <p className="text-sm text-muted-foreground">{[...v.cuisines, ...v.services.map((s) => SERVICES[s] ?? s)].join(" · ")}</p>
            )}
          </div>
          <aside className="space-y-5 rounded-2xl border p-5 text-sm" aria-label="Contact and hours">
            <div>
              <h2 className="font-semibold">Where</h2>
              <p className="mt-1">{address}</p>
              {v.addressHidden && <p className="mt-1 text-xs text-muted-foreground">The street address is shared on request.</p>}
              {v.address.directions && <p className="mt-1 text-muted-foreground">{v.address.directions}</p>}
            </div>
            <div>
              <h2 className="font-semibold">Contact</h2>
              <ul className="mt-1 space-y-1">
                {v.contact.phone && <li>Phone: <a className="underline" href={`tel:${v.contact.phone.replace(/[^+\d]/g, "")}`}>{v.contact.phone}</a></li>}
                {v.contact.whatsapp && <li>WhatsApp: <a className="underline" href={`https://wa.me/${v.contact.whatsapp.replace(/\D/g, "")}`} rel="noopener noreferrer" target="_blank">{v.contact.whatsapp}</a></li>}
                {v.contact.email && <li>Email: <a className="underline" href={`mailto:${v.contact.email}`}>{v.contact.email}</a></li>}
                {v.links.map((l) => (
                  <li key={l.url}>
                    <a className="underline" href={l.url} rel="noopener noreferrer nofollow ugc" target="_blank">{LINK_TYPES[l.type] ?? "Link"}</a>
                  </li>
                ))}
              </ul>
              {v.contact.notes && <p className="mt-1 text-muted-foreground">{v.contact.notes}</p>}
            </div>
            <div>
              <h2 className="font-semibold">Opening hours</h2>
              <div className="mt-1"><OpeningHours hours={v.hours} note={v.hoursNote} /></div>
            </div>
          </aside>
        </div>

        <VerificationExplainer vendor={v} />

        <section aria-labelledby="kitchen-heading" className="rounded-2xl border p-5">
          <h2 id="kitchen-heading" className="font-display text-xl">Kitchen and cross-contact</h2>
          <p className="mt-1 text-xs text-muted-foreground">As stated by the vendor.</p>
          {v.kitchen.allergensHandled.length > 0 && (
            <div className="mt-3">
              <h3 className="text-sm font-semibold">Allergens handled in this kitchen</h3>
              <div className="mt-1 flex flex-wrap gap-1.5">
                {v.kitchen.allergensHandled.map((a) => <AllergenChip key={a.slug} name={a.name} highlight={avoid.includes(a.slug)} />)}
              </div>
            </div>
          )}
          {v.kitchen.sharedEquipment.length > 0 && <p className="mt-3 text-sm">{v.kitchen.sharedEquipment.map((e) => SHARED_EQUIPMENT[e] ?? e).join(" · ")}</p>}
          {v.kitchen.crossContactNotes && <p className="mt-3 text-sm">{v.kitchen.crossContactNotes}</p>}
          {v.kitchen.allergyPractices && (
            <div className="mt-3 text-sm">
              <h3 className="font-semibold">How they handle allergy requests</h3>
              <p className="mt-1">{v.kitchen.allergyPractices}</p>
            </div>
          )}
          {!v.kitchen.allergensHandled.length && !v.kitchen.sharedEquipment.length && !v.kitchen.crossContactNotes && !v.kitchen.allergyPractices && (
            <p className="mt-3 text-sm">The vendor has not described their kitchen. Ask how food is prepared.</p>
          )}
        </section>

        <section aria-labelledby="menu-heading">
          <h2 id="menu-heading" className="font-display text-2xl">Dishes and products</h2>
          <AllergenFilter className="mt-3" selected={avoid} onToggle={toggle} label="Highlight what I avoid:" />
          {v.dishes.length === 0 ? (
            <p className="mt-4 text-sm text-muted-foreground">No dishes listed.</p>
          ) : (
            sections.map((section) => (
              <div key={section || "_"} className="mt-5">
                {section && <h3 className="mb-2 text-sm font-semibold uppercase tracking-wider text-muted-foreground">{section}</h3>}
                <div className="space-y-3">
                  {v.dishes.filter((d) => d.section === section).map((d) => <DishDisclosure key={d.id} dish={d} avoid={avoid} />)}
                </div>
              </div>
            ))
          )}
        </section>

        {!v.preview && <FeedbackSection vendor={v} />}
        {!v.preview && <ReportForm vendor={v} />}
      </section>
    </>
  );
}
