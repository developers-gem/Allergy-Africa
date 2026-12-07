import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { vendorApi } from "@/api/services.js";
import { Notice } from "@/components/common/Notice.jsx";
import { SignInPrompt } from "@/components/common/SignInPrompt.jsx";
import { inputClass } from "@/components/form/Field.jsx";
import { useAuth } from "@/context/AuthContext.jsx";
import { REPORT_REASONS } from "./constants.js";

/** Report wrong or harmful information to our team. */
export function ReportForm({ vendor }) {
  const { isAuthenticated } = useAuth();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("incorrect_allergens");
  const [dish, setDish] = useState("");
  const [details, setDetails] = useState("");
  const send = useMutation({ mutationFn: () => vendorApi.report(vendor.slug, { reason, details, dish: dish || null }) });

  return (
    <section aria-labelledby="report-heading" className="rounded-2xl border p-5">
      <h2 id="report-heading" className="font-semibold">Something wrong with this listing?</h2>
      {!open ? (
        <button type="button" className="mt-2 text-sm font-semibold text-primary-ink" onClick={() => setOpen(true)}>Report a problem</button>
      ) : !isAuthenticated ? (
        <div className="mt-2"><SignInPrompt label="Sign in to report a problem" /></div>
      ) : send.isSuccess ? (
        <p role="status" className="mt-2 text-sm">Thank you. Our team will review your report{send.data.priority === "high" ? " as a priority" : ""}.</p>
      ) : (
        <form className="mt-3 space-y-3" onSubmit={(e) => { e.preventDefault(); send.mutate(); }}>
          <label className="block text-sm">
            <span className="mb-1 block font-semibold">What is wrong?</span>
            <select className={inputClass} value={reason} onChange={(e) => setReason(e.target.value)}>
              {Object.entries(REPORT_REASONS).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
            </select>
          </label>
          {reason === "allergic_reaction" && (
            <Notice tone="danger" role="alert">
              If someone is having a reaction now, call your local emergency number and use their adrenaline auto-injector if they have one. This form is not monitored around the clock.
            </Notice>
          )}
          <label className="block text-sm">
            <span className="mb-1 block font-semibold">Dish (optional)</span>
            <select className={inputClass} value={dish} onChange={(e) => setDish(e.target.value)}>
              <option value="">The whole listing</option>
              {vendor.dishes.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            </select>
          </label>
          <label className="block text-sm">
            <span className="mb-1 block font-semibold">Details</span>
            <textarea className={inputClass} rows={3} required minLength={10} maxLength={2000} value={details} onChange={(e) => setDetails(e.target.value)} />
          </label>
          {send.error && <p role="alert" className="text-sm text-destructive">{send.error.details?.[0]?.message ?? send.error.message}</p>}
          <button className="rounded-full bg-foreground px-5 py-2 text-sm font-semibold text-background disabled:opacity-50" disabled={send.isPending}>
            {send.isPending ? "Sending…" : "Send report"}
          </button>
        </form>
      )}
    </section>
  );
}
