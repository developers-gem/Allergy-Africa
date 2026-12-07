import { useState } from "react";
import { CheckIcon, CircleIcon } from "@/components/common/icons.jsx";
import { useNavigate } from "react-router";
import { vendorDashboardApi } from "@/api/services.js";
import { ConfirmButton } from "@/components/common/ConfirmButton.jsx";
import { Notice } from "@/components/common/Notice.jsx";
import { Field, inputClass } from "@/components/form/Field.jsx";
import { formatDate, IDENTITY_METHODS, IDENTITY_STATUS } from "@/features/vendors/constants.js";
import { useVendorMutation } from "./hooks.js";
import { MutationError, panel, primary, secondary } from "./shared.jsx";

/** What still blocks submission, computed from the listing (the API checks again on submit). */
function checklist(v) {
  const available = v.dishes.filter((d) => d.available);
  return [
    { done: Boolean(v.country), text: "Country chosen", tab: "details" },
    { done: v.description.length >= 30, text: "Business description (at least 30 characters)", tab: "details" },
    { done: Boolean(v.contact.phone || v.contact.whatsapp || v.contact.email || v.links.length), text: "At least one way to contact you", tab: "details" },
    { done: available.length > 0, text: "At least one available dish or product", tab: "dishes" },
    { done: available.length > 0 && available.every((d) => d.allergenDeclaration === "declared"), text: "Allergens stated for every available dish", tab: "dishes" },
  ];
}

function IdentityRequest({ vendor }) {
  const [open, setOpen] = useState(false);
  const i = vendor.identity;
  const [f, setF] = useState({ legalName: i.legalName, registrationNumber: i.registrationNumber, registrationAuthority: i.registrationAuthority, contactName: i.contactName, contactRole: i.contactRole, applicantNotes: i.applicantNotes });
  const send = useVendorMutation(vendor.id, () => vendorDashboardApi.requestIdentity(vendor.id, f), { onSuccess: () => setOpen(false) });
  const errors = send.error?.fieldErrors?.() ?? {};
  return (
    <section className={panel} aria-labelledby="identity-heading">
      <h2 id="identity-heading" className="font-display text-xl">Business identity verification</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        Optional. We check who runs the business (for example against a business register, by phone or by visiting). It is shown separately from your
        food information: it does not mean we checked your ingredients or allergens.
      </p>
      <p className="mt-3 text-sm">
        Status: <b>{IDENTITY_STATUS[i.status]}</b>
        {i.status === "verified" && ` (${formatDate(i.decidedAt)}, by ${IDENTITY_METHODS[i.method] ?? "our team"})`}
        {i.status === "pending" && i.requestedAt && ` since ${formatDate(i.requestedAt)}`}
      </p>
      {i.status === "rejected" && i.reason && <p className="mt-1 text-sm text-destructive">Our team: {i.reason}</p>}
      {!open ? (
        i.status !== "pending" && <button type="button" className={`${secondary} mt-3`} onClick={() => setOpen(true)}>{i.status === "verified" ? "Update details (needs a new check)" : "Request verification"}</button>
      ) : (
        <form className="mt-4 grid gap-3 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); send.mutate(); }}>
          <Field label="Registered business name" error={errors.legalName}><input className={inputClass} value={f.legalName} onChange={(e) => setF({ ...f, legalName: e.target.value })} /></Field>
          <Field label="Registration number (if registered)" error={errors.registrationNumber}><input className={inputClass} value={f.registrationNumber} onChange={(e) => setF({ ...f, registrationNumber: e.target.value })} /></Field>
          <Field label="Registered with" hint="e.g. Corporate Affairs Commission" error={errors.registrationAuthority}><input className={inputClass} value={f.registrationAuthority} onChange={(e) => setF({ ...f, registrationAuthority: e.target.value })} /></Field>
          <Field label="Contact person" error={errors.contactName}><input className={inputClass} value={f.contactName} onChange={(e) => setF({ ...f, contactName: e.target.value })} /></Field>
          <Field label="Their role" error={errors.contactRole}><input className={inputClass} value={f.contactRole} onChange={(e) => setF({ ...f, contactRole: e.target.value })} /></Field>
          <Field className="sm:col-span-2" label="Anything else we should know" hint="Don't upload or paste ID documents here. Our team will contact you if they need to see anything." error={errors.applicantNotes}>
            <textarea className={inputClass} rows={2} value={f.applicantNotes} onChange={(e) => setF({ ...f, applicantNotes: e.target.value })} />
          </Field>
          <div className="flex gap-3 sm:col-span-2">
            <button className={primary} disabled={send.isPending}>Send request</button>
            <button type="button" className="text-sm" onClick={() => setOpen(false)}>Cancel</button>
          </div>
          {send.error && !Object.keys(errors).length && <MutationError error={send.error} />}
        </form>
      )}
    </section>
  );
}

export function StatusPanel({ vendor: v, goTo }) {
  const navigate = useNavigate();
  const items = checklist(v);
  const ready = items.every((i) => i.done);
  const submit = useVendorMutation(v.id, () => vendorDashboardApi.submit(v.id));
  const withdraw = useVendorMutation(v.id, () => vendorDashboardApi.withdraw(v.id));
  const [accepted, setAccepted] = useState(false);
  const status = v.listing.status;

  return (
    <div className="space-y-6">
      <section className={panel} aria-labelledby="listing-heading">
        <h2 id="listing-heading" className="font-display text-xl">Listing status</h2>
        {status === "draft" && <p className="mt-2 text-sm">Your listing is private. Complete the checklist, then submit it for review.</p>}
        {status === "pending" && <p className="mt-2 text-sm">Submitted {formatDate(v.listing.submittedAt)}. Our team will review it; the outcome appears on this page. You can keep editing meanwhile.</p>}
        {status === "approved" && <p className="mt-2 text-sm">Published {formatDate(v.listing.approvedAt)}. Changes you make appear straight away. Keep your allergen information up to date whenever a recipe or supplier changes.</p>}
        {status === "rejected" && <Notice tone="danger" className="mt-2">Our team asked for changes: {v.listing.reason}</Notice>}
        {status === "suspended" && <Notice tone="danger" className="mt-2">Your listing is suspended: {v.listing.reason} Contact our team to have it reviewed again.</Notice>}
        {v.listing.migrationNote && <p className="mt-2 text-xs text-muted-foreground">{v.listing.migrationNote}</p>}

        {["draft", "rejected"].includes(status) && (
          <>
            <p className="mt-4 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Checklist · {items.filter((i) => i.done).length} of {items.length} done
            </p>
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden="true">
              <div className="h-full rounded-full bg-secondary transition-all" style={{ width: `${(items.filter((i) => i.done).length / items.length) * 100}%` }} />
            </div>
            <ul className="mt-3 divide-y rounded-xl border text-sm">
              {items.map((i) => (
                <li key={i.text} className="flex items-center gap-2 px-3 py-2.5">
                  {i.done ? <CheckIcon className="text-secondary" /> : <CircleIcon className="text-muted-foreground" />}
                  <span className="sr-only">{i.done ? "Done:" : "To do:"}</span>
                  <span className={i.done ? "text-muted-foreground" : ""}>{i.text}</span>
                  {!i.done && (
                    <button type="button" className="ml-auto min-h-8 rounded-full px-3 text-xs font-semibold text-primary-ink hover:bg-muted" onClick={() => goTo(i.tab)}>
                      Fix
                    </button>
                  )}
                </li>
              ))}
            </ul>
            <label className="mt-4 flex items-start gap-2 text-sm">
              <input type="checkbox" className="mt-1 size-4 accent-[var(--primary)]" checked={accepted} onChange={(e) => setAccepted(e.target.checked)} />
              <span>
                I confirm the information is accurate to the best of my knowledge, that I will update allergen information whenever recipes, ingredients or
                suppliers change, and that I understand Allergy Africa will not label my food as allergen-safe.
              </span>
            </label>
            <button type="button" className={`${primary} mt-3`} disabled={!ready || !accepted || submit.isPending} onClick={() => submit.mutate()}>
              {submit.isPending ? "Submitting…" : "Submit for review"}
            </button>
            <MutationError error={submit.error} />
          </>
        )}
        {["pending", "approved"].includes(status) && (
          <div className="mt-4">
            <button type="button" className={secondary} disabled={withdraw.isPending} onClick={() => withdraw.mutate()}>
              {status === "approved" ? "Unpublish (back to draft)" : "Withdraw from review"}
            </button>
            <MutationError error={withdraw.error} />
          </div>
        )}
      </section>

      <IdentityRequest vendor={v} />

      <section className={panel} aria-labelledby="delete-heading">
        <h2 id="delete-heading" className="font-semibold">Delete this listing</h2>
        <p className="mt-1 text-sm text-muted-foreground">Removes the listing, its dishes, photos and feedback permanently.</p>
        <div className="mt-2">
          <ConfirmButton onConfirm={async () => { await vendorDashboardApi.remove(v.id); navigate("/vendor-dashboard"); }} title="Delete this listing?" description="The listing, its dishes, photos and feedback are removed permanently." confirmLabel="Confirm: delete listing">Delete listing</ConfirmButton>
        </div>
      </section>
    </div>
  );
}
