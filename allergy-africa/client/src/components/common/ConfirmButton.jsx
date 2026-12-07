import { useState } from "react";
import { ConfirmDialog } from "./ConfirmDialog.jsx";

/**
 * A button that asks before doing something destructive. The first click opens a confirmation dialog
 * (focus moves into it, Escape cancels); the dialog's `confirmLabel` button runs `onConfirm`.
 * Errors are shown inside the dialog so the person can retry or cancel.
 */
export function ConfirmButton({
  onConfirm,
  children = "Delete",
  confirmLabel = "Confirm delete",
  title,
  description = "This can't be undone.",
  tone = "danger",
  className = "text-xs text-destructive",
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  const confirm = async () => {
    setBusy(true);
    setError(null);
    try {
      await onConfirm();
      setOpen(false);
    } catch (err) {
      setError({ message: err?.message ?? "Couldn't do that. Please try again." });
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <button type="button" onClick={() => { setError(null); setOpen(true); }} disabled={busy} aria-haspopup="dialog" className={`${className} font-semibold disabled:opacity-50`}>
        {children}
      </button>
      <ConfirmDialog
        open={open}
        tone={tone}
        title={title ?? `${typeof children === "string" ? children : "Delete"}?`}
        confirmLabel={confirmLabel}
        busy={busy}
        error={error}
        onCancel={() => setOpen(false)}
        onConfirm={confirm}
      >
        {description && <p>{description}</p>}
      </ConfirmDialog>
    </>
  );
}
