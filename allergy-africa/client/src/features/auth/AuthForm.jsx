import { useState } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router";
import { Notice } from "@/components/common/Notice.jsx";
import { Field, FormError, inputClass, PasswordInput, SubmitButton } from "@/components/form/Field.jsx";
import { AuthCard } from "./AuthCard.jsx";
import { safeNext } from "./safeNext.js";

export function AuthForm({ mode, onSubmit }) {
  const isRegister = mode === "register";
  const [params] = useSearchParams();
  const next = safeNext(params.get("next"));
  const navigate = useNavigate();
  const notice = useLocation().state?.notice;
  const [values, setValues] = useState({ email: "", password: "", displayName: "" });
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const fieldErrors = error?.fieldErrors?.() ?? {};
  const set = (k) => (e) => setValues((v) => ({ ...v, [k]: e.target.value }));

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await onSubmit(isRegister ? values : { email: values.email, password: values.password });
      // New accounts land on their dashboard (which explains email confirmation) unless they came from somewhere.
      navigate(isRegister && !params.get("next") ? "/account?welcome=1" : next, { replace: true });
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthCard
      title={isRegister ? "Create an account" : "Sign in"}
      subtitle={isRegister ? "Save dishes, keep an allergy profile, ask the community and list your food business." : "Welcome back."}
      benefits={isRegister}
      footer={
        <>
          {isRegister ? "Already have an account? " : "New here? "}
          <Link className="font-semibold text-primary-ink underline" to={`/${isRegister ? "login" : "register"}?next=${encodeURIComponent(next)}`}>
            {isRegister ? "Sign in" : "Create an account"}
          </Link>
        </>
      }
    >
      {notice && <Notice tone="info" role="status">{notice}</Notice>}
      <form onSubmit={submit} noValidate className="space-y-4">
        {isRegister && (
          <Field label="Display name" error={fieldErrors.displayName}>
            <input className={inputClass} value={values.displayName} onChange={set("displayName")} autoComplete="nickname" maxLength={60} required />
          </Field>
        )}
        <Field label="Email" error={fieldErrors.email}>
          <input className={inputClass} type="email" value={values.email} onChange={set("email")} autoComplete="email" required />
        </Field>
        <Field label="Password" error={fieldErrors.password} hint={isRegister ? "At least 10 characters. A few unrelated words make a strong password." : undefined}>
          <PasswordInput value={values.password} onChange={set("password")} autoComplete={isRegister ? "new-password" : "current-password"} required />
        </Field>
        {!isRegister && (
          <p className="text-right text-sm">
            <Link to="/forgot-password" className="text-primary-ink underline">Forgot your password?</Link>
          </p>
        )}
        <FormError error={error} />
        {isRegister && (
          <p className="text-sm text-muted-foreground">
            By creating an account you agree to our <Link to="/terms" className="text-primary-ink underline">terms of use</Link> and confirm you have read our{" "}
            <Link to="/privacy" className="text-primary-ink underline">privacy notice</Link>.
          </p>
        )}
        <SubmitButton busy={busy} className="w-full">{isRegister ? "Create account" : "Sign in"}</SubmitButton>
      </form>
    </AuthCard>
  );
}
