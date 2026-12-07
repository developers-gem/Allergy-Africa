import { Link, useLocation } from "react-router";
import { useAuth } from "@/context/AuthContext.jsx";
import { cn } from "@/lib/utils.js";
import { SAVED_TYPES } from "./constants.js";
import { useSavedIds, useToggleSaved } from "./hooks.js";

const LABELS = { dish: ["Save dish", "Saved dish ✓"], ingredient: ["Save ingredient", "Saved ingredient ✓"], vendor: ["Add to favourites", "In your favourites ✓"] };

/** Save / unsave a dish, ingredient or vendor. Guests get a sign-in link. */
export function SaveButton({ type, id, name, className }) {
  const { user } = useAuth();
  const location = useLocation();
  const ids = useSavedIds(type);
  const toggle = useToggleSaved(type);
  const cls = cn("rounded-full border px-4 py-1.5 text-sm font-semibold hover:border-foreground disabled:opacity-50", className);
  if (!user)
    return (
      <Link to={`/login?next=${encodeURIComponent(location.pathname)}`} className={cls}>
        Sign in to save
      </Link>
    );
  const saved = ids.data?.includes(id) ?? false;
  const [off, on] = LABELS[type];
  return (
    <span className="inline-flex flex-col items-start">
      <button
        type="button"
        aria-pressed={saved}
        aria-label={`${saved ? on.replace(" ✓", "") : off}${name ? `: ${name}` : ""}`}
        className={cn(cls, saved && "border-secondary bg-secondary text-primary-foreground")}
        disabled={ids.isLoading || toggle.isPending}
        onClick={() => toggle.mutate({ id, saved })}
      >
        {saved ? on : off}
      </button>
      {toggle.error && <span role="alert" className="mt-1 text-xs text-destructive">{toggle.error.message}</span>}
      {!toggle.error && toggle.isSuccess && saved && <span role="status" className="mt-1 text-xs text-muted-foreground">Find it in <Link className="underline" to="/account/saved">your {SAVED_TYPES[type].label.toLowerCase()}</Link>.</span>}
    </span>
  );
}
