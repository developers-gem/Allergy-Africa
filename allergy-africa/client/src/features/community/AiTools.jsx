import { buttonClass } from "@/components/common/button.js";
import { useMutation } from "@tanstack/react-query";
import { useId, useState } from "react";
import { Link } from "react-router";
import { communityApi } from "@/api/services.js";
import { inputClass } from "@/components/form/Field.jsx";
import { LangText } from "@/components/common/LangText.jsx";
import { Notice } from "@/components/common/Notice.jsx";
import { useAuth } from "@/context/AuthContext.jsx";
import { useAiStatus } from "@/hooks/queries.js";
import { useDiscussionMutation } from "./hooks.js";
import { AiLabel, PostBody } from "./PostParts.jsx";

const btn = "rounded-full border border-secondary px-4 py-1.5 text-sm font-semibold text-secondary disabled:opacity-50";

/**
 * Explains a food word: matches in our database (always), plus an AI explanation for signed-in
 * users when AI is available. Unverified database entries are marked.
 */
export function TermExplainer({ language }) {
  const id = useId();
  const { isAuthenticated } = useAuth();
  const [term, setTerm] = useState("");
  const explain = useMutation({ mutationFn: () => communityApi.explain({ term, language }) });
  const r = explain.data;
  return (
    <section aria-labelledby={`${id}-h`} className="rounded-2xl border p-4">
      <h2 id={`${id}-h`} className="font-semibold">What does this food word mean?</h2>
      <form className="mt-2 flex gap-2" onSubmit={(e) => { e.preventDefault(); if (term.trim().length >= 2) explain.mutate(); }}>
        <label htmlFor={id} className="sr-only">Food word or phrase</label>
        <input id={id} className={inputClass} value={term} maxLength={100} placeholder="e.g. iru, kuli-kuli" onChange={(e) => setTerm(e.target.value)} />
        <button className={buttonClass({ variant: "secondary" })} disabled={explain.isPending || term.trim().length < 2}>
          {explain.isPending ? "…" : "Explain"}
        </button>
      </form>
      {explain.error && <p role="alert" className="mt-2 text-sm text-destructive">{explain.error.message}</p>}
      {r && (
        <div className="mt-3 space-y-3 text-sm" aria-live="polite">
          {r.database.ingredients.length + r.database.dishes.filter((d) => !d.candidate).length === 0 ? (
            <p className="text-muted-foreground">Not in our food database yet.</p>
          ) : (
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">In our food database</p>
              <ul className="mt-1 space-y-1">
                {r.database.ingredients.map((i) => (
                  <li key={i.slug}>
                    <Link className="font-semibold underline" to={`/ingredients/${i.slug}`}>{i.name}</Link>
                    {i.termLanguage && <span className="text-muted-foreground"> (&ldquo;{i.matchedTerm}&rdquo;)</span>}
                    {i.allergens.length > 0 && <span>: {i.allergens.map((a) => `${a.slug} (${a.relation.replace("_", " ")})`).join(", ")}</span>}
                    {i.reviewStatus !== "verified" && <span className="text-xs text-muted-foreground"> · not yet expert-reviewed</span>}
                  </li>
                ))}
                {r.database.dishes.filter((d) => !d.candidate).map((d) => (
                  <li key={d.slug}>
                    <Link className="font-semibold underline" to={`/dishes/${d.slug}`}>{d.name}</Link>
                    {d.allergens.length > 0 && <span>: usually {d.allergens.map((a) => a.name).join(", ")}</span>}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {r.ai && (
            <div className="rounded-xl border-2 border-accent p-3">
              <AiLabel />
              <LangText lang={r.ai.language.code} as="p" className="mt-2 whitespace-pre-line">{r.ai.text}</LangText>
              <p className="mt-2 text-xs text-muted-foreground">{r.ai.disclaimer}</p>
            </div>
          )}
          {r.aiError && <p className="text-xs text-muted-foreground">AI explanation unavailable: {r.aiError.message}</p>}
          {!r.ai && !r.aiError && r.aiAvailable && !isAuthenticated && <p className="text-xs text-muted-foreground">Sign in for an AI explanation.</p>}
        </div>
      )}
    </section>
  );
}

/** Generates an AI answer, shows it clearly labelled, and lets the person share it in the discussion. */
export function AiSuggestion({ question }) {
  const status = useAiStatus();
  const [shared, setShared] = useState(false);
  const suggest = useMutation({ mutationFn: () => communityApi.aiSuggestion(question.id) });
  const share = useDiscussionMutation(question.id, () => communityApi.shareSuggestion(question.id, suggest.data.id), { onSuccess: () => setShared(true) });
  if (status.data?.configured !== true) return null;
  const s = suggest.data;
  return (
    <section aria-label="AI answer" className="mt-6">
      {!s && (
        <button type="button" className={btn} onClick={() => suggest.mutate()} disabled={suggest.isPending}>
          {suggest.isPending ? "Generating…" : `Suggest an AI answer in ${question.language.name}`}
        </button>
      )}
      {suggest.error && <p role="alert" className="mt-2 text-sm text-destructive">{suggest.error.message}</p>}
      {s && (
        <div className="rounded-2xl border-2 border-accent p-4">
          <div className="flex flex-wrap items-center gap-2">
            <AiLabel>AI-generated · not medical advice</AiLabel>
            <span className="text-xs text-muted-foreground">{s.language.name}{s.model ? ` · ${s.model}` : ""}</span>
          </div>
          <PostBody className="mt-3" text={s.text} flags={s.screening} lang={s.language.code} />
          {s.references.length > 0 && (
            <p className="mt-2 text-xs text-muted-foreground">
              Checked against our database:{" "}
              {s.references.map((r, i) => (
                <span key={`${r.type}-${r.slug}`}>
                  {i > 0 && ", "}
                  <Link className="underline" to={`/${r.type === "dish" ? "dishes" : "ingredients"}/${r.slug}`}>{r.name}</Link>
                </span>
              ))}
            </p>
          )}
          <p className="mt-2 text-xs text-muted-foreground">
            {s.notice}
            {s.language.code !== "en" && ` This ${s.language.name} text has not been checked by a language reviewer.`}
            {s.requestedLanguage !== s.language.code && " AI answers aren't available in the question's language, so it is in English."}
            {s.safetyClaimsRemoved > 0 && " A sentence suggesting a food is safe was removed."}
          </p>
          {shared ? (
            <p role="status" className="mt-3 text-sm font-semibold">Shared in the discussion, labelled as AI-generated.</p>
          ) : s.canShare ? (
            <div className="mt-3">
              <button type="button" className={btn} onClick={() => share.mutate()} disabled={share.isPending}>Share in the discussion (labelled AI-generated)</button>
              {share.error && <p role="alert" className="mt-2 text-sm text-destructive">{share.error.message}</p>}
            </div>
          ) : (
            <p className="mt-3 text-xs text-muted-foreground">Only you can see this. {question.hasAiAnswer ? "This discussion already has an AI-generated answer." : ""}</p>
          )}
        </div>
      )}
    </section>
  );
}

/** "Translate" link for a post; the translation is labelled as AI and may contain mistakes. */
export function TranslateButton({ targetType, id, defaultLanguage, languages }) {
  const status = useAiStatus();
  const { isAuthenticated } = useAuth();
  const [language, setLanguage] = useState(defaultLanguage ?? "en");
  const [open, setOpen] = useState(false);
  const selectId = useId();
  const translate = useMutation({ mutationFn: () => communityApi.translate({ targetType, id, language }) });
  if (!isAuthenticated || status.data?.configured !== true) return null;
  if (!open)
    return (
      <button type="button" className="text-xs font-semibold text-secondary" onClick={() => setOpen(true)}>
        Translate
      </button>
    );
  const t = translate.data;
  return (
    <div className="mt-2 w-full rounded-xl border bg-muted/50 p-3 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <label htmlFor={selectId} className="text-xs font-semibold">Translate into</label>
        <select id={selectId} className="rounded border bg-background px-2 py-1 text-sm" value={language} onChange={(e) => setLanguage(e.target.value)}>
          {languages.map((l) => <option key={l.code} value={l.code}>{l.name}</option>)}
        </select>
        <button type="button" className="text-xs font-semibold text-primary-ink" onClick={() => translate.mutate()} disabled={translate.isPending}>
          {translate.isPending ? "Translating…" : "Go"}
        </button>
        <button type="button" className="text-xs" onClick={() => setOpen(false)}>Close</button>
      </div>
      {translate.error && <p role="alert" className="mt-2 text-xs text-destructive">{translate.error.message}</p>}
      {t && (
        <div className="mt-2">
          <AiLabel>AI translation</AiLabel>
          {t.title && <LangText lang={t.language.code} as="p" className="mt-2 font-semibold">{t.title}</LangText>}
          {t.body && <LangText lang={t.language.code} as="p" className="mt-1 whitespace-pre-line">{t.body}</LangText>}
          <p className="mt-1 text-xs text-muted-foreground">{t.notice}</p>
        </div>
      )}
    </div>
  );
}

/**
 * "Check before posting": the automatic screening (always) and an AI review (when available) of a
 * draft, so the writer can fix uncertain or unsafe claims before a moderator has to.
 */
export function ClaimCheck({ text }) {
  const status = useAiStatus();
  const { isAuthenticated } = useAuth();
  const aiOn = isAuthenticated && status.data?.configured === true;
  const check = useMutation({ mutationFn: () => (aiOn ? communityApi.review(text) : communityApi.screen(text).then((s) => ({ screening: s.flags, ai: null }))) });
  const r = check.data;
  const flags = r?.screening ?? [];
  return (
    <div className="space-y-2">
      <button type="button" className={btn} disabled={check.isPending || text.trim().length < 5} onClick={() => check.mutate()}>
        {check.isPending ? "Checking…" : aiOn ? "Check for uncertain safety claims (with AI)" : "Check for uncertain safety claims"}
      </button>
      {check.error && <p role="alert" className="text-sm text-destructive">{check.error.message}</p>}
      {r && (
        <div aria-live="polite" className="space-y-2">
          {flags.length === 0 && !r.ai?.claims.length ? (
            <Notice>No claims were highlighted. That doesn&apos;t make the information correct: say what a dish contains and remind readers to ask the cook.</Notice>
          ) : (
            <Notice tone="warning">
              <p className="font-semibold">Please review these sentences:</p>
              <ul className="mt-1 list-disc space-y-1 pl-5">
                {flags.map((f) => (
                  <li key={`${f.kind}-${f.excerpt}`}>
                    &ldquo;{f.excerpt}&rdquo; — {f.message}
                    {["safety_claim", "dangerous_myth", "links"].includes(f.kind) && " A moderator will check the post before it appears."}
                  </li>
                ))}
                {r.ai?.claims.map((c) => (
                  <li key={`ai-${c.excerpt}`}>
                    <AiLabel /> &ldquo;{c.excerpt}&rdquo; — {c.concern} {c.suggestion && <em>Suggestion: {c.suggestion}</em>}
                  </li>
                ))}
              </ul>
            </Notice>
          )}
          {r.ai && <p className="text-xs text-muted-foreground">{r.ai.disclaimer}</p>}
          {r.aiError && <p className="text-xs text-muted-foreground">AI review unavailable: {r.aiError.message}</p>}
        </div>
      )}
    </div>
  );
}
