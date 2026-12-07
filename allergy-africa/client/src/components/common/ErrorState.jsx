import { cn } from "@/lib/utils.js";
import { buttonClass } from "./button.js";
import { AlertIcon } from "./icons.jsx";

/** Error panel with an optional retry action. Accepts an ApiRequestError or any Error. */
export function ErrorState({ error, title = "Something went wrong", onRetry, className }) {
  const message = error?.message ?? "Please try again.";
  return (
    <div role="alert" className={cn("flex gap-3 rounded-2xl border border-destructive/40 bg-risk-high-bg p-5", className)}>
      <AlertIcon className="mt-0.5 size-5 text-destructive" />
      <div className="min-w-0">
        <p className="font-semibold text-risk-high">{title}</p>
        <p className="mt-1 text-sm">{message}</p>
        {error?.requestId && <p className="mt-1 text-xs text-muted-foreground">Reference: {error.requestId}</p>}
        {onRetry && (
          <button type="button" onClick={onRetry} className={buttonClass({ variant: "danger-outline", size: "sm", className: "mt-3" })}>
            Try again
          </button>
        )}
      </div>
    </div>
  );
}
