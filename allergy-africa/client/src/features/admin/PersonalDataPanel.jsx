import { useMutation } from "@tanstack/react-query";
import { useId, useState } from "react";
import { adminApi } from "@/api/services.js";
import { inputClass } from "@/components/form/Field.jsx";
import { SEVERITY_LABELS } from "@/features/personal/constants.js";

/**
 * Shows a member's private personal data for support. A reason is required; the server records it,
 * with the viewer, in the audit log. Nothing is cached: closing the panel discards the data.
 */
export function PersonalDataPanel({ target, onClose }) {
  const id = useId();
  const [reason, setReason] = useState("");
  const view = useMutation({ mutationFn: () => adminApi.personalData(target.id, reason.trim()) });
  const d = view.data;
  return (
    <div className="mt-3 rounded-xl border p-4 text-sm">
      {!d ? (
        <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); view.mutate(); }}>
          <div className="min-w-[240px] flex-1">
            <label htmlFor={id} className="text-xs font-semibold">Why do you need {target.displayName}&apos;s personal data? (recorded in the audit log)</label>
            <input id={id} className={`${inputClass} py-1.5 text-sm`} maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Support request 1234" />
          </div>
          <button className="rounded-full bg-foreground px-4 py-1.5 text-sm font-semibold text-background disabled:opacity-50" disabled={view.isPending || reason.trim().length < 5}>View</button>
          <button type="button" className="text-sm" onClick={onClose}>Cancel</button>
          {view.error && <p role="alert" className="w-full text-sm text-destructive">{view.error.message}</p>}
        </form>
      ) : (
        <div className="space-y-2" aria-label={`Personal data for ${target.displayName}`}>
          <p>
            <b>Location:</b> {[d.user.region, d.user.country?.name].filter(Boolean).join(", ") || "not set"} · <b>Language:</b> {d.user.preferredLanguage}
          </p>
          <p>
            <b>Saved:</b> {d.saved.dish} dishes, {d.saved.ingredient} ingredients, {d.saved.vendor} vendors · <b>AI checks:</b> {d.aiChecks}
          </p>
          <div>
            <b>Allergy profile</b> (self-reported{d.allergyProfile.healthDetailsConsent ? ", health details stored with consent" : ""}):
            {d.allergyProfile.entries.length === 0 ? (
              <span> none</span>
            ) : (
              <ul className="mt-1 list-disc pl-5">
                {d.allergyProfile.entries.map((e) => (
                  <li key={e.allergen}>
                    {e.name}: {SEVERITY_LABELS[e.severity]}
                    {e.reactionNotes && ` — ${e.reactionNotes}`}
                  </li>
                ))}
              </ul>
            )}
            {d.allergyProfile.carriesAdrenaline !== null && <p>Carries an adrenaline auto-injector: {d.allergyProfile.carriesAdrenaline ? "yes" : "no"}</p>}
            {d.allergyProfile.emergencyNotes && <p>Emergency notes: {d.allergyProfile.emergencyNotes}</p>}
          </div>
          <p className="text-xs text-muted-foreground">This view was recorded in the audit log. Don&apos;t copy this information outside the support case.</p>
          <button type="button" className="text-sm font-semibold" onClick={onClose}>Close</button>
        </div>
      )}
    </div>
  );
}
