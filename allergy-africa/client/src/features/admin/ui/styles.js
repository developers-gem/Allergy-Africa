import { buttonClass } from "@/components/common/button.js";
import { cn } from "@/lib/utils.js";

export const pill = (tone) =>
  cn(
    "inline-block rounded-full px-2 py-0.5 text-xs font-semibold",
    {
      good: "bg-secondary/15 text-secondary",
      warn: "bg-accent text-accent-foreground",
      bad: "bg-destructive/15 text-destructive",
      muted: "bg-muted text-muted-foreground",
      // A darker shade of the brand orange: small text on the tint needs 4.5:1.
      info: "bg-primary/10 text-primary-ink",
    }[tone] ?? "bg-muted",
  );

// Admin buttons use the product-wide button styles (components/common/button.js).
export const btn = buttonClass({ variant: "outline", size: "sm" });
export const btnDanger = buttonClass({ variant: "danger-outline", size: "sm" });
export const btnPrimary = buttonClass();
