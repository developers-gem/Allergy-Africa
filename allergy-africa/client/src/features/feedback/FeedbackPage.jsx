import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { Link, useSearchParams } from "react-router";
import { platformApi } from "@/api/services.js";
import { Field, FormError, SubmitButton, inputClass } from "@/components/form/Field.jsx";
import { PageHeader } from "@/components/layout/PageHeader.jsx";
import { useAuth } from "@/context/AuthContext.jsx";
import { FEEDBACK_CATEGORIES } from "./categories.js";

/** Only a path on this site is kept (never a full URL), so links in staff tools stay internal. */
const sitePath = (v) => (v && /^\/[^\s]*$/.test(v) && !v.startsWith("//") ? v.slice(0, 300) : "");

/** /feedback: report a problem or send an idea. Open to guests; staff read it in Administration → User feedback. */
export function FeedbackPage() {
  const { user } = useAuth();
  const [params] = useSearchParams();
  const [f, setF] = useState({ category: params.get("category") in FEEDBACK_CATEGORIES ? params.get("category") : "bug", message: "", page: sitePath(params.get("page")), email: "" });
  const send = useMutation({ mutationFn: () => platformApi.sendFeedback({ category: f.category, message: f.message, page: f.page || undefined, email: user ? undefined : f.email || undefined }) });
  const errors = send.error?.fieldErrors?.() ?? {};

  return (
    <>
      <title>Send feedback — AllergyAfrica</title>
      <PageHeader title="Send feedback" subtitle="Tell us about a mistake, a problem with the site, or an idea. Our team reads every message." />
      <section className="mx-auto max-w-2xl px-6 py-10">
        {send.isSuccess ? (
          <div role="status" className="space-y-3 rounded-2xl border bg-card p-6">
            <h2 className="font-display text-2xl">Thank you</h2>
            <p>We&apos;ve received your message.{!user && f.email ? " If we need to know more, we'll email you." : ""}</p>
            <p className="text-sm text-muted-foreground">
              If you are having an allergic reaction, don&apos;t wait for us: get medical help now and use any emergency treatment you were prescribed.
            </p>
            <p className="flex gap-4 text-sm">
              <button type="button" className="underline" onClick={() => { send.reset(); setF({ ...f, message: "" }); }}>Send another</button>
              <Link className="underline" to="/">Back to the home page</Link>
            </p>
          </div>
        ) : (
          <form
            className="space-y-5"
            onSubmit={(e) => {
              e.preventDefault();
              send.mutate();
            }}
          >
            <p className="rounded-xl border border-accent bg-accent/30 p-3 text-sm">
              This form isn&apos;t monitored around the clock. <strong>If you are having an allergic reaction, get medical help now.</strong> Please don&apos;t include health details you don&apos;t want our team to see.
            </p>
            <Field label="What is it about?" error={errors.category}>
              <select className={inputClass} value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })}>
                {Object.entries(FEEDBACK_CATEGORIES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
              </select>
            </Field>
            <Field label="Your message" hint="10–2000 characters. If it's about a dish or ingredient, name it." error={errors.message}>
              <textarea rows={6} minLength={10} maxLength={2000} required className={inputClass} value={f.message} onChange={(e) => setF({ ...f, message: e.target.value })} />
            </Field>
            <Field label="Page (optional)" hint="The page this is about, e.g. /dishes/egusi-soup." error={errors.page}>
              <input className={inputClass} value={f.page} onChange={(e) => setF({ ...f, page: e.target.value })} placeholder="/dishes/…" />
            </Field>
            {user ? (
              <p className="text-sm text-muted-foreground">You&apos;re signed in as {user.displayName}, so our team can reply to your account&apos;s email address.</p>
            ) : (
              <Field label="Your email (optional)" hint="Only if you'd like a reply. We use it for nothing else." error={errors.email}>
                <input type="email" autoComplete="email" maxLength={254} className={inputClass} value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} />
              </Field>
            )}
            <FormError error={send.error} />
            <SubmitButton busy={send.isPending} busyLabel="Sending…">Send feedback</SubmitButton>
          </form>
        )}
      </section>
    </>
  );
}
