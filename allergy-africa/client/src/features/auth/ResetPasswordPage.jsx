import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { Link, useNavigate } from "react-router";
import { authApi } from "@/api/services.js";
import { Notice } from "@/components/common/Notice.jsx";
import { Field, FormError, PasswordInput, SubmitButton } from "@/components/form/Field.jsx";
import { useAuth } from "@/context/AuthContext.jsx";
import { AuthCard } from "./AuthCard.jsx";
import { useTokenFromUrl } from "./useTokenFromUrl.js";

export function ResetPasswordPage() {
  const token = useTokenFromUrl();
  const navigate = useNavigate();
  const { endSession, isAuthenticated } = useAuth();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [mismatch, setMismatch] = useState(false);
  const reset = useMutation({
    mutationFn: () => authApi.resetPassword({ token, password }),
    onSuccess: () => {
      // Every session was ended on the server, including this browser's.
      if (isAuthenticated) endSession();
      navigate("/login", { replace: true, state: { notice: "Your password has been changed. Sign in with your new password." } });
    },
  });
  const fieldErrors = reset.error?.fieldErrors?.() ?? {};

  if (!token) {
    return (
      <AuthCard title="Reset password">
        <Notice tone="danger" role="alert">This reset link is incomplete. Open the link from your email again, or <Link className="underline" to="/forgot-password">request a new one</Link>.</Notice>
      </AuthCard>
    );
  }

  return (
    <AuthCard title="Choose a new password" subtitle="You'll be signed out of every device." footer={<Link to="/forgot-password" className="text-primary-ink underline">Request a new link</Link>}>
      <form
        noValidate
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (password !== confirm) return setMismatch(true);
          setMismatch(false);
          reset.mutate();
        }}
      >
        <Field label="New password" hint="At least 10 characters." error={fieldErrors.password}>
          <PasswordInput autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
        </Field>
        <Field label="Confirm new password" error={mismatch ? "Passwords don't match" : undefined}>
          <PasswordInput autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} required />
        </Field>
        {reset.error?.code === "INVALID_OR_EXPIRED_TOKEN" ? (
          <Notice tone="danger" role="alert">This link is invalid or has expired. <Link className="underline" to="/forgot-password">Request a new one</Link>.</Notice>
        ) : (
          <FormError error={reset.error} />
        )}
        <SubmitButton busy={reset.isPending} className="w-full">Set new password</SubmitButton>
      </form>
    </AuthCard>
  );
}
