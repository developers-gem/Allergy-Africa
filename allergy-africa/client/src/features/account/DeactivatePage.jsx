import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { accountApi } from "@/api/services.js";
import { Field, FormError, inputClass, PasswordInput, SubmitButton } from "@/components/form/Field.jsx";
import { useAuth } from "@/context/AuthContext.jsx";
import { Panel } from "./AccountLayout.jsx";

export function DeactivatePage() {
  const { endSession } = useAuth();
  const [currentPassword, setPassword] = useState("");
  const [reason, setReason] = useState("");
  const [understood, setUnderstood] = useState(false);
  const deactivate = useMutation({
    mutationFn: () => accountApi.deactivate({ currentPassword, ...(reason.trim() ? { reason: reason.trim() } : {}) }),
    // The route guard then sends the user to sign in, showing this message.
    onSuccess: () => endSession("Your account has been deactivated and you've been signed out everywhere."),
  });
  const fe = deactivate.error?.fieldErrors?.() ?? {};

  return (
    <div className="space-y-6">
      <title>Deactivate account — AllergyAfrica</title>
      <Panel tone="danger" title="Deactivate your account" description="You'll be signed out everywhere and won't be able to sign in. Your questions, answers and listings stay visible. Contact support to reactivate.">
        <form
          noValidate
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            deactivate.mutate();
          }}
        >
          <Field label="Current password" error={fe.currentPassword}>
            <PasswordInput autoComplete="current-password" value={currentPassword} onChange={(e) => setPassword(e.target.value)} />
          </Field>
          <Field label="Why are you leaving? (optional)" error={fe.reason}>
            <textarea className={inputClass} rows={3} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />
          </Field>
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" checked={understood} onChange={(e) => setUnderstood(e.target.checked)} className="mt-1" />
            <span>I understand I&apos;ll be signed out and won&apos;t be able to sign back in.</span>
          </label>
          <FormError error={deactivate.error} />
          <SubmitButton busy={deactivate.isPending} disabled={!understood || deactivate.isPending} busyLabel="Deactivating…" className="bg-destructive text-destructive-foreground">
            Deactivate account
          </SubmitButton>
        </form>
      </Panel>
    </div>
  );
}
