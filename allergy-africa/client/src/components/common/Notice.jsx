import { cn } from "@/lib/utils.js";
import { AlertIcon, InfoIcon, RiskPossibleIcon } from "./icons.jsx";

const TONES = {
  info: { box: "border-secondary/30 bg-success-bg", Icon: InfoIcon, ink: "text-secondary" },
  // Solid, so the text keeps its contrast on coloured page headers.
  warning: { box: "border-accent bg-accent text-accent-foreground", Icon: RiskPossibleIcon, ink: "text-accent-foreground" },
  danger: { box: "border-destructive/40 bg-risk-high-bg", Icon: AlertIcon, ink: "text-risk-high" },
};

/** Inline message. The icon differs by tone so the tone never depends on colour alone. */
export function Notice({ tone = "info", children, className, role = "note", icon = true }) {
  const t = TONES[tone] ?? TONES.info;
  return (
    <div role={role} className={cn("flex gap-3 rounded-xl border p-4 text-sm", t.box, className)}>
      {icon && <t.Icon className={cn("mt-0.5 size-5", t.ink)} />}
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}
