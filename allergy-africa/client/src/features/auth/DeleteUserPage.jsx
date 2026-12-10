import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { Link } from "react-router";
import { authApi } from "@/api/services.js";
import { ConfirmDialog } from "@/components/common/ConfirmDialog.jsx";
import { Notice } from "@/components/common/Notice.jsx";
import { buttonClass } from "@/components/common/button.js";
import { Field, FormError, inputClass, SubmitButton } from "@/components/form/Field.jsx";
import { useAuth } from "@/context/AuthContext.jsx";
import { AuthCard } from "./AuthCard.jsx";
import { useTokenFromUrl } from "./useTokenFromUrl.js";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function DeleteUserPage() {
  const token = useTokenFromUrl();
  const { isAuthenticated, endSession } = useAuth();
  const [email, setEmail] = useState("");
  const [emailError, setEmailError] = useState("");
  const [confirmOpen, setConfirmOpen] = useState(false);

  const requestDelete = useMutation({
    mutationFn: () => authApi.deleteUser(email.trim()),
    onSuccess: (data) => {
      setConfirmOpen(false);
      if (data?.deleted && isAuthenticated) {
        endSession("Your account and personal data have been permanently deleted.");
      }
    },
  });

  const confirmToken = useMutation({
    mutationFn: () => authApi.confirmDeleteUser(token),
    onSuccess: () => {
      if (isAuthenticated) {
        endSession("Your account and personal data have been permanently deleted.");
      }
    },
  });

  if (token) {
    return (
      <AuthCard
        title="Confirm account deletion"
        subtitle="Permanent erasure of your AllergyAfrica account."
        footer={<Link to="/" className="font-semibold text-primary-ink underline">Back to home</Link>}
      >
        {confirmToken.isSuccess ? (
          <Notice tone="info" role="status">
            {confirmToken.data?.message || "Your account and personal data have been permanently deleted."}
          </Notice>
        ) : (
          <div className="space-y-4">
            <Notice tone="danger" role="alert">
              <strong>Warning:</strong> Permanently deleting your account erases your email, profile, allergy profile, saved items, AI check history, notifications, and active sessions. This cannot be undone.
            </Notice>
            <FormError error={confirmToken.error} />
            <button
              type="button"
              disabled={confirmToken.isPending}
              onClick={() => confirmToken.mutate()}
              className={buttonClass({ variant: "danger", className: "w-full" })}
            >
              {confirmToken.isPending ? "Deleting…" : "Confirm permanent deletion"}
            </button>
          </div>
        )}
      </AuthCard>
    );
  }

  const handleFormSubmit = (e) => {
    e.preventDefault();
    const cleaned = email.trim();
    if (!EMAIL_RE.test(cleaned)) {
      setEmailError("Enter a valid registered email address");
      return;
    }
    setEmailError("");
    requestDelete.reset();
    setConfirmOpen(true);
  };

  return (
    <AuthCard
      title="Delete user"
      subtitle="Enter your registered email address to permanently delete your account."
      footer={<Link to="/login" className="font-semibold text-primary-ink underline">Back to sign in</Link>}
    >
      {requestDelete.isSuccess ? (
        <Notice tone="info" role="status">
          {requestDelete.data?.message}
        </Notice>
      ) : (
        <form noValidate className="space-y-4" onSubmit={handleFormSubmit}>
          <Field
            label="Registered email address"
            error={emailError || requestDelete.error?.fieldErrors?.().email}
          >
            <input
              className={inputClass}
              type="email"
              autoComplete="email"
              placeholder="you@example.com"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                if (emailError) setEmailError("");
              }}
              required
            />
          </Field>
          <FormError error={requestDelete.error} />
          <SubmitButton
            busy={requestDelete.isPending}
            className="w-full bg-destructive text-destructive-foreground hover:bg-destructive/90"
          >
            Delete user
          </SubmitButton>
        </form>
      )}

      <ConfirmDialog
        open={confirmOpen}
        tone="danger"
        title="Warning: Permanently delete this user?"
        confirmLabel="Confirm delete"
        busy={requestDelete.isPending}
        error={requestDelete.error}
        onCancel={() => setConfirmOpen(false)}
        onConfirm={() => requestDelete.mutate()}
      >
        <p>
          You are about to request permanent deletion for <strong>{email.trim().toLowerCase()}</strong>.
        </p>
        <p>
          This action cannot be undone. Your profile, email, allergy profile, saved items, AI check history, notifications, and active sessions will be permanently erased (accounts with vendor listings must remove or reassign them first).
        </p>
      </ConfirmDialog>
    </AuthCard>
  );
}
