import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { inputClass } from "@/components/form/Field.jsx";
import { buttonClass } from "./button.js";
import { AlertIcon, InfoIcon } from "./icons.jsx";

/**
 * Modal confirmation for consequential actions, used by every role. Optional `reason` (a required text the server
 * records) and `typeToConfirm` (the exact text to type, e.g. an email address, for irreversible
 * actions). Escape or Cancel closes it; focus moves into the dialog and back to the opener.
 */
export function ConfirmDialog({ open, title, children, confirmLabel = "Confirm", tone = "default", reason, typeToConfirm, busy, error, onConfirm, onCancel }) {
  const [text, setText] = useState("");
  const [typed, setTyped] = useState("");
  const ref = useRef(null);
  const opener = useRef(null);
  const ids = { title: useId(), body: useId(), reason: useId(), typed: useId() };

  useEffect(() => {
    if (!open) return;
    opener.current = document.activeElement;
    setText("");
    setTyped("");
    const first = ref.current?.querySelector("textarea, input, button");
    first?.focus();
    return () => opener.current?.focus?.();
  }, [open]);

  if (!open) return null;
  const reasonOk = !reason || text.trim().length >= (reason.min ?? 1);
  const typedOk = !typeToConfirm || typed.trim().toLowerCase() === typeToConfirm.toLowerCase();

  const keyDown = (e) => {
    if (e.key === "Escape") {
      e.stopPropagation();
      onCancel();
    }
    if (e.key !== "Tab") return;
    const focusable = [...ref.current.querySelectorAll("button, input, textarea, select, a[href]")].filter((el) => !el.disabled);
    const [first, last] = [focusable[0], focusable.at(-1)];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  };

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-foreground/50 p-4 backdrop-blur-[2px] sm:items-center" onMouseDown={(e) => e.target === e.currentTarget && !busy && onCancel()}>
      <div ref={ref} role="alertdialog" aria-modal="true" aria-labelledby={ids.title} aria-describedby={children ? ids.body : undefined} onKeyDown={keyDown} className="w-full max-w-md rounded-2xl border bg-card p-6 text-card-foreground shadow-2xl">
        <div className="flex items-start gap-3">
          <span className={tone === "danger" ? "flex size-10 shrink-0 items-center justify-center rounded-full bg-risk-high-bg text-risk-high" : "flex size-10 shrink-0 items-center justify-center rounded-full bg-muted text-foreground"}>
            {tone === "danger" ? <AlertIcon className="size-5" /> : <InfoIcon className="size-5" />}
          </span>
          <div className="min-w-0">
            <h2 id={ids.title} className="font-display text-xl text-foreground">{title}</h2>
            {children && <div id={ids.body} className="mt-1 space-y-2 text-sm text-muted-foreground">{children}</div>}
          </div>
        </div>
        <form
          className="mt-4 space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            e.stopPropagation(); // React submit events bubble through portals to an enclosing form.
            if (reasonOk && typedOk && !busy) onConfirm(reason ? text.trim() : undefined);
          }}
        >
          {reason && (
            <div>
              <label htmlFor={ids.reason} className="text-xs font-semibold">{reason.label}</label>
              <textarea id={ids.reason} rows={3} className={inputClass} maxLength={reason.max ?? 500} value={text} onChange={(e) => setText(e.target.value)} placeholder={reason.placeholder} />
              {reason.min > 1 && <p className="text-xs text-muted-foreground">At least {reason.min} characters.</p>}
            </div>
          )}
          {typeToConfirm && (
            <div>
              <label htmlFor={ids.typed} className="text-xs font-semibold">
                Type <span className="font-mono">{typeToConfirm}</span> to confirm
              </label>
              <input id={ids.typed} className={inputClass} autoComplete="off" value={typed} onChange={(e) => setTyped(e.target.value)} />
            </div>
          )}
          {error && <p role="alert" className="text-sm text-destructive">{error.message}</p>}
          <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
            <button type="button" onClick={onCancel} disabled={busy} className={buttonClass({ variant: "outline" })}>Cancel</button>
            <button type="submit" disabled={!reasonOk || !typedOk || busy} className={buttonClass({ variant: tone === "danger" ? "danger" : "primary" })}>
              {busy ? "Working…" : confirmLabel}
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body,
  );
}
