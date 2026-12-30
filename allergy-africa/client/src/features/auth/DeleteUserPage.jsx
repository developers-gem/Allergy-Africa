import { useMutation } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router";
import { authApi } from "@/api/services.js";
import { Notice } from "@/components/common/Notice.jsx";
import { buttonClass } from "@/components/common/button.js";
import { Field, FormError, inputClass, SubmitButton } from "@/components/form/Field.jsx";
import { useAuth } from "@/context/AuthContext.jsx";
import { AuthCard } from "./AuthCard.jsx";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const REDIRECT_DELAY_MS = 1500;

export function DeleteUserPage() {
  const navigate = useNavigate();
  const { isAuthenticated, endSession } = useAuth();
  const [email, setEmail] = useState("");
  const [emailError, setEmailError] = useState("");
  const [step, setStep] = useState("form"); // form | confirm | done

  const deleteMutation = useMutation({
    mutationFn: () => authApi.deleteUser(email.trim()),
    onSuccess: () => {
      if (isAuthenticated) {
        endSession("User has been deleted.");
      }
      setStep("done");
    },
  });

  useEffect(() => {
    if (step !== "done") return undefined;
    const timer = setTimeout(() => {
      navigate("/login", { replace: true, state: { notice: "User has been deleted." } });
    }, REDIRECT_DELAY_MS);
    return () => clearTimeout(timer);
  }, [step, navigate]);

  const handleContinue = (e) => {
    e.preventDefault();
    const cleaned = email.trim();
    if (!EMAIL_RE.test(cleaned)) {
      setEmailError("Enter a valid registered email address");
      return;
    }
    setEmailError("");
    deleteMutation.reset();
    setStep("confirm");
  };

  if (step === "done") {
    return (
      <AuthCard
        title="User deleted"
        footer={<Link to="/login" className="font-semibold text-primary-ink underline">Go to sign in</Link>}
      >
        <Notice tone="info" role="status">
          User has been deleted. Redirecting to sign in…
        </Notice>
      </AuthCard>
    );
  }

  if (step === "confirm") {
    return (
      <AuthCard
        title="Do you want to delete?"
        subtitle="This action will permanently delete the account from the database."
      >
        <div className="space-y-4">
          <Notice tone="danger" role="alert">
            Are you sure you want to permanently delete <strong>{email.trim().toLowerCase()}</strong>? Your profile, allergy profile, saved items, AI check history, and active sessions will be erased and cannot be recovered.
          </Notice>
          <FormError error={deleteMutation.error} />
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <button
              type="button"
              disabled={deleteMutation.isPending}
              onClick={() => {
                deleteMutation.reset();
                setStep("form");
              }}
              className={buttonClass({ variant: "outline", className: "w-full sm:w-auto" })}
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={deleteMutation.isPending}
              onClick={() => deleteMutation.mutate()}
              className={buttonClass({ variant: "danger", className: "w-full sm:w-auto" })}
            >
              {deleteMutation.isPending ? "Deleting…" : "Confirm delete"}
            </button>
          </div>
        </div>
      </AuthCard>
    );
  }

  return (
    <AuthCard
      title="Delete user"
      subtitle="Enter your registered email address to permanently delete your account."
      footer={<Link to="/login" className="font-semibold text-primary-ink underline">Back to sign in</Link>}
    >
      <form noValidate className="space-y-4" onSubmit={handleContinue}>
        <Field label="Registered email address" error={emailError}>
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
        <SubmitButton className="w-full bg-destructive text-destructive-foreground hover:bg-destructive/90">
          Delete user
        </SubmitButton>
      </form>
    </AuthCard>
  );
}
