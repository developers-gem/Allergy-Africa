import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Link, useNavigate } from "react-router";
import { vendorDashboardApi } from "@/api/services.js";
import { EmptyState } from "@/components/common/EmptyState.jsx";
import { ErrorState } from "@/components/common/ErrorState.jsx";
import { LoadingState } from "@/components/common/LoadingState.jsx";
import { Field, inputClass } from "@/components/form/Field.jsx";
import { PageHeader } from "@/components/layout/PageHeader.jsx";
import { useAuth } from "@/context/AuthContext.jsx";
import { TYPES, typeLabel } from "@/features/vendors/constants.js";
import { useReference } from "@/hooks/queries.js";
import { useMyVendors } from "./hooks.js";
import { MutationError, panel, primary, StatusPill } from "./shared.jsx";

function RegisterForm({ onCancel }) {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const reference = useReference();
  const [f, setF] = useState({ name: "", type: "restaurant", country: "", city: "" });
  const save = useMutation({
    mutationFn: () => vendorDashboardApi.register(f),
    onSuccess: (v) => {
      qc.invalidateQueries({ queryKey: ["vendor-dashboard"] });
      navigate(`/vendor-dashboard/${v.id}`);
    },
  });
  const errors = save.error?.fieldErrors?.() ?? {};
  const countries = reference.data?.worldCountries ?? [];
  return (
    <form className={`${panel} mt-6 space-y-4`} onSubmit={(e) => { e.preventDefault(); save.mutate(); }} noValidate>
      <h2 className="font-display text-2xl">Register a business</h2>
      <p className="text-sm text-muted-foreground">
        Start with the basics. Your listing stays private while you add details and dishes, and our team reviews it before it appears in the directory.
      </p>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Business name" error={errors.name}>
          <input className={inputClass} required maxLength={120} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
        </Field>
        <Field label="Type of business" error={errors.type}>
          <select className={inputClass} value={f.type} onChange={(e) => setF({ ...f, type: e.target.value })}>
            {TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
          </select>
        </Field>
        <Field label="Country" error={errors.country}>
          <select className={inputClass} required value={f.country} onChange={(e) => setF({ ...f, country: e.target.value })}>
            <option value="">Choose a country</option>
            <optgroup label="Africa">
              {countries.filter((c) => c.africa).map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}
            </optgroup>
            <optgroup label="Rest of the world">
              {countries.filter((c) => !c.africa).map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}
            </optgroup>
          </select>
        </Field>
        <Field label="City or town" error={errors.city}>
          <input className={inputClass} required maxLength={80} value={f.city} onChange={(e) => setF({ ...f, city: e.target.value })} />
        </Field>
      </div>
      {save.error && !Object.keys(errors).length && <MutationError error={save.error} />}
      <div className="flex gap-3">
        <button className={primary} disabled={save.isPending}>{save.isPending ? "Creating…" : "Create draft listing"}</button>
        <button type="button" className="text-sm" onClick={onCancel}>Cancel</button>
      </div>
    </form>
  );
}

/** /vendor-dashboard: the businesses this account runs, with their review status. */
export function DashboardPage() {
  const { user } = useAuth();
  const { data, isLoading, error, refetch } = useMyVendors();
  const [registering, setRegistering] = useState(false);
  return (
    <>
      <title>Vendor dashboard — AllergyAfrica</title>
      <PageHeader title="Vendor dashboard" subtitle="Manage your business listings, dishes, allergen information, photos and customer feedback." />
      <section className="mx-auto max-w-5xl px-6 py-10">
        {!user.emailVerified && (
          <p className="mb-4 rounded-xl bg-accent p-4 text-sm">Confirm your email address before registering a business. <Link className="underline" to="/account">Go to your account</Link>.</p>
        )}
        {!registering && (
          <button type="button" className={primary} onClick={() => setRegistering(true)}>+ Register a business</button>
        )}
        {registering && <RegisterForm onCancel={() => setRegistering(false)} />}

        <div className="mt-8">
          {isLoading ? (
            <LoadingState variant="list" label="Loading your businesses…" />
          ) : error ? (
            <ErrorState error={error} onRetry={refetch} />
          ) : data.length === 0 ? (
            <EmptyState title="No businesses yet">Register your restaurant, market stall, home kitchen, catering business or food products.</EmptyState>
          ) : (
            <ul className="space-y-3">
              {data.map((v) => (
                <li key={v.id} className={`${panel} flex flex-wrap items-center justify-between gap-3`}>
                  <div>
                    <Link to={`/vendor-dashboard/${v.id}`} className="font-display text-xl hover:underline">{v.name}</Link>
                    <p className="text-sm text-muted-foreground">
                      {typeLabel(v.type)} · {v.city}{v.country ? `, ${v.country.name}` : ""} · {v.totalDishes} {v.totalDishes === 1 ? "dish" : "dishes"}
                    </p>
                    {v.listing.reason && ["rejected", "suspended"].includes(v.listing.status) && <p className="mt-1 text-sm text-destructive">Our team: {v.listing.reason}</p>}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusPill status={v.listing.status} />
                    {v.feedbackAwaitingResponse > 0 && (
                      <span className="rounded-full bg-primary/10 px-2.5 py-0.5 text-xs font-medium text-primary">{v.feedbackAwaitingResponse} feedback awaiting reply</span>
                    )}
                    <Link to={`/vendor-dashboard/${v.id}`} className="text-sm font-semibold text-primary-ink">Manage →</Link>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>
    </>
  );
}
