import { useMutation } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { accountApi } from "@/api/services.js";
import { Avatar } from "@/components/common/Avatar.jsx";
import { Field, FormError, inputClass, SubmitButton } from "@/components/form/Field.jsx";
import { useAuth } from "@/context/AuthContext.jsx";
import { Link } from "react-router";
import { useLanguages, useReference } from "@/hooks/queries.js";
import { Panel } from "./AccountLayout.jsx";

const MAX_BYTES = 2 * 1024 * 1024;

export function ProfilePage() {
  return (
    <div className="space-y-6">
      <title>Profile — AllergyAfrica</title>
      <AvatarPanel />
      <ProfileForm />
    </div>
  );
}

function AvatarPanel() {
  const { user, updateUser } = useAuth();
  const input = useRef(null);
  const [localError, setLocalError] = useState(null);
  const upload = useMutation({ mutationFn: accountApi.uploadAvatar, onSuccess: (d) => updateUser(d.user) });
  const remove = useMutation({ mutationFn: accountApi.removeAvatar, onSuccess: (d) => updateUser(d.user) });
  const error = localError ?? upload.error?.message ?? remove.error?.message;

  const onFile = (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    // Quick checks for a friendly message; the server validates and re-encodes every upload.
    if (!/^image\/(jpeg|png|webp)$/.test(file.type)) return setLocalError("Use a JPEG, PNG or WebP image.");
    if (file.size > MAX_BYTES) return setLocalError("Images must be 2 MB or smaller.");
    setLocalError(null);
    upload.mutate(file);
  };

  return (
    <Panel title="Profile image" description="JPEG, PNG or WebP, up to 2 MB. We crop it to a square and remove hidden metadata such as location.">
      <div className="flex flex-wrap items-center gap-5">
        <Avatar user={user} size="lg" label={`${user.displayName}'s profile image`} />
        <div className="flex flex-wrap gap-3">
          <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" aria-hidden="true" tabIndex={-1} onChange={onFile} data-testid="avatar-input" />
          <button type="button" onClick={() => input.current?.click()} disabled={upload.isPending} className="rounded-full bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground disabled:opacity-50">
            {upload.isPending ? "Uploading…" : user.avatarUrl ? "Change image" : "Upload image"}
          </button>
          {user.avatarUrl && (
            <button type="button" onClick={() => remove.mutate()} disabled={remove.isPending} className="rounded-full border px-5 py-2.5 text-sm font-semibold disabled:opacity-50">
              {remove.isPending ? "Removing…" : "Remove"}
            </button>
          )}
        </div>
      </div>
      {error && <p role="alert" className="mt-3 text-sm text-destructive">{error}</p>}
    </Panel>
  );
}

function ProfileForm() {
  const { user, updateUser } = useAuth();
  const languages = useLanguages();
  const reference = useReference();
  const [displayName, setDisplayName] = useState(user.displayName);
  const [bio, setBio] = useState(user.bio ?? "");
  const [preferredLanguage, setPreferredLanguage] = useState(user.preferredLanguage);
  const [country, setCountry] = useState(user.country ?? "");
  const [region, setRegion] = useState(user.region ?? "");
  const save = useMutation({ mutationFn: accountApi.update, onSuccess: (d) => updateUser(d.user) });
  const fieldErrors = save.error?.fieldErrors?.() ?? {};

  return (
    <Panel title="Details" description="Your preferred language is used for the checker’s answers and for the community.">
      <form
        noValidate
        className="space-y-5"
        onSubmit={(e) => {
          e.preventDefault();
          save.mutate({ displayName, bio, preferredLanguage, country: country || null, region });
        }}
      >
        <Field label="Display name" hint="Shown next to your questions, answers and listings." error={fieldErrors.displayName}>
          <input className={inputClass} value={displayName} maxLength={60} onChange={(e) => setDisplayName(e.target.value)} />
        </Field>
        <Field label="About you" hint="Shown on your community profile. Up to 300 characters, no links." error={fieldErrors.bio}>
          <textarea className={inputClass} rows={3} value={bio} maxLength={300} onChange={(e) => setBio(e.target.value)} />
        </Field>
        <Field label="Preferred language" error={fieldErrors.preferredLanguage}>
          <select className={inputClass} value={preferredLanguage} onChange={(e) => setPreferredLanguage(e.target.value)}>
            {(languages.data ?? [{ code: user.preferredLanguage, name: user.preferredLanguage }]).map((l) => (
              <option key={l.code} value={l.code}>
                {l.name}
              </option>
            ))}
          </select>
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Country (optional)" hint="Private: only you can see it." error={fieldErrors.country}>
            <select className={inputClass} value={country} onChange={(e) => setCountry(e.target.value)}>
              <option value="">Not set</option>
              {(reference.data?.worldCountries ?? []).map((c) => (
                <option key={c.code} value={c.code}>
                  {c.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Region, state or city (optional)" hint="Private: only you can see it." error={fieldErrors.region}>
            <input className={inputClass} value={region} maxLength={80} onChange={(e) => setRegion(e.target.value)} />
          </Field>
        </div>
        <p className="text-sm">
          Allergens you avoid are in your <Link to="/account/allergies" className="font-semibold text-primary-ink underline">allergy profile</Link>.
        </p>
        <FormError error={save.error} />
        <div className="flex items-center gap-3">
          <SubmitButton busy={save.isPending} busyLabel="Saving…">Save changes</SubmitButton>
          {save.isSuccess && <span role="status" className="text-sm text-muted-foreground">Saved.</span>}
        </div>
      </form>
    </Panel>
  );
}
