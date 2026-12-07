import { useState } from "react";
import { Link } from "react-router";
import { LangText } from "@/components/common/LangText.jsx";
import { buttonClass } from "@/components/common/button.js";
import { AlertIcon, InfoIcon, RiskPossibleIcon, RiskUnknownIcon } from "@/components/common/icons.jsx";
import { RiskBadge } from "@/components/common/Risk.jsx";
import { RISK } from "@/components/common/risk.js";
import { cn } from "@/lib/utils.js";
import { TranslationStatus } from "@/features/languages/TranslationStatus.jsx";
import { PersonalWarning } from "@/features/personal/PersonalWarning.jsx";
import { FeedbackForm } from "./FeedbackForm.jsx";
import { SOURCE_LABELS } from "./labels.js";

const LIKELIHOOD = [
  { key: "high", title: "Likely present", hint: "Stated by you, or listed for this dish in our database" },
  { key: "possible", title: "Possibly present", hint: "Commonly added, regional, a substitute, or cross-contact" },
  { key: "unknown", title: "Can't tell", hint: "Unclear terms or missing information" },
];
const BASIS = {
  stated: { label: "You wrote this", className: "bg-foreground text-background" },
  database: { label: "From our database", className: "bg-secondary text-secondary-foreground" },
  assumed: {
    label: "Assumed by the AI",
    className: "border border-dashed border-muted-foreground text-muted-foreground",
  },
};
const SEVERITY = {
  critical: "border-destructive bg-destructive text-destructive-foreground",
  high: "border-destructive/50 bg-destructive/10",
  warning: "border-accent bg-accent/40",
  info: "border-border bg-muted",
};

function Section({ title, children, id }) {
  return (
    <section aria-labelledby={id} className="border-t pt-8 first:border-t-0 first:pt-0">
      <h3 id={id} className="font-display text-2xl">
        {title}
      </h3>
      {children}
    </section>
  );
}

function CopyQuestions({ questions }) {
  const [copied, setCopied] = useState(false);
  if (!navigator.clipboard) return null;
  const copy = async () => {
    await navigator.clipboard.writeText(
      questions.map((q, i) => `${i + 1}. ${q.question}`).join("\n"),
    );
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };
  return (
    <button
      type="button"
      onClick={copy}
      className={buttonClass({ variant: "outline", size: "sm", className: "mt-3" })}
    >
      {copied ? "Copied" : "Copy questions"}
    </button>
  );
}

/**
 * Renders an AI analysis (prompt analyze.v3). There is deliberately no "safe" state: the strongest
 * reassurance the UI ever gives is "nothing identified from the information given".
 */
export function AnalysisResult({ result, showFeedback = true }) {
  const lang = result.answerLanguage;
  const nonEnglish = lang !== "en";
  const warnings = result.safetyWarnings ?? [];
  const emergency = warnings.find((w) => w.code === "emergency");
  const otherWarnings = warnings.filter((w) => w.code !== "emergency");
  const dish = result.reference?.dishes?.find((d) => !d.candidate);
  const candidates = result.reference?.dishes?.filter((d) => d.candidate) ?? [];

  return (
    <div
      className="mt-8 space-y-8 rounded-3xl bg-card p-5 text-card-foreground shadow-xl sm:p-8"
      aria-live="polite"
    >
      {emergency && (
        <div
          role="alert"
          className="flex gap-3 rounded-2xl border-2 border-destructive bg-destructive p-5 text-destructive-foreground"
        >
          <AlertIcon className="mt-1 size-6" />
          <div>
            <p className="text-lg font-bold">Possible severe allergic reaction</p>
            <p className="mt-1">{emergency.message}</p>
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-accent px-3 py-1 font-semibold text-accent-foreground">
          <RiskPossibleIcon className="size-3.5" />
          <span>Needs human verification</span>
        </span>
        <span className="rounded-full border px-3 py-1">
          Answer in {result.answerLanguageName ?? lang}
        </span>
        {result.identifiedDish && (
          <span className="rounded-full border px-3 py-1">
            Dish:{" "}
            {dish ? (
              <Link to={`/dishes/${dish.slug}`} className="font-semibold underline">
                {result.identifiedDish}
              </Link>
            ) : (
              <LangText lang={lang}>{result.identifiedDish}</LangText>
            )}
          </span>
        )}
      </div>
      <LangText lang={lang} as="p" className="font-display text-xl leading-snug sm:text-2xl">
        {result.summary}
      </LangText>
      <PersonalWarning personal={result.personal} />

      <Section title="Allergens" id="ai-allergens">
        {result.allergens.length > 0 && (
          <ul className="mt-3 flex flex-wrap gap-2" aria-label="Summary by risk level">
            {LIKELIHOOD.map(({ key }) => {
              const n = result.allergens.filter((a) => a.likelihood === key).length;
              return n ? (
                <li key={key}>
                  <RiskBadge level={key} label={`${RISK[key].label}: ${n}`} size="sm" />
                </li>
              ) : null;
            })}
          </ul>
        )}
        {result.allergens.length === 0 && (
          <p className="mt-2 flex gap-2 rounded-xl border border-l-4 border-l-risk-unknown bg-risk-unknown-bg p-4 text-sm">
            <RiskUnknownIcon className="mt-0.5 text-risk-unknown" />
            No allergens were identified from the information given. This does not mean the food is
            safe: ask about every ingredient, oil and seasoning.
          </p>
        )}
        {LIKELIHOOD.map(({ key, title, hint }) => {
          const items = result.allergens.filter((a) => a.likelihood === key);
          if (!items.length) return null;
          const risk = RISK[key];
          return (
            <div key={key} className="mt-6">
              <h4 className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
                <RiskBadge level={key} size="sm" />
                <span className="font-semibold">{title}</span>
                <span className="text-muted-foreground">· {hint}</span>
              </h4>
              <ul className="mt-3 grid gap-3 sm:grid-cols-2">
                {items.map((a) => (
                  <li
                    key={`${a.allergen ?? "other"}-${a.name}`}
                    className={cn(
                      "rounded-2xl border border-l-4 p-4",
                      risk.tint,
                      a.matchesAvoidList ? "border-risk-high ring-2 ring-risk-high" : risk.edge,
                    )}
                  >
                    <div className="flex flex-wrap items-center gap-2 font-semibold">
                      <risk.Icon className={cn("size-4", risk.ink)} />
                      {a.allergen ? (
                        <Link to={`/allergens/${a.allergen}`} className="hover:underline">
                          <LangText lang={nonEnglish ? lang : undefined}>{a.name}</LangText>
                        </Link>
                      ) : (
                        <LangText lang={nonEnglish ? lang : undefined}>{a.name}</LangText>
                      )}
                      {a.matchesAvoidList && (
                        <span className="rounded-full bg-risk-high px-2 py-0.5 text-[11px] font-bold uppercase tracking-wider text-white">
                          You avoid this
                        </span>
                      )}
                    </div>
                    {a.reason && (
                      <LangText lang={lang} as="p" className="mt-1 text-sm text-muted-foreground">
                        {a.reason}
                      </LangText>
                    )}
                    {a.relatedIngredients?.length > 0 && (
                      <p className="mt-1 text-xs">Linked to: {a.relatedIngredients.join(", ")}</p>
                    )}
                    <p className="mt-2 text-[11px] uppercase tracking-wider text-muted-foreground">
                      {SOURCE_LABELS[a.source]}
                      {a.confidence !== null && a.confidence !== undefined && (
                        <> · AI confidence {Math.round(a.confidence * 100)}%</>
                      )}
                      {(a.adjustedByServer || a.addedByServer) && (
                        <> · checked by our safety rules</>
                      )}
                    </p>
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
        <p className="mt-3 text-xs text-muted-foreground">
          AI confidence is the model&apos;s own estimate, not a medical probability.
        </p>
      </Section>

      <div className="space-y-2">
        {otherWarnings.map((w, i) => (
          <div
            key={`${w.code}-${i}`}
            role={w.severity === "high" ? "alert" : undefined}
            className={cn("flex gap-2 rounded-xl border p-3 text-sm", SEVERITY[w.severity] ?? SEVERITY.info)}
          >
            {w.severity === "info" ? <InfoIcon className="mt-0.5" /> : <RiskPossibleIcon className="mt-0.5" />}
            <LangText lang={w.code === "ai" ? lang : "en"}>{w.message}</LangText>
          </div>
        ))}
      </div>

      {result.detectedIngredients.length > 0 && (
        <Section title="Ingredients" id="ai-ingredients">
          <ul className="mt-3 space-y-2">
            {result.detectedIngredients.map((i) => {
              const basis = BASIS[i.basis] ?? BASIS.assumed;
              return (
                <li
                  key={`${i.name}-${i.term}`}
                  className="flex flex-wrap items-baseline gap-2 text-sm"
                >
                  <span
                    className={cn(
                      "rounded-full px-2 py-0.5 text-[11px] font-semibold",
                      basis.className,
                    )}
                  >
                    {basis.label}
                  </span>
                  {i.matchedIngredient ? (
                    <Link
                      to={`/ingredients/${i.matchedIngredient}`}
                      className="font-semibold underline"
                    >
                      {i.name}
                    </Link>
                  ) : (
                    <b>{i.name}</b>
                  )}
                  {i.term && i.term.toLowerCase() !== i.name.toLowerCase() && (
                    <span className="text-muted-foreground">(&ldquo;{i.term}&rdquo;)</span>
                  )}
                  {i.note && (
                    <LangText lang={lang} className="text-muted-foreground">
                      {i.note}
                    </LangText>
                  )}
                </li>
              );
            })}
          </ul>
          <p className="mt-2 text-xs text-muted-foreground">
            &ldquo;Assumed&rdquo; ingredients are common in this kind of dish but were not in your
            text or our database. Ask whether they were used.
          </p>
        </Section>
      )}

      {result.uncertainIngredients.length > 0 && (
        <Section title="Unclear or unknown terms" id="ai-uncertain">
          <ul className="mt-3 space-y-2 text-sm">
            {result.uncertainIngredients.map((u) => (
              <li key={u.term} className="flex gap-2 rounded-xl border border-l-4 border-l-risk-unknown bg-risk-unknown-bg p-3">
                <RiskUnknownIcon className="mt-0.5 text-risk-unknown" />
                <span>
                  <span className="sr-only">Unknown: </span>
                  <b>{u.term}</b> — <LangText lang={lang}>{u.reason}</LangText>
                </span>
              </li>
            ))}
          </ul>
        </Section>
      )}

      {result.ingredientExplanations.length > 0 && (
        <Section title="What the local names mean" id="ai-explanations">
          <ul className="mt-3 grid gap-3 sm:grid-cols-2">
            {result.ingredientExplanations.map((e) => (
              <li key={e.term} className="rounded-2xl border bg-background/60 p-4">
                <div className="font-semibold">
                  {e.term}{" "}
                  {e.language && (
                    <span className="text-xs font-normal text-muted-foreground">
                      · {e.language}
                    </span>
                  )}
                </div>
                <LangText lang={lang} as="p" className="mt-1 text-sm">
                  {e.meaning}
                </LangText>
                {e.allergenNote && (
                  <LangText lang={lang} as="p" className="mt-1 text-xs text-muted-foreground">
                    {e.allergenNote}
                  </LangText>
                )}
              </li>
            ))}
          </ul>
          <p className="mt-2 text-xs text-muted-foreground">
            AI-generated explanations, not reviewed by a language reviewer. They may be wrong: confirm local names with a
            native speaker or the cook.
          </p>
        </Section>
      )}

      {(result.recipeVariations.length > 0 || result.possibleSubstitutions.length > 0) && (
        <Section title="Recipes vary" id="ai-variations">
          {result.recipeVariations.length > 0 && (
            <ul className="mt-3 list-disc space-y-1 pl-5 text-sm">
              {result.recipeVariations.map((v, i) => (
                <li key={i}>
                  <LangText lang={lang}>{v.variation}</LangText>
                  {v.allergenImpact && (
                    <LangText lang={lang} className="text-muted-foreground">
                      {" "}
                      — {v.allergenImpact}
                    </LangText>
                  )}
                </li>
              ))}
            </ul>
          )}
          {result.possibleSubstitutions.length > 0 && (
            <>
              <h4 className="mt-4 text-sm font-semibold">Possible substitutions</h4>
              <ul className="mt-1 list-disc space-y-1 pl-5 text-sm">
                {result.possibleSubstitutions.map((s, i) => (
                  <li key={i}>
                    {s.ingredient} → {s.substitute}
                    {s.allergenImpact && (
                      <LangText lang={lang} className="text-muted-foreground">
                        {" "}
                        — {s.allergenImpact}
                      </LangText>
                    )}
                  </li>
                ))}
              </ul>
            </>
          )}
        </Section>
      )}

      {result.crossContaminationRisks.length > 0 && (
        <Section title="Cross-contamination" id="ai-cross">
          <ul className="mt-3 list-disc space-y-1 pl-5 text-sm">
            {result.crossContaminationRisks.map((c, i) => (
              <li key={i}>
                <b>
                  <LangText lang={lang}>{c.risk}</LangText>
                </b>
                {c.explanation && <LangText lang={lang}> — {c.explanation}</LangText>}
              </li>
            ))}
          </ul>
        </Section>
      )}

      {result.questionsForVendor.length > 0 && (
        <Section title="Ask the cook or vendor" id="ai-questions">
          <ol className="mt-3 space-y-2">
            {result.questionsForVendor.map((q, i) => (
              <li key={i} className="flex gap-3 rounded-xl bg-muted/70 p-3">
                <span aria-hidden="true" className="flex size-6 shrink-0 items-center justify-center rounded-full bg-secondary text-xs font-bold text-secondary-foreground">{i + 1}</span>
                <span>
                <LangText lang={lang}>{q.question}</LangText>
                {nonEnglish && q.english && q.english !== q.question && (
                  <span className="block text-sm text-muted-foreground">{q.english}</span>
                )}
                </span>
              </li>
            ))}
          </ol>
          <CopyQuestions questions={result.questionsForVendor} />
        </Section>
      )}

      {result.languagePhrases?.length > 0 && (
        <Section title="Phrases from our language hub" id="ai-hub-phrases">
          <p className="mt-1 text-sm text-muted-foreground">
            Written by people, not by this AI answer. Each shows whether a language reviewer has checked it.
          </p>
          <ul className="mt-3 grid gap-3 sm:grid-cols-2">
            {result.languagePhrases.map((p) => (
              <li key={p.key} className="rounded-2xl border bg-background/60 p-4">
                <LangText lang={lang} as="p" className="font-display text-xl">
                  {p.text}
                </LangText>
                <p lang="en" className="mt-1 text-sm text-muted-foreground">
                  {p.english}
                </p>
                <TranslationStatus translation={p} className="mt-2" />
              </li>
            ))}
          </ul>
          <Link to={`/languages/${lang}`} className="mt-2 inline-block text-sm font-semibold text-primary-ink underline">
            More phrases in the language hub
          </Link>
        </Section>
      )}

      {(dish || candidates.length > 0 || result.reference?.ingredients?.length > 0) && (
        <Section title="Checked against our database" id="ai-reference">
          <ul className="mt-3 flex flex-wrap gap-2 text-sm">
            {result.reference.dishes.map((d) => (
              <li key={d.slug}>
                <Link
                  to={`/dishes/${d.slug}`}
                  className="inline-block rounded-full border px-3 py-1 hover:border-foreground"
                >
                  {d.name}
                  {d.candidate && <span className="text-muted-foreground"> · possible match</span>}
                </Link>
              </li>
            ))}
            {result.reference.ingredients.map((i) => (
              <li key={i.slug}>
                <Link
                  to={`/ingredients/${i.slug}`}
                  className="inline-block rounded-full border px-3 py-1 hover:border-foreground"
                >
                  {i.name}
                </Link>
              </li>
            ))}
          </ul>
        </Section>
      )}

      <p className="border-t pt-4 text-xs text-muted-foreground">
        {result.disclaimer}
        {result.meta?.model && (
          <>
            {" "}
            Answered by {result.meta.model}
            {result.meta.generatedAt && (
              <> on {new Date(result.meta.generatedAt).toLocaleString()}</>
            )}
            .
          </>
        )}
      </p>

      {showFeedback && <FeedbackForm result={result} />}
    </div>
  );
}
