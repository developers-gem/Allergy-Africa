import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Link, useParams } from "react-router";
import { vendorAdminApi } from "@/api/services.js";
import { ErrorState } from "@/components/common/ErrorState.jsx";
import { LoadingState } from "@/components/common/LoadingState.jsx";
import { inputClass } from "@/components/form/Field.jsx";
import { useAuth } from "@/context/AuthContext.jsx";
import { MutationError, StatusPill } from "@/features/vendor-dashboard/shared.jsx";
import { CLAIM_METHODS, FEEDBACK_TOPICS, formatDate, IDENTITY_METHODS, IDENTITY_STATUS, REPORT_REASONS, typeLabel } from "@/features/vendors/constants.js";
import { ClaimsBadge } from "@/features/vendors/Verification.jsx";

const box = "rounded-2xl border p-5";
const btn = "rounded-full border px-4 py-1.5 text-sm font-semibold hover:border-foreground disabled:opacity-50";
const dark = "rounded-full bg-foreground px-4 py-1.5 text-sm font-semibold text-background disabled:opacity-50";

function useAdminMutation(id, fn) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin-vendor", id] });
      qc.invalidateQueries({ queryKey: ["admin-vendors"] });
      qc.invalidateQueries({ queryKey: ["vendors"] });
    },
  });
}

function ListingReview({ v }) {
  const [reason, setReason] = useState("");
  const act = useAdminMutation(v.id, (action) => vendorAdminApi.listing(v.id, { action, reason, version: v.version }));
  const s = v.listing.status;
  return (
    <section className={box} aria-labelledby="review-heading">
      <h2 id="review-heading" className="font-semibold">Listing review</h2>
      <p className="mt-1 text-sm">
        <StatusPill status={s} /> {v.listing.reviewedBy && <span className="text-xs text-muted-foreground">Last decision by {v.listing.reviewedBy.displayName}, {formatDate(v.listing.reviewedAt)}</span>}
      </p>
      {v.listing.reason && <p className="mt-2 text-sm">Reason given: {v.listing.reason}</p>}
      {v.listing.termsAcceptedAt && <p className="mt-1 text-xs text-muted-foreground">Vendor declaration accepted {formatDate(v.listing.termsAcceptedAt)}</p>}
      {v.readinessIssues.length > 0 && (
        <ul className="mt-2 list-disc pl-5 text-sm text-destructive">{v.readinessIssues.map((i) => <li key={i.path}>{i.message}</li>)}</ul>
      )}
      <label className="mt-3 block text-sm">
        <span className="mb-1 block text-xs font-semibold">Reason (shown to the vendor; required to reject or suspend)</span>
        <textarea className={inputClass} rows={2} value={reason} onChange={(e) => setReason(e.target.value)} />
      </label>
      <div className="mt-3 flex flex-wrap gap-2">
        {s === "pending" && <button type="button" className={dark} disabled={act.isPending} onClick={() => act.mutate("approve")}>Approve and publish</button>}
        {s === "pending" && <button type="button" className={btn} disabled={act.isPending} onClick={() => act.mutate("reject")}>Ask for changes</button>}
        {["approved", "pending"].includes(s) && <button type="button" className={btn} disabled={act.isPending} onClick={() => act.mutate("suspend")}>Suspend</button>}
        {s === "suspended" && <button type="button" className={dark} disabled={act.isPending} onClick={() => act.mutate("reinstate")}>Reinstate</button>}
      </div>
      <MutationError error={act.error} />
    </section>
  );
}

function IdentityReview({ v }) {
  const [method, setMethod] = useState("business_registration");
  const [reason, setReason] = useState("");
  const [staffNotes, setNotes] = useState("");
  const act = useAdminMutation(v.id, (action) => vendorAdminApi.identity(v.id, { action, method: action === "verify" ? method : undefined, reason, staffNotes, version: v.version }));
  const i = v.identity;
  return (
    <section className={box} aria-labelledby="identity-heading">
      <h2 id="identity-heading" className="font-semibold">Business identity</h2>
      <p className="mt-1 text-xs text-muted-foreground">Who runs the business. This decision does not change any dish&apos;s ingredient or allergen status.</p>
      <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
        <dt className="text-muted-foreground">Status</dt><dd>{IDENTITY_STATUS[i.status]}{i.method && ` (${IDENTITY_METHODS[i.method]})`}{i.decidedBy && `, ${i.decidedBy.displayName} ${formatDate(i.decidedAt)}`}</dd>
        <dt className="text-muted-foreground">Registered name</dt><dd>{i.legalName || "—"}</dd>
        <dt className="text-muted-foreground">Registration</dt><dd>{[i.registrationNumber, i.registrationAuthority].filter(Boolean).join(", ") || "—"}</dd>
        <dt className="text-muted-foreground">Contact</dt><dd>{[i.contactName, i.contactRole].filter(Boolean).join(", ") || "—"}</dd>
        {i.applicantNotes && <><dt className="text-muted-foreground">Applicant notes</dt><dd>{i.applicantNotes}</dd></>}
      </dl>
      {i.staffNotes && <pre className="mt-2 whitespace-pre-wrap rounded-lg bg-muted p-2 text-xs">{i.staffNotes}</pre>}
      <div className="mt-3 grid gap-2 sm:grid-cols-2">
        <label className="text-sm"><span className="mb-1 block text-xs font-semibold">How it was checked</span>
          <select className={inputClass} value={method} onChange={(e) => setMethod(e.target.value)}>
            {Object.entries(IDENTITY_METHODS).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
          </select>
        </label>
        <label className="text-sm"><span className="mb-1 block text-xs font-semibold">Reason for the vendor (if rejecting)</span>
          <input className={inputClass} value={reason} onChange={(e) => setReason(e.target.value)} />
        </label>
        <label className="text-sm sm:col-span-2"><span className="mb-1 block text-xs font-semibold">Staff notes (never shown to the vendor)</span>
          <input className={inputClass} value={staffNotes} onChange={(e) => setNotes(e.target.value)} />
        </label>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        {i.status === "pending" && <button type="button" className={dark} disabled={act.isPending} onClick={() => act.mutate("verify")}>Verify identity</button>}
        {i.status === "pending" && <button type="button" className={btn} disabled={act.isPending} onClick={() => act.mutate("reject")}>Reject</button>}
        {i.status !== "not_requested" && <button type="button" className={btn} disabled={act.isPending} onClick={() => act.mutate("reset")}>Reset</button>}
      </div>
      <MutationError error={act.error} />
    </section>
  );
}

function DishClaims({ v, dish }) {
  const { can } = useAuth();
  const [method, setMethod] = useState("recipe_review");
  const [publicNote, setPublicNote] = useState("");
  const [staffNotes, setNotes] = useState("");
  const act = useAdminMutation(v.id, (action) => vendorAdminApi.claims(v.id, dish.id, { action, method: action === "verify" ? method : undefined, publicNote, staffNotes, version: dish.version }));
  return (
    <li className="rounded-xl border p-4 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <b>{dish.name}{!dish.available && " (not available)"}</b>
        <ClaimsBadge claims={dish.claims} />
      </div>
      <p className="mt-1">
        {dish.allergenDeclaration === "declared" ? (dish.allergens.length ? `Declared: ${dish.allergens.map((a) => `${a.name}${a.level === "may_contain" ? " (may contain)" : ""}`).join(", ")}` : "Declared: none") : "Allergens not provided"}
      </p>
      {dish.ingredients.length > 0 && <p className="mt-1 text-muted-foreground">Ingredients{dish.ingredientListComplete ? " (full list)" : ""}: {dish.ingredients.map((i) => i.name).join(", ")}</p>}
      {dish.knowledgeGaps.length > 0 && <p className="mt-1 text-destructive">Database suggests also: {dish.knowledgeGaps.map((g) => g.allergen.name).join(", ")}</p>}
      {(dish.allergenNotes || dish.crossContactNotes) && <p className="mt-1">{[dish.allergenNotes, dish.crossContactNotes].filter(Boolean).join(" · ")}</p>}
      {dish.claims.checkRequestedAt && <p className="mt-1 text-xs font-semibold">Vendor asked for a check {formatDate(dish.claims.checkRequestedAt)}</p>}
      {dish.claims.changedAfterCheck && <p className="mt-1 text-xs font-semibold">Changed by the vendor after a previous check</p>}
      {dish.claims.staffNotes && <pre className="mt-2 whitespace-pre-wrap rounded bg-muted p-2 text-xs">{dish.claims.staffNotes}</pre>}
      <details className="mt-2">
        <summary className="cursor-pointer text-xs font-semibold">Check, dispute or reset</summary>
        <div className="mt-2 grid gap-2 sm:grid-cols-2">
          {can("vendor:verify_claims") && (
            <label className="text-xs"><span className="mb-1 block font-semibold">Check method</span>
              <select className={inputClass} value={method} onChange={(e) => setMethod(e.target.value)}>
                {Object.entries(CLAIM_METHODS).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
              </select>
            </label>
          )}
          <label className="text-xs"><span className="mb-1 block font-semibold">Public note (required to dispute)</span>
            <input className={inputClass} value={publicNote} onChange={(e) => setPublicNote(e.target.value)} />
          </label>
          <label className="text-xs sm:col-span-2"><span className="mb-1 block font-semibold">Staff notes</span>
            <input className={inputClass} value={staffNotes} onChange={(e) => setNotes(e.target.value)} />
          </label>
        </div>
        <div className="mt-2 flex flex-wrap gap-2">
          {can("vendor:verify_claims") && dish.allergenDeclaration === "declared" && <button type="button" className={dark} disabled={act.isPending} onClick={() => act.mutate("verify")}>Mark checked</button>}
          <button type="button" className={btn} disabled={act.isPending} onClick={() => act.mutate("dispute")}>Mark disputed</button>
          {can("vendor:verify_claims") && dish.claims.status !== "vendor_declared" && <button type="button" className={btn} disabled={act.isPending} onClick={() => act.mutate("reset")}>Reset</button>}
        </div>
        <MutationError error={act.error} />
      </details>
    </li>
  );
}

function Featured({ v }) {
  const f = v.featuredSettings;
  const [until, setUntil] = useState(f.until ? f.until.slice(0, 10) : "");
  const [note, setNote] = useState(f.note);
  const [order, setOrder] = useState(f.order);
  const act = useAdminMutation(v.id, (featured) => vendorAdminApi.featured(v.id, { featured, order: Number(order) || 0, until: until || null, note }));
  return (
    <section className={box} aria-labelledby="featured-heading">
      <h2 id="featured-heading" className="font-semibold">Featured</h2>
      <p className="mt-1 text-xs text-muted-foreground">Featured listings appear first. Shown to the public as chosen by our team, not as an allergen endorsement.</p>
      <p className="mt-2 text-sm">{f.live ? "Featured now" : f.active ? "Featured (expired)" : "Not featured"}</p>
      <div className="mt-2 grid gap-2 sm:grid-cols-3">
        <label className="text-xs"><span className="mb-1 block font-semibold">Until (optional)</span><input type="date" className={inputClass} value={until} onChange={(e) => setUntil(e.target.value)} /></label>
        <label className="text-xs"><span className="mb-1 block font-semibold">Order</span><input type="number" min={0} className={inputClass} value={order} onChange={(e) => setOrder(e.target.value)} /></label>
        <label className="text-xs"><span className="mb-1 block font-semibold">Note</span><input className={inputClass} value={note} onChange={(e) => setNote(e.target.value)} /></label>
      </div>
      <div className="mt-3 flex gap-2">
        <button type="button" className={dark} disabled={act.isPending || v.listing.status !== "approved"} onClick={() => act.mutate(true)}>{f.active ? "Update" : "Feature"}</button>
        {f.active && <button type="button" className={btn} disabled={act.isPending} onClick={() => act.mutate(false)}>Stop featuring</button>}
      </div>
      <MutationError error={act.error} />
    </section>
  );
}

function StaffNotes({ v }) {
  const [text, setText] = useState(v.staffNotes);
  const save = useAdminMutation(v.id, () => vendorAdminApi.notes(v.id, text));
  return (
    <section className={box} aria-labelledby="notes-heading">
      <h2 id="notes-heading" className="font-semibold">Staff notes</h2>
      <textarea aria-label="Staff notes" className={`${inputClass} mt-2`} rows={3} value={text} onChange={(e) => setText(e.target.value)} />
      <button type="button" className={`${btn} mt-2`} disabled={save.isPending} onClick={() => save.mutate()}>Save notes</button>
      <MutationError error={save.error} />
    </section>
  );
}

function FeedbackModeration({ v }) {
  const qc = useQueryClient();
  const { data } = useQuery({ queryKey: ["admin-vendor", v.id, "feedback"], queryFn: () => vendorAdminApi.feedback(v.id, { limit: 50 }), meta: { private: true } });
  const [reason, setReason] = useState("");
  const act = useMutation({
    mutationFn: ({ id, action }) => vendorAdminApi.moderateFeedback(id, { action, reason }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["admin-vendor", v.id, "feedback"] }),
  });
  if (!data?.items.length) return null;
  return (
    <section className={box} aria-labelledby="fb-heading">
      <h2 id="fb-heading" className="font-semibold">Customer feedback</h2>
      <label className="mt-2 block text-xs"><span className="mb-1 block font-semibold">Reason for hiding</span><input className={inputClass} value={reason} onChange={(e) => setReason(e.target.value)} /></label>
      <ul className="mt-3 space-y-2 text-sm">
        {data.items.map((f) => (
          <li key={f.id} className="rounded-lg border p-3">
            <p className="text-xs text-muted-foreground">{f.author?.displayName} · {FEEDBACK_TOPICS[f.topic]} · {formatDate(f.createdAt)} · {f.status}</p>
            <p className="mt-1">{f.text}</p>
            {f.response && <p className="mt-1 text-xs">Response: {f.response.text}</p>}
            <button type="button" className="mt-1 text-xs font-semibold text-primary-ink" onClick={() => act.mutate({ id: f.id, action: f.status === "hidden" ? "restore" : "hide" })}>
              {f.status === "hidden" ? "Restore" : "Hide"}
            </button>
          </li>
        ))}
      </ul>
      <MutationError error={act.error} />
    </section>
  );
}

/** /admin/vendors/:id — everything staff need to review one listing. */
export function AdminVendorPage() {
  const { id } = useParams();
  const { can } = useAuth();
  const { data: v, isLoading, error, refetch } = useQuery({ queryKey: ["admin-vendor", id], queryFn: () => vendorAdminApi.get(id), meta: { private: true } });
  if (isLoading) return <LoadingState label="Loading listing…" />;
  if (error) return <ErrorState error={error} onRetry={refetch} />;
  return (
    <div className="space-y-6">
      <Link to="/admin/vendors" className="text-sm font-semibold text-primary-ink">← Vendor queues</Link>
      <div>
        <h2 className="font-display text-3xl">{v.name}</h2>
        <p className="text-sm text-muted-foreground">
          {typeLabel(v.type)} · {[v.address.line1, v.address.area, v.city, v.country?.name].filter(Boolean).join(", ")} · owner {v.owner?.displayName}{v.ownerEmail && ` (${v.ownerEmail})`} ·{" "}
          <Link className="underline" to={`/vendors/${v.slug}`}>preview</Link>
        </p>
        {v.listing.migrationNote && <p className="mt-1 text-xs">{v.listing.migrationNote}</p>}
      </div>
      {v.description && <p className="whitespace-pre-line text-sm">{v.description}</p>}
      <p className="text-sm">
        Contact: {[v.contact.phone, v.contact.whatsapp && `WhatsApp ${v.contact.whatsapp}`, v.contact.email, ...v.links.map((l) => l.url)].filter(Boolean).join(" · ") || "none"}
      </p>
      {v.images.length > 0 && (
        <ul className="flex gap-2 overflow-x-auto">{v.images.map((i) => <li key={i.id}><img src={i.url} alt={i.alt} loading="lazy" decoding="async" className="h-24 rounded object-cover" /></li>)}</ul>
      )}
      <div className="grid gap-6 lg:grid-cols-2">
        {can("vendor:verify") && <ListingReview v={v} />}
        {can("vendor:verify") && <IdentityReview v={v} />}
        {can("vendor:manage_any") && <Featured v={v} />}
        {can("vendor:verify") && <StaffNotes v={v} />}
      </div>
      <section className={box} aria-labelledby="dishes-heading">
        <h2 id="dishes-heading" className="font-semibold">Dishes: ingredient and allergen statements</h2>
        <p className="mt-1 text-xs text-muted-foreground">Checking a dish does not change business identity. A checked dish is never described to the public as safe.</p>
        <p className="mt-1 text-xs">Kitchen: {[v.kitchen.allergensHandled.map((a) => a.name).join(", "), v.kitchen.crossContactNotes, v.kitchen.allergyPractices].filter(Boolean).join(" · ") || "not described"}</p>
        <ul className="mt-3 space-y-3">{v.dishes.map((d) => <DishClaims key={d.id} v={v} dish={d} />)}</ul>
      </section>
      {v.reports.length > 0 && (
        <section className={box} aria-labelledby="reports-heading">
          <h2 id="reports-heading" className="font-semibold">Reports</h2>
          <ul className="mt-2 space-y-2 text-sm">
            {v.reports.map((r) => (
              <li key={r.id} className="rounded-lg border p-3">
                <p className="text-xs text-muted-foreground">{r.priority === "high" && <b className="text-destructive">High priority · </b>}{REPORT_REASONS[r.reason]} · {r.status} · {formatDate(r.createdAt)}{r.dish?.name && ` · ${r.dish.name}`}</p>
                <p className="mt-1">{r.details}</p>
                {r.resolution && <p className="mt-1 text-xs">Resolution: {r.resolution.action} — {r.resolution.notes}</p>}
              </li>
            ))}
          </ul>
          <Link to={`/admin/vendors/reports?vendor=${v.id}`} className="mt-2 inline-block text-sm font-semibold text-primary-ink">Handle reports →</Link>
        </section>
      )}
      {can("vendor:verify") && <FeedbackModeration v={v} />}
      <section className={box} aria-labelledby="history-heading">
        <h2 id="history-heading" className="font-semibold">History</h2>
        <ol className="mt-2 space-y-1 text-xs">
          {v.history.map((h) => <li key={h.id}>{formatDate(h.at)} · {h.actor?.displayName ?? "System"} · {h.action.replaceAll("_", " ")}</li>)}
        </ol>
      </section>
    </div>
  );
}
