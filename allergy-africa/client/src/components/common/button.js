import { cn } from "@/lib/utils.js";

/*
 * One button style for the whole product. Use on <button> and on <Link> that look like buttons.
 * Every size is at least 40px tall (44px for "lg"), so they are easy to tap.
 */
const VARIANTS = {
  primary: "bg-primary text-primary-foreground shadow-sm hover:bg-primary/90",
  secondary: "bg-secondary text-secondary-foreground shadow-sm hover:bg-secondary/90",
  outline: "border border-foreground/25 bg-card text-foreground hover:border-foreground hover:bg-muted",
  ghost: "text-foreground hover:bg-muted",
  danger: "bg-destructive text-destructive-foreground shadow-sm hover:bg-destructive/90",
  "danger-outline": "border border-destructive bg-card text-destructive hover:bg-destructive/10",
  // For use on the terracotta or green bands.
  inverse: "bg-card text-foreground shadow-sm hover:bg-card/90",
  "inverse-outline": "border border-current text-current hover:bg-white/10",
};
const SIZES = {
  sm: "min-h-9 px-3.5 text-sm",
  md: "min-h-10 px-5 text-sm",
  lg: "min-h-11 px-6 text-base",
};

export function buttonClass({ variant = "primary", size = "md", className } = {}) {
  return cn(
    "inline-flex items-center justify-center gap-2 rounded-full font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50",
    VARIANTS[variant],
    SIZES[size],
    className,
  );
}
