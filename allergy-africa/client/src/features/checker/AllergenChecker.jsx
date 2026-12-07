import { useMutation } from "@tanstack/react-query";
import { useEffect, useId, useRef, useState } from "react";
import { aiApi } from "@/api/services.js";
import { AllergenFilter } from "@/components/common/AllergenFilter.jsx";
import { buttonClass } from "@/components/common/button.js";
import { ErrorState } from "@/components/common/ErrorState.jsx";
import { AlertIcon, CheckIcon } from "@/components/common/icons.jsx";
import { inputClass } from "@/components/form/Field.jsx";
import { LoadingState } from "@/components/common/LoadingState.jsx";
import { Notice } from "@/components/common/Notice.jsx";
import { Link } from "react-router";
import { useAuth } from "@/context/AuthContext.jsx";
import { useAiStatus, useLanguages } from "@/hooks/queries.js";
import { useAvoidList } from "@/hooks/useAvoidList.js";
import { usePreferredLanguage } from "@/hooks/usePreferredLanguage.js";
import { cn } from "@/lib/utils.js";
import { AnalysisResult } from "./AnalysisResult.jsx";
import { MODES } from "./labels.js";
import { LanguageRadioGroup } from "./LanguageRadioGroup.jsx";

/** Step number beside a form heading. */
const Step = ({ n }) => (
  <span aria-hidden="true" className="flex size-6 items-center justify-center rounded-full bg-secondary text-xs font-bold text-secondary-foreground">
    {n}
  </span>
);

const STAGES = [
  [0, "Checking our dish and ingredient database…"],
  [2, "Asking the AI…"],
  [8, "Still working: detailed answers can take up to a minute."],
];

function useElapsed(running) {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    if (!running) return undefined;
    const started = Date.now();
    const timer = setInterval(() => setSeconds(Math.floor((Date.now() - started) / 1000)), 500);
    return () => {
      clearInterval(timer);
      setSeconds(0);
    };
  }, [running]);
  return seconds;
}

function useCountdown(seconds) {
  const [left, setLeft] = useState(0);
  useEffect(() => {
    if (!seconds) return undefined;
    setLeft(seconds);
    const timer = setInterval(
      () => setLeft((n) => (n <= 1 ? (clearInterval(timer), 0) : n - 1)),
      1000,
    );
    return () => clearInterval(timer);
  }, [seconds]);
  return left;
}

function errorTitle(error) {
  switch (error.code) {
    case "AI_RATE_LIMITED":
      return "Too many checks right now";
    case "AI_TIMEOUT":
      return "The AI took too long";
    case "AI_BUDGET_EXCEEDED":
    case "AI_QUOTA_EXCEEDED":
    case "AI_UNAVAILABLE":
      return "The AI checker is unavailable";
    case "VALIDATION_ERROR":
      return "Please check what you entered";
    default:
      return "The check didn't complete";
  }
}

/**
 * AI allergen checker: dish names, homemade meals, ingredient lists and local-language names,
 * answered in the chosen language. Backed by POST /ai/analyze; there are no canned answers.
 */
export function AllergenChecker({ initialText = "", initialMode = "meal_description", initialLanguage }) {
  const ids = { text: useId(), inputLanguage: useId(), save: useId(), privacy: useId() };
  const [mode, setMode] = useState(MODES[initialMode] ? initialMode : "meal_description");
  const [text, setText] = useState(initialText);
  // Defaults follow the language chosen in the language hub (or ?lang=), until the user picks one here.
  const preferred = usePreferredLanguage();
  const wanted = initialLanguage ?? preferred.code;
  const [answerChoice, setAnswerLanguage] = useState(null);
  const [inputChoice, setInputLanguage] = useState(null);
  const [save, setSave] = useState(true);
  const [useProfile, setUseProfile] = useState(true);
  const { avoid, toggle } = useAvoidList();
  const { user } = useAuth();
  const status = useAiStatus();
  const answerLanguages = useLanguages("aiAnswers");
  const allLanguages = useLanguages();
  const aiCodes = (answerLanguages.data ?? []).map((l) => l.code);
  const answerLanguage = answerChoice ?? (aiCodes.includes(wanted) ? wanted : "en");
  const wantedName = (allLanguages.data ?? []).find((l) => l.code === wanted)?.name;
  const noAiAnswersFor = !answerChoice && answerLanguages.data && wanted !== "en" && !aiCodes.includes(wanted) ? (wantedName ?? wanted) : null;
  const inputLanguage = inputChoice ?? ((allLanguages.data ?? []).some((l) => l.code === wanted) && wanted !== "en" ? wanted : "auto");
  const abort = useRef(null);
  const lastPayload = useRef(null);
  const resultRef = useRef(null);

  const analyze = useMutation({
    mutationFn: (payload) => {
      abort.current = new AbortController();
      return aiApi.analyze(payload, { signal: abort.current.signal });
    },
    onSuccess: () => requestAnimationFrame(() => resultRef.current?.focus()),
  });
  const elapsed = useElapsed(analyze.isPending);
  const retryIn = useCountdown(
    analyze.error?.code === "AI_RATE_LIMITED" ? analyze.error.retryAfter : 0,
  );

  const notConfigured = status.data?.configured === false;
  const config = MODES[mode];
  const canSubmit =
    text.trim().length >= 3 && !analyze.isPending && !notConfigured && retryIn === 0;

  const run = (payload) => {
    lastPayload.current = payload;
    analyze.mutate(payload);
  };
  const submit = (e) => {
    e.preventDefault();
    if (!canSubmit) return;
    run({
      mode,
      text: text.trim(),
      answerLanguage,
      inputLanguage: mode === "local_language" ? inputLanguage : "auto",
      avoid,
      saveToHistory: save,
      ...(user ? { useProfile } : {}),
    });
  };
  const stage = [...STAGES].reverse().find(([after]) => elapsed >= after)[1];
  const cancelled = analyze.error?.code === "CANCELLED";

  return (
    <section
      id="ask"
      aria-labelledby="ask-heading"
      className="scroll-mt-4 bg-secondary text-secondary-foreground"
    >
      <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6 sm:py-16">
        <form onSubmit={submit} aria-labelledby="ask-heading">
          <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-end">
            <div>
              <h2 id="ask-heading" className="font-display text-3xl sm:text-4xl">
                Ask about any dish
              </h2>
              <p className="mt-2 max-w-2xl opacity-90">
                Enter a dish, describe a meal, paste an ingredient list, or use local names. We check
                our database first, then the AI explains likely allergens, hidden ingredients and what
                to ask. It never tells you a food is safe.
              </p>
            </div>
            <p className="flex gap-2 rounded-xl bg-destructive px-4 py-3 text-sm text-destructive-foreground shadow-sm">
              <AlertIcon className="mt-0.5 size-5" />
              <span>
                <b>Having a reaction now?</b> Use your adrenaline auto-injector if you have one and call
                emergency services. Don&apos;t wait for this tool.
              </span>
            </p>
          </div>

          <div className="mt-8 rounded-3xl bg-card p-5 text-card-foreground shadow-xl sm:p-8">
          <fieldset>
            <legend className="flex items-center gap-2 text-sm font-semibold"><Step n={1} /><span>What are you checking?</span></legend>
            <div className="mt-3 flex flex-wrap gap-2">
              {Object.entries(MODES).map(([key, m]) => (
                <label
                  key={key}
                  className={cn(
                    "inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-full border px-4 text-sm font-medium transition has-focus-visible:ring-3 has-focus-visible:ring-primary has-focus-visible:ring-offset-2",
                    mode === key
                      ? "border-foreground bg-foreground text-background"
                      : "border-foreground/20 bg-card hover:border-foreground",
                  )}
                >
                  <input
                    type="radio"
                    name="checker-mode"
                    value={key}
                    checked={mode === key}
                    onChange={() => setMode(key)}
                    className="sr-only"
                  />
                  {mode === key && <CheckIcon className="size-3.5" />}
                  {m.label}
                </label>
              ))}
            </div>
          </fieldset>

          <div className="mt-6 flex items-center gap-2">
            <Step n={2} />
            <label htmlFor={ids.text} className="text-sm font-semibold">
              {config.prompt}
            </label>
          </div>
          <textarea
            id={ids.text}
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={config.rows}
            maxLength={4000}
            placeholder={config.placeholder}
            aria-describedby={ids.privacy}
            className="mt-2 w-full rounded-2xl border border-foreground/25 bg-background p-4 text-base outline-none transition focus:border-primary focus:ring-4 focus:ring-primary/20 sm:p-5"
          />
          <p id={ids.privacy} className="mt-2 text-xs text-muted-foreground">
            What you type is sent to our AI provider to be analysed. It is stored with the answer only if you tick the box below. Don&apos;t include names, contact
            details or other personal information. <Link to="/privacy" className="underline underline-offset-2">Privacy notice</Link>
          </p>
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-muted-foreground">Try:</span>
              {config.examples.map((ex) => (
                <button
                  key={ex}
                  type="button"
                  onClick={() => setText(ex)}
                  className="min-h-8 rounded-full border border-dashed border-foreground/30 px-3 hover:border-foreground hover:bg-muted"
                >
                  {ex}
                </button>
              ))}
            </div>
            <span className="text-muted-foreground">{text.length}/4000</span>
          </div>

          {mode === "local_language" && (
            <div className="mt-4 max-w-xs">
              <label htmlFor={ids.inputLanguage} className="text-sm font-semibold">
                Language you wrote in
              </label>
              <select
                id={ids.inputLanguage}
                value={inputLanguage}
                onChange={(e) => setInputLanguage(e.target.value)}
                className={cn(inputClass, "mt-1")}
              >
                <option value="auto">Not sure / mixed</option>
                {(allLanguages.data ?? []).map((l) => (
                  <option key={l.code} value={l.code}>
                    {l.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          <h3 className="mt-6 flex items-center gap-2 text-sm font-semibold"><Step n={3} />Options</h3>
          <div className="mt-3 space-y-4 rounded-2xl bg-muted/60 p-4">
          <div>
            {answerLanguages.isLoading && (
              <LoadingState variant="spinner" label="Loading languages…" />
            )}
            {answerLanguages.error && (
              <p className="text-sm">
                Couldn&apos;t load answer languages; answers will be in English.
              </p>
            )}
            {answerLanguages.data && (
              <LanguageRadioGroup
                languages={answerLanguages.data}
                value={answerLanguage}
                onChange={setAnswerLanguage}
              />
            )}
            {noAiAnswersFor && (
              <p className="mt-2 text-xs text-muted-foreground">
                AI answers aren&apos;t available in {noAiAnswersFor} yet, so the answer will be in English. Our language hub has
                {" "}
                {noAiAnswersFor} allergy phrases you can show the cook.
              </p>
            )}
            {answerLanguage !== "en" && (
              <p className="mt-2 text-xs text-muted-foreground">
                AI translations may need checking by a native speaker. Questions for the cook also
                come with an English version.
              </p>
            )}
          </div>

          <div>
            <AllergenFilter
              selected={avoid}
              onToggle={toggle}
              label="I avoid (highlighted in the answer):"
            />
          </div>

          {user && (
            <label className="flex items-start gap-2 text-sm">
              <input type="checkbox" checked={useProfile} onChange={(e) => setUseProfile(e.target.checked)} className="mt-1 size-4 accent-[var(--primary)]" />
              <span>
                Compare the answer with my allergy profile
                <span className="block text-xs text-muted-foreground">
                  {user.allergenProfile.length
                    ? "Your profile is checked on our server and is never sent to the AI model."
                    : "Your allergy profile is empty. "}
                  {!user.allergenProfile.length && (
                    <Link to="/account/allergies" className="font-semibold underline">Add allergies to your profile</Link>
                  )}
                </span>
              </span>
            </label>
          )}

          <label htmlFor={ids.save} className="flex items-start gap-2 text-sm">
            <input
              id={ids.save}
              type="checkbox"
              checked={save}
              onChange={(e) => setSave(e.target.checked)}
              className="mt-1 size-4 accent-[var(--primary)]"
            />
            <span>
              {user
                ? "Save this check to my history"
                : `Keep this check for ${status.data?.guestHistoryDays ?? 30} days so I can rate it`}
              <span className="block text-xs text-muted-foreground">
                Saved checks help our reviewers improve the answers.
                {user ? " You can delete them any time." : ""}
              </span>
            </span>
          </label>
          </div>

          {notConfigured && (
            <Notice tone="warning" className="mt-5">
              {status.data?.disabled
                ? "The AI checker is switched off at the moment. You can still browse the dish directory and ask the community."
                : "The AI checker isn't configured on this server yet. An administrator needs to set the AI gateway settings. You can still browse the dish directory."}
            </Notice>
          )}
          <div className="mt-5 flex flex-wrap items-center gap-3">
            <button type="submit" disabled={!canSubmit} className={buttonClass({ size: "lg", className: "w-full sm:w-auto" })}>
              {analyze.isPending
                ? "Checking…"
                : retryIn
                  ? `Try again in ${retryIn}s`
                  : "Check allergens"}
            </button>
            {analyze.isPending && (
              <button
                type="button"
                onClick={() => abort.current?.abort()}
                className={buttonClass({ variant: "outline" })}
              >
                Cancel
              </button>
            )}
          </div>
          <div aria-live="polite">
            {analyze.isPending && (
              <LoadingState
                variant="spinner"
                className="mt-4"
                label={`${stage} (${elapsed}s)`}
              />
            )}
            {cancelled && <p className="mt-4 text-sm">Check cancelled.</p>}
          </div>
          </div>
        </form>
        {analyze.error && !cancelled && (
          <ErrorState
            className="mt-4 bg-card text-card-foreground"
            error={
              analyze.error.code === "VALIDATION_ERROR"
                ? {
                    ...analyze.error,
                    message: analyze.error.details?.[0]?.message ?? analyze.error.message,
                  }
                : analyze.error
            }
            title={errorTitle(analyze.error)}
            onRetry={
              analyze.error.code === "VALIDATION_ERROR" || retryIn > 0 || !lastPayload.current
                ? undefined
                : () => run(lastPayload.current)
            }
          />
        )}
        {analyze.data && !analyze.isPending && (
          <div ref={resultRef} tabIndex={-1} className="outline-none">
            <h3 className="sr-only">Result</h3>
            <AnalysisResult result={analyze.data} />
          </div>
        )}
      </div>
    </section>
  );
}
