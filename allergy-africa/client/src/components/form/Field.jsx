import { cloneElement, useId, useState } from "react";
import { buttonClass } from "@/components/common/button.js";
import { AlertIcon } from "@/components/common/icons.jsx";
import { cn } from "@/lib/utils.js";

export const inputClass =
  "w-full min-h-11 rounded-lg border border-foreground/20 bg-card px-3 py-2.5 text-base shadow-[inset_0_1px_2px_rgb(0_0_0/0.04)] outline-none transition placeholder:text-muted-foreground/80 focus:border-primary focus:ring-2 focus:ring-primary/25 disabled:opacity-60 aria-[invalid=true]:border-destructive sm:text-sm";

/** Label + control + hint + error, wired with ids for screen readers. Pass the control as the child. */
export function Field({ label, hint, error, className, children }) {
  const id = useId();
  const describedBy = [hint && `${id}-hint`, error && `${id}-err`].filter(Boolean).join(" ") || undefined;
  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1 block text-sm font-semibold">
        {label}
      </label>
      {cloneElement(children, { id, "aria-invalid": Boolean(error), "aria-describedby": describedBy })}
      {hint && (
        <p id={`${id}-hint`} className="mt-1 text-xs text-muted-foreground">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${id}-err`} className="mt-1 flex items-start gap-1 text-xs font-medium text-destructive">
          <AlertIcon className="mt-px size-3.5" />
          {error}
        </p>
      )}
    </div>
  );
}

/** Password input with a show/hide toggle. Accepts the props Field injects (id, aria-*). */
export function PasswordInput({ className, ...props }) {
  const [visible, setVisible] = useState(false);
  return (
    <div className="relative">
      <input {...props} type={visible ? "text" : "password"} className={cn(inputClass, "pr-16", className)} />
      <button
        type="button"
        onClick={() => setVisible((v) => !v)}
        className="absolute inset-y-0 right-2 my-auto h-fit rounded px-2 py-1 text-xs font-semibold text-muted-foreground hover:text-foreground"
        aria-label={visible ? "Hide password" : "Show password"}
        aria-pressed={visible}
      >
        {visible ? "Hide" : "Show"}
      </button>
    </div>
  );
}

/** Form-level error: field problems are shown next to fields, anything else here. */
export function FormError({ error }) {
  if (!error) return null;
  const hasFieldErrors = Object.keys(error.fieldErrors?.() ?? {}).length > 0;
  return (
    <p role="alert" className="flex items-start gap-2 rounded-lg border border-destructive/40 bg-risk-high-bg p-3 text-sm text-risk-high">
      <AlertIcon className="mt-0.5" />
      {hasFieldErrors ? "Please fix the highlighted fields." : error.message}
    </p>
  );
}

export function SubmitButton({ busy, children, busyLabel = "Please wait…", className, ...props }) {
  return (
    <button disabled={busy} className={buttonClass({ size: "lg", className })} {...props}>
      {busy ? busyLabel : children}
    </button>
  );
}
