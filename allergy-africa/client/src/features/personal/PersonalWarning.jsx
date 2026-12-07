import { Link } from "react-router";
import { cn } from "@/lib/utils.js";
import { SEVERITY_LABELS } from "./constants.js";

const TONES = {
  danger: "border-destructive bg-destructive/10",
  warning: "border-accent bg-accent/40",
  info: "border-border bg-muted",
};
const LEVEL = {
  high: { title: "Matches your allergy profile", className: "border-destructive" },
  possible: { title: "May match your allergy profile", className: "border-accent-foreground/60" },
  unclear: { title: "Unclear for your allergy profile", className: "border-accent-foreground/60" },
  none_found: { title: "Compared with your allergy profile", className: "border-border" },
};
const LIKELIHOOD = { high: "Likely present", possible: "Possibly present", unknown: "Can't tell" };

/**
 * The check compared with the member's saved allergy profile. Never says "safe": a profile with no
 * match still gets the reminder to ask the cook. The profile is self-reported, not a diagnosis.
 */
export function PersonalWarning({ personal }) {
  if (!personal) return null;
  const level = LEVEL[personal.level] ?? LEVEL.none_found;
  return (
    <section aria-labelledby="personal-warning" className={cn("rounded-2xl border-2 p-5", level.className)} role={personal.level === "high" ? "alert" : undefined}>
      <h3 id="personal-warning" className="font-display text-2xl">{level.title}</h3>
      <ul className="mt-3 space-y-2">
        {personal.messages.map((m) => (
          <li key={m.text} className={cn("rounded-xl border-l-4 p-3 text-sm font-semibold", TONES[m.tone])}>{m.text}</li>
        ))}
      </ul>
      {personal.matches.length > 0 && (
        <ul className="mt-3 flex flex-wrap gap-2 text-xs" aria-label="Allergens from your profile">
          {personal.matches.map((m) => (
            <li key={m.allergen} className="rounded-full border px-3 py-1">
              <b>{m.name}</b>: {LIKELIHOOD[m.likelihood] ?? m.likelihood}
              {m.severity !== "not_specified" && ` · you noted ${SEVERITY_LABELS[m.severity].toLowerCase()}`}
            </li>
          ))}
        </ul>
      )}
      <p className="mt-3 text-xs text-muted-foreground">
        {personal.basis === "current_profile" && "Compared with your profile as it is now. "}
        {personal.notice}{" "}
        <Link to="/account/allergies" className="font-semibold underline">Edit your allergy profile</Link>
      </p>
    </section>
  );
}
