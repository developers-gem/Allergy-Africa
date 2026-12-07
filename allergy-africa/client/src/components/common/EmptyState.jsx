import { cn } from "@/lib/utils.js";
import { InboxIcon } from "./icons.jsx";

/**
 * Nothing to show yet. `action` is an optional real next step (a link or button that works);
 * never pass a control for a feature that doesn't exist.
 */
export function EmptyState({ title, children, action, icon, className }) {
  const Icon = icon ?? InboxIcon;
  return (
    <div className={cn("flex flex-col items-center rounded-2xl border border-dashed bg-card/60 px-6 py-10 text-center", className)}>
      <span className="flex size-12 items-center justify-center rounded-full bg-muted text-muted-foreground">
        <Icon className="size-6" />
      </span>
      <p className="mt-3 font-display text-xl">{title}</p>
      {children && <div className="mt-1 max-w-prose text-sm text-muted-foreground">{children}</div>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
