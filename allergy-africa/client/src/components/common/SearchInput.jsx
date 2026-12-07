import { useId } from "react";
import { cn } from "@/lib/utils.js";
import { SearchIcon } from "./icons.jsx";

export function SearchInput({ label, value, onChange, placeholder, className, size = "lg" }) {
  const id = useId();
  return (
    <div className={cn("relative", className)}>
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <SearchIcon className={cn("pointer-events-none absolute top-1/2 -translate-y-1/2 text-muted-foreground", size === "lg" ? "left-5 size-5" : "left-4")} />
      <input
        id={id}
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className={cn(
          "w-full rounded-full border border-foreground/30 bg-card shadow-sm outline-none transition placeholder:text-muted-foreground/80 focus:border-primary focus:ring-4 focus:ring-primary/20",
          size === "lg" ? "py-4 pl-13 pr-6 text-base sm:text-lg" : "min-h-11 py-2.5 pl-11 pr-5",
        )}
      />
    </div>
  );
}
