import { cn } from "@/lib/utils.js";
import { ORIGIN_LABELS, REVIEW_LABELS } from "./labels.js";

const TONES = {
  good: "bg-secondary/15 text-secondary",
  neutral: "bg-muted text-muted-foreground",
  warning: "bg-accent text-accent-foreground",
  danger: "bg-destructive/15 text-destructive",
};

/**
 * Review state of one translation. AI text is labelled "AI-generated" until a language reviewer
 * approves it; after that its provenance is still shown ("Drafted by AI").
 */
export function TranslationStatus({ translation, showOrigin = false, className }) {
  const label = REVIEW_LABELS[translation.label] ?? REVIEW_LABELS.unreviewed;
  return (
    <span className={cn("inline-flex flex-wrap items-center gap-1.5", className)}>
      <span title={label.help} className={cn("rounded-full px-2.5 py-0.5 text-xs font-medium", TONES[label.tone])}>
        {label.text}
      </span>
      {(showOrigin || (translation.aiGenerated && !translation.aiUnreviewed)) && (
        <span className="text-xs text-muted-foreground">{ORIGIN_LABELS[translation.origin] ?? translation.origin}</span>
      )}
    </span>
  );
}

/** Shown wherever translations are listed. */
export function TranslationDisclaimer({ className }) {
  return (
    <p role="note" className={cn("rounded-xl border border-accent bg-accent/30 p-4 text-sm", className)}>
      These translations help you talk to cooks and vendors. They are <strong>not medical advice</strong>, and an
      approved translation only means a language reviewer checked the wording, not that any food is safe.
      Unreviewed and AI-generated translations can contain mistakes: show the English too, and check with someone
      who speaks the language. In an emergency, call emergency services.
    </p>
  );
}
