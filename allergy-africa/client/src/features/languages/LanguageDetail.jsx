import { buttonClass } from "@/components/common/button.js";
import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { ErrorState } from "@/components/common/ErrorState.jsx";
import { LangText } from "@/components/common/LangText.jsx";
import { LoadingState } from "@/components/common/LoadingState.jsx";
import { useAuth } from "@/context/AuthContext.jsx";
import { useLanguage } from "@/hooks/queries.js";
import { usePreferredLanguage } from "@/hooks/usePreferredLanguage.js";
import { cn } from "@/lib/utils.js";
import { CATEGORY_LABELS } from "./labels.js";
import { LanguageDishes } from "./LanguageDishes.jsx";
import { LanguageIngredients } from "./LanguageIngredients.jsx";
import { PhraseCard } from "./PhraseCard.jsx";
import { ShowToCook } from "./ShowToCook.jsx";
import { TranslationDisclaimer } from "./TranslationStatus.jsx";
import { useCopy } from "./useCopy.js";

const TABS = [
  ["phrases", "Allergy phrases"],
  ["ingredients", "Ingredients"],
  ["dishes", "Dishes"],
  ["about", "Dialects and regions"],
];

export function LanguageDetail({ code, regionName }) {
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const tab = TABS.some(([k]) => k === params.get("tab")) ? params.get("tab") : "phrases";
  const dialect = params.get("dialect") || undefined;
  const detail = useLanguage(code, { dialect });
  const { copiedId, copyFailed, copy } = useCopy();
  const [showing, setShowing] = useState(null);
  const preferred = usePreferredLanguage();
  const { user } = useAuth();
  const [saveError, setSaveError] = useState(null);
  const set = (changes) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(changes)) (v ? next.set(k, v) : next.delete(k));
    setParams(next, { replace: true });
  };

  if (detail.isLoading) return <LoadingState label="Loading language…" />;
  if (detail.error)
    return (
      <ErrorState
        error={detail.error}
        title={detail.error.status === 404 ? "Language or dialect not found" : "Couldn't load this language"}
        onRetry={detail.error.status === 404 ? () => navigate("/languages") : detail.refetch}
      />
    );
  const lang = detail.data;
  const isPreferred = preferred.code === lang.code;
  const choose = async () => {
    setSaveError(null);
    try {
      await preferred.choose(lang.code, { save: Boolean(user) });
    } catch (err) {
      setSaveError(err.message);
    }
  };
  const groups = Object.keys(CATEGORY_LABELS).map((c) => [c, lang.phrases.filter((p) => p.category === c)]).filter(([, list]) => list.length);

  return (
    <article aria-labelledby="language-heading">
      <title>{`${lang.name} — Language hub — AllergyAfrica`}</title>
      <div className="text-xs uppercase tracking-widest text-secondary">{lang.family}</div>
      <h2 id="language-heading" className="mt-1 font-display text-4xl">
        {lang.name}{" "}
        <LangText lang={lang.code} dir={lang.direction} className="text-2xl text-muted-foreground">
          {lang.nativeName}
        </LangText>
      </h2>
      <p className="mt-1 text-sm text-muted-foreground">
        Spoken in {lang.areas || lang.regions.map(regionName).join(", ")}
        {lang.regions.length > 0 && ` (${lang.regions.map(regionName).join(", ")})`}
      </p>

      <div className="mt-4 flex flex-wrap items-center gap-2 text-sm">
        {isPreferred ? (
          <span className="rounded-full bg-secondary/15 px-3 py-1.5 font-semibold text-secondary">Your language on Allergy Africa</span>
        ) : (
          <button type="button" onClick={choose} className={buttonClass()}>
            Use {lang.name} on Allergy Africa
          </button>
        )}
        {lang.flags.aiAnswers && (
          <Link to={`/checker?lang=${lang.code}`} className={buttonClass({ variant: "outline" })}>
            Check a dish with answers in {lang.name}
          </Link>
        )}
        <Link to={`/community?language=${lang.code}`} className={buttonClass({ variant: "outline" })}>
          Community questions in {lang.name}
        </Link>
      </div>
      {saveError && <p className="mt-2 text-sm text-destructive">Saved on this device, but not to your profile: {saveError}</p>}
      {isPreferred && <p className="mt-2 text-xs text-muted-foreground">The AI checker answers in {lang.flags.aiAnswers ? lang.name : "English (AI answers are not available in this language yet)"}, and new community questions default to {lang.name}.</p>}

      {lang.dialects.length > 0 && (
        <label className="mt-6 flex flex-wrap items-center gap-2 text-sm">
          <span className="font-semibold">Dialect</span>
          <select value={dialect ?? ""} onChange={(e) => set({ dialect: e.target.value })} className="rounded-full border bg-card px-4 py-1.5">
            <option value="">All (general versions first)</option>
            {lang.dialects.map((d) => (
              <option key={d.slug} value={d.slug}>
                {d.name}
              </option>
            ))}
          </select>
        </label>
      )}

      <div role="tablist" aria-label={`${lang.name} sections`} className="mt-6 flex flex-wrap gap-1 border-b">
        {TABS.map(([key, label]) => (
          <button
            key={key}
            role="tab"
            type="button"
            aria-selected={tab === key}
            onClick={() => set({ tab: key === "phrases" ? "" : key })}
            className={cn("-mb-px border-b-2 px-4 py-2 text-sm font-semibold", tab === key ? "border-primary text-foreground" : "border-transparent text-muted-foreground hover:text-foreground")}
          >
            {label}
            {key === "phrases" && ` (${lang.counts.phrasesTranslated}/${lang.counts.phrases})`}
            {key === "ingredients" && ` (${lang.counts.ingredients})`}
            {key === "dishes" && ` (${lang.counts.dishes})`}
          </button>
        ))}
      </div>

      <div role="tabpanel" className="mt-6">
        {tab !== "about" && <TranslationDisclaimer className="mb-6" />}
        {tab === "phrases" &&
          groups.map(([category, list]) => (
            <section key={category} aria-labelledby={`cat-${category}`} className="mb-8">
              <h3 id={`cat-${category}`} className="font-display text-2xl">
                {CATEGORY_LABELS[category]}
              </h3>
              {category === "emergency" && <p className="mt-1 text-sm text-destructive">In an emergency, use your adrenaline auto-injector if you have one and call emergency services first.</p>}
              <ul className="mt-3 grid gap-3 lg:grid-cols-2">
                {list.map((p) => (
                  <PhraseCard key={p.key} language={lang} phrase={p} copiedId={copiedId} copyFailed={copyFailed} onCopy={copy} onShow={(phrase, translation) => setShowing({ phrase, translation })} />
                ))}
              </ul>
            </section>
          ))}
        {tab === "ingredients" && <LanguageIngredients language={lang} dialect={dialect} copy={{ copiedId, copyFailed, copy }} />}
        {tab === "dishes" && <LanguageDishes language={lang} dialect={dialect} copy={{ copiedId, copyFailed, copy }} />}
        {tab === "about" && (
          <section>
            {lang.alternateNames.length > 0 && <p className="text-sm">Also called: {lang.alternateNames.join(", ")}</p>}
            <p className="mt-2 text-sm">
              Script: {lang.script === "Ethi" ? "Geʽez (Ethiopic)" : lang.script === "Latn" ? "Latin" : lang.script}
              {lang.direction === "rtl" && " · written right to left"}
            </p>
            <h3 className="mt-6 font-display text-2xl">Dialects</h3>
            {lang.dialects.length === 0 && <p className="mt-2 text-sm text-muted-foreground">No dialects recorded yet.</p>}
            <ul className="mt-3 grid gap-3 sm:grid-cols-2">
              {lang.dialects.map((d) => (
                <li key={d.slug} className="rounded-xl border p-4">
                  <div className="font-semibold">
                    {d.name}
                    {d.nativeName && (
                      <LangText lang={lang.code} className="ml-2 font-normal text-muted-foreground">
                        {d.nativeName}
                      </LangText>
                    )}
                  </div>
                  <div className="text-sm text-muted-foreground">{[d.areas, d.regions.map(regionName).join(", ")].filter(Boolean).join(" · ") || "Region not recorded"}</div>
                  <button type="button" onClick={() => set({ dialect: d.slug, tab: "" })} className="mt-2 text-sm font-semibold text-primary-ink underline">
                    Phrases in {d.name}
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
      {showing && <ShowToCook language={lang} phrase={showing.phrase} translation={showing.translation} onClose={() => setShowing(null)} />}
    </article>
  );
}
