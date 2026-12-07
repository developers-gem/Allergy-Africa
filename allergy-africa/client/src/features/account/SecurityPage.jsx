import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { accountApi } from "@/api/services.js";
import { Field, FormError, inputClass, PasswordInput, SubmitButton } from "@/components/form/Field.jsx";
import { useAuth } from "@/context/AuthContext.jsx";
import { Panel } from "./AccountLayout.jsx";

export function SecurityPage() {
  return (
    <div className="space-y-6">
      <title>Password &amp; email — AllergyAfrica</title>
      <ChangePasswordForm />
      <ChangeEmailForm />
      <SignOutEverywhere />
    </div>
  );
}

function ChangePasswordForm() {
  const { replaceSession } = useAuth();
  const [values, setValues] = useState({ currentPassword: "", newPassword: "", confirm: "" });
  const [mismatch, setMismatch] = useState(false);
  const change = useMutation({
    mutationFn: ({ currentPassword, newPassword }) => accountApi.changePassword({ currentPassword, newPassword }),
    onSuccess: (session) => {
      replaceSession(session);
      setValues({ currentPassword: "", newPassword: "", confirm: "" });
    },
  });
  const fe = change.error?.fieldErrors?.() ?? {};
  const set = (k) => (e) => setValues((v) => ({ ...v, [k]: e.target.value }));

  return (
    <Panel title="Change password" description="You'll stay signed in here; every other device will be signed out.">
      <form
        noValidate
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (values.newPassword !== values.confirm) return setMismatch(true);
          setMismatch(false);
          change.mutate(values);
        }}
      >
        <Field label="Current password" error={fe.currentPassword}>
          <PasswordInput autoComplete="current-password" value={values.currentPassword} onChange={set("currentPassword")} />
        </Field>
        <Field label="New password" hint="At least 10 characters." error={fe.newPassword}>
          <PasswordInput autoComplete="new-password" value={values.newPassword} onChange={set("newPassword")} />
        </Field>
        <Field label="Confirm new password" error={mismatch ? "Passwords don't match" : undefined}>
          <PasswordInput autoComplete="new-password" value={values.confirm} onChange={set("confirm")} />
        </Field>
        <FormError error={change.error} />
        <div className="flex items-center gap-3">
          <SubmitButton busy={change.isPending} busyLabel="Updating…">Update password</SubmitButton>
          {change.isSuccess && <span role="status" className="text-sm text-muted-foreground">Password updated. Other devices were signed out.</span>}
        </div>
      </form>
    </Panel>
  );
}

function ChangeEmailForm() {
  const { user } = useAuth();
  const [values, setValues] = useState({ newEmail: "", currentPassword: "" });
  const change = useMutation({ mutationFn: () => accountApi.changeEmail(values) });
  const fe = change.error?.fieldErrors?.() ?? {};
  const set = (k) => (e) => setValues((v) => ({ ...v, [k]: e.target.value }));

  return (
    <Panel title="Change email" description={`Currently ${user.email}. We'll send a confirmation link to the new address; nothing changes until you click it.`}>
      {change.isSuccess ? (
        <p role="status" className="text-sm">
          Check <strong>{values.newEmail}</strong> for a confirmation link (valid for 24 hours). We also let your current address know.
        </p>
      ) : (
        <form
          noValidate
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            change.mutate();
          }}
        >
          <Field label="New email" error={fe.newEmail}>
            <input className={inputClass} type="email" autoComplete="email" value={values.newEmail} onChange={set("newEmail")} />
          </Field>
          <Field label="Current password" error={fe.currentPassword}>
            <PasswordInput autoComplete="current-password" value={values.currentPassword} onChange={set("currentPassword")} />
          </Field>
          <FormError error={change.error} />
          <SubmitButton busy={change.isPending} busyLabel="Sending…">Send confirmation link</SubmitButton>
        </form>
      )}
    </Panel>
  );
}

function SignOutEverywhere() {
  const { logoutEverywhere } = useAuth();
  const [busy, setBusy] = useState(false);
  return (
    <Panel title="Sign out everywhere" description="Ends every session, including this one. Use it if you've lost a device or think someone else has access.">
      <button
        type="button"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          await logoutEverywhere().finally(() => setBusy(false));
        }}
        className="rounded-full border border-destructive px-5 py-2.5 text-sm font-semibold text-destructive disabled:opacity-50"
      >
        {busy ? "Signing out…" : "Sign out of all devices"}
      </button>
    </Panel>
  );
}
