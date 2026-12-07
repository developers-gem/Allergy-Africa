import { cn } from "@/lib/utils.js";

const SIZES = { sm: "h-8 w-8 text-xs", md: "h-12 w-12 text-base", lg: "h-24 w-24 text-3xl" };

/** Profile image, or initials when there is none. Decorative unless `label` is given. */
export function Avatar({ user, size = "sm", className, label }) {
  const initials = (user?.displayName ?? "?")
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join("");
  const common = cn("inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-secondary font-semibold text-primary-foreground", SIZES[size], className);
  if (user?.avatarUrl) return <img src={user.avatarUrl} alt={label ?? ""} className={cn(common, "object-cover")} />;
  return (
    <span className={common} aria-hidden={label ? undefined : true} aria-label={label} role={label ? "img" : undefined}>
      {initials}
    </span>
  );
}
