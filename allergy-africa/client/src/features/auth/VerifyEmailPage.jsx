import { buttonClass } from "@/components/common/button.js";
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import { authApi } from "@/api/services.js";
import { LoadingState } from "@/components/common/LoadingState.jsx";
import { Notice } from "@/components/common/Notice.jsx";
import { useAuth } from "@/context/AuthContext.jsx";
import { AuthCard } from "./AuthCard.jsx";
import { useTokenFromUrl } from "./useTokenFromUrl.js";

const MODES = {
  verify: { title: "Confirm your email", call: authApi.verifyEmail, done: "Your email address is confirmed. You can now post questions, answers and vendor listings." },
  change: { title: "Confirm new email", call: authApi.confirmEmailChange, done: "Your email address has been updated." },
};

/** Redeems an emailed token. The token is sent with POST, so link scanners that only GET the page can't use it up. */
export function VerifyEmailPage({ mode = "verify" }) {
  const { title, call, done } = MODES[mode];
  const token = useTokenFromUrl();
  const { user, updateUser, isAuthenticated } = useAuth();
  const [state, setState] = useState(token ? { status: "pending" } : { status: "error", message: "This link is incomplete. Open it from your email again." });
  const started = useRef(false);

  useEffect(() => {
    if (!token || started.current) return; // StrictMode runs effects twice; tokens are single-use
    started.current = true;
    call(token)
      .then((res) => setState({ status: "done", user: res.user }))
      .catch((err) => setState({ status: "error", message: err.message }));
  }, [token, call]);

  useEffect(() => {
    if (state.status === "done" && user && state.user.id === user.id) updateUser(state.user);
  }, [state, user, updateUser]);

  return (
    <AuthCard title={title}>
      {state.status === "pending" && <LoadingState variant="spinner" label="Confirming…" />}
      {state.status === "done" && (
        <>
          <Notice tone="info" role="status">{done}</Notice>
          <Link to={isAuthenticated ? "/account" : "/login"} className={buttonClass({ size: "lg", className: "inline-block" })}>
            {isAuthenticated ? "Go to your account" : "Sign in"}
          </Link>
        </>
      )}
      {state.status === "error" && (
        <>
          <Notice tone="danger" role="alert">{state.message}</Notice>
          <p className="text-sm text-muted-foreground">
            {mode === "verify" ? "Signed in? You can request a new link from your account page." : "You can request the change again from your account's security page."}
          </p>
          <Link to="/account" className="font-semibold text-primary-ink underline">Go to your account</Link>
        </>
      )}
    </AuthCard>
  );
}

export function ConfirmEmailChangePage() {
  return <VerifyEmailPage mode="change" />;
}
