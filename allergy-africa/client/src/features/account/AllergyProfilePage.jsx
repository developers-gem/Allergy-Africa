import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useId, useState } from "react";
import { accountApi } from "@/api/services.js";
import { AllergenFilter } from "@/components/common/AllergenFilter.jsx";
import { ConfirmButton } from "@/components/common/ConfirmButton.jsx";
import { ErrorState } from "@/components/common/ErrorState.jsx";
import { LoadingState } from "@/components/common/LoadingState.jsx";
import { Notice } from "@/components/common/Notice.jsx";
import { FormError, inputClass, SubmitButton } from "@/components/form/Field.jsx";
import { useAuth } from "@/context/AuthContext.jsx";
import { SEVERITY_LABELS } from "@/features/personal/constants.js";
import { useAllergyProfile } from "@/features/personal/hooks.js";
import { useAllergens } from "@/hooks/queries.js";
import { useAvoidList } from "@/hooks/useAvoidList.js";
import { Panel } from "./AccountLayout.jsx";

const fromProfile = (p) => ({
  entries: p.entries.map((e) => ({ allergen: e.allergen, severity: e.severity, reactionNotes: e.reactionNotes })),
  emergencyNotes: p.emergencyNotes,
  carriesAdrenaline: p.carriesAdrenaline,
  consent: p.healthDetailsConsent,
});

function EntryDetails({ entry, name, onChange, disabled }) {
  const ids = { severity: useId(), notes: useId() };
  return (
    <li className="rounded-xl border p-4">
      <p className="font-semibold">{name}</p>
      <div className="mt-2 grid gap-3 sm:grid-cols-[16rem_1fr]">
        <div>
          <label htmlFor={ids.severity} className="text-xs font-semibold">How you react (optional)</label>
          <select id={ids.severity} className={inputClass} disabled={disabled} value={entry.severity} onChange={(e) => onChange({ ...entry, severity: e.target.value })}>
            {Object.entries(SEVERITY_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor={ids.notes} className="text-xs font-semibold">Notes for yourself (optional)</label>
          <input id={ids.notes} className={inputClass} disabled={disabled} maxLength={300} value={entry.reactionNotes} placeholder="e.g. reacts to traces; fine with refined oil" onChange={(e) => onChange({ ...entry, reactionNotes: e.target.value })} />
        </div>
      </div>
    </li>
  );
}

/**
 * /account/allergies: the member's own allergy profile. Allergens alone need no consent; reaction
 * details are optional, stored only with consent, and can be removed at any time.
 */
export function AllergyProfilePage() {
  const { user, updateUser } = useAuth();
  const qc = useQueryClient();
  const profile = useAllergyProfile();
  const allergens = useAllergens();
  const { replace } = useAvoidList();
  const [f, setF] = useState(null);
  const [applied, setApplied] = useState(false);
  const ids = { emergency: useId(), consent: useId() };
  useEffect(() => {
    if (profile.data && !f) setF(fromProfile(profile.data));
  }, [profile.data, f]);

  const onSaved = (data) => {
    qc.setQueryData(["allergy-profile"], data);
    qc.invalidateQueries({ queryKey: ["dashboard"] });
    updateUser({ ...user, allergenProfile: data.entries.map((e) => e.allergen) });
    setF(fromProfile(data));
  };
  const save = useMutation({
    mutationFn: () =>
      accountApi.saveAllergyProfile({
        entries: f.entries.map((e) => (f.consent ? e : { allergen: e.allergen })),
        ...(f.consent ? { emergencyNotes: f.emergencyNotes, carriesAdrenaline: f.carriesAdrenaline } : {}),
        healthDetailsConsent: f.consent,
      }),
    onSuccess: onSaved,
  });
  const remove = useMutation({
    mutationFn: accountApi.deleteAllergyProfile,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["allergy-profile"] });
      qc.invalidateQueries({ queryKey: ["dashboard"] });
      updateUser({ ...user, allergenProfile: [] });
      setF(null);
    },
  });

  if (profile.isLoading || (!f && !profile.error)) return <LoadingState label="Loading your allergy profile…" />;
  if (profile.error) return <ErrorState error={profile.error} onRetry={profile.refetch} />;
  const names = Object.fromEntries((allergens.data ?? []).map((a) => [a.slug, a.name]));
  const selected = f.entries.map((e) => e.allergen);
  const toggle = (slug) =>
    setF({ ...f, entries: selected.includes(slug) ? f.entries.filter((e) => e.allergen !== slug) : [...f.entries, { allergen: slug, severity: "not_specified", reactionNotes: "" }] });
  const setEntry = (next) => setF({ ...f, entries: f.entries.map((e) => (e.allergen === next.allergen ? next : e)) });

  return (
    <div className="space-y-6">
      <title>Allergy profile — AllergyAfrica</title>
      <Notice>
        <b>Your profile is what you tell us, not a diagnosis.</b> We use it to highlight allergens that match it when you check a dish or browse. We never add to it from your
        searches or AI checks. A dish that doesn&apos;t match your profile is not safe by default: always confirm ingredients with the cook.
      </Notice>

      <form
        noValidate
        className="space-y-6"
        onSubmit={(e) => {
          e.preventDefault();
          save.mutate();
        }}
      >
        <Panel title="Allergens I avoid" description="Choose up to 20.">
          <AllergenFilter label="" groupLabel="Allergens I avoid" selected={selected} onToggle={toggle} />
          <button
            type="button"
            className="mt-4 text-sm font-semibold text-primary-ink underline"
            onClick={() => {
              replace(selected);
              setApplied(true);
            }}
          >
            Also use these for the &ldquo;I avoid&rdquo; filter on this device
          </button>
          {applied && <span role="status" className="ml-2 text-sm text-muted-foreground">Done.</span>}
        </Panel>

        <Panel title="Reaction details (optional)" description={profile.data.healthDetailsNotice}>
          <label htmlFor={ids.consent} className="flex items-start gap-2 text-sm">
            <input id={ids.consent} type="checkbox" className="mt-1" checked={f.consent} onChange={(e) => setF({ ...f, consent: e.target.checked })} />
            <span>
              I agree to Allergy Africa storing the reaction details I choose to give below.
              <span className="block text-xs text-muted-foreground">Untick and save to delete them; your list of allergens is kept.</span>
            </span>
          </label>
          {f.consent && (
            <div className="mt-5 space-y-4">
              {f.entries.length === 0 ? (
                <p className="text-sm text-muted-foreground">Choose allergens above to add details.</p>
              ) : (
                <ul className="space-y-3">
                  {f.entries.map((e) => <EntryDetails key={e.allergen} entry={e} name={names[e.allergen] ?? e.allergen} onChange={setEntry} />)}
                </ul>
              )}
              <fieldset>
                <legend className="text-sm font-semibold">Do you carry an adrenaline (epinephrine) auto-injector?</legend>
                <div className="mt-2 flex flex-wrap gap-4 text-sm">
                  {[
                    [true, "Yes"],
                    [false, "No"],
                    [null, "Prefer not to say"],
                  ].map(([value, label]) => (
                    <label key={label} className="flex items-center gap-2">
                      <input type="radio" name="adrenaline" checked={f.carriesAdrenaline === value} onChange={() => setF({ ...f, carriesAdrenaline: value })} />
                      {label}
                    </label>
                  ))}
                </div>
              </fieldset>
              <div>
                <label htmlFor={ids.emergency} className="text-sm font-semibold">Emergency notes for yourself (optional)</label>
                <textarea id={ids.emergency} className={inputClass} rows={3} maxLength={500} value={f.emergencyNotes} onChange={(e) => setF({ ...f, emergencyNotes: e.target.value })} placeholder="e.g. where you keep your medicine, who to call" />
              </div>
            </div>
          )}
        </Panel>

        <FormError error={save.error} />
        <div className="flex items-center gap-3">
          <SubmitButton busy={save.isPending} busyLabel="Saving…">Save allergy profile</SubmitButton>
          {save.isSuccess && <span role="status" className="text-sm text-muted-foreground">Saved.</span>}
        </div>
      </form>

      <Panel title="Delete your allergy profile" description="Removes every allergen and reaction detail. Your AI checks are kept (delete them in AI checks)." tone="danger">
        <ConfirmButton className="rounded-full border border-destructive px-5 py-2 text-sm font-semibold text-destructive" title="Delete your allergy profile?" description="Your allergens, severities and notes are removed. Checks will no longer be matched against them." confirmLabel="Confirm: delete my allergy profile" onConfirm={() => remove.mutateAsync()}>
          Delete allergy profile
        </ConfirmButton>
        {remove.isSuccess && <p role="status" className="mt-2 text-sm">Your allergy profile was deleted.</p>}
      </Panel>
    </div>
  );
}
