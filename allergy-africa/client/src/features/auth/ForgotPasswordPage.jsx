import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { Link } from "react-router";
import { authApi } from "@/api/services.js";
import { Notice } from "@/components/common/Notice.jsx";
import { Field, FormError, inputClass, SubmitButton } from "@/components/form/Field.jsx";
import { AuthCard } from "./AuthCard.jsx";

export function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const send = useMutation({ mutationFn: () => authApi.forgotPassword(email) });

  return (
    <AuthCard title="Forgot password" subtitle="We'll email you a link to choose a new one." footer={<Link to="/login" className="font-semibold text-primary-ink underline">Back to sign in</Link>}>
      {send.isSuccess ? (
        <Notice tone="info" role="status">
          If an account exists for <strong>{email}</strong>, a reset link is on its way. It expires in 60 minutes. Check your spam folder if it doesn&apos;t arrive.
        </Notice>
      ) : (
        <form
          noValidate
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            send.mutate();
          }}
        >
          <Field label="Email" error={send.error?.fieldErrors?.().email}>
            <input className={inputClass} type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
          </Field>
          <FormError error={send.error} />
          <SubmitButton busy={send.isPending} className="w-full">Send reset link</SubmitButton>
        </form>
      )}
    </AuthCard>
  );
}
