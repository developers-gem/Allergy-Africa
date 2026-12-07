import { useMutation } from "@tanstack/react-query";
import { authApi } from "@/api/services.js";
import { Notice } from "@/components/common/Notice.jsx";
import { useAuth } from "@/context/AuthContext.jsx";

/** Shown while the signed-in user's email is unconfirmed, with a rate-limited "resend" action. */
export function VerifyEmailNotice({ className }) {
  const { user } = useAuth();
  const resend = useMutation({ mutationFn: authApi.resendVerification });
  if (!user || user.emailVerified) return null;
  return (
    <Notice tone="warning" className={className} role="status">
      <p>
        <strong>Confirm your email address.</strong> We sent a link to {user.email}. Until you confirm it you can browse and use the AI checker, but you can&apos;t post questions,
        answers or vendor listings.
      </p>
      <div className="mt-2 flex flex-wrap items-center gap-3">
        <button type="button" onClick={() => resend.mutate()} disabled={resend.isPending || resend.isSuccess} className="rounded-full border border-foreground/40 px-4 py-1.5 text-sm font-semibold disabled:opacity-60">
          {resend.isPending ? "Sending…" : resend.isSuccess ? "Link sent" : "Send a new link"}
        </button>
        {resend.isSuccess && <span className="text-sm">Check your inbox (and spam folder).</span>}
        {resend.error && <span role="alert" className="text-sm text-destructive">{resend.error.message}</span>}
      </div>
    </Notice>
  );
}
