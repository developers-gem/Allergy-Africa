import { Link } from "react-router";
import { buttonClass } from "@/components/common/button.js";
import { ArrowRightIcon } from "@/components/common/icons.jsx";
import { ErrorState } from "@/components/common/ErrorState.jsx";
import { LangText } from "@/components/common/LangText.jsx";
import { LoadingState } from "@/components/common/LoadingState.jsx";
import { usePhrase } from "@/hooks/queries.js";
import { TranslationStatus } from "@/features/languages/TranslationStatus.jsx";

/** "Say it at the buka": the groundnut-allergy phrase in every hub language. */
export function PhraseShowcase() {
  const { data, isLoading, error, refetch } = usePhrase("peanut");
  return (
    <section id="phrases" aria-labelledby="phrases-heading" className="mx-auto max-w-6xl px-4 py-14 sm:px-6 sm:py-16">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="max-w-2xl">
          <h2 id="phrases-heading" className="font-display text-3xl sm:text-4xl">
            Say it at the buka
          </h2>
          <p className="mt-1 text-muted-foreground">
            Phrases to tell vendors and cooks about your allergy. Each one shows whether a language reviewer has checked it; translations are not medical advice.
          </p>
        </div>
        <Link to="/languages" className={buttonClass({ variant: "outline", size: "sm" })}>
          See all languages <ArrowRightIcon />
        </Link>
      </div>
      {isLoading && <LoadingState variant="cards" className="mt-8" />}
      {error && <ErrorState className="mt-8" error={error} onRetry={refetch} />}
      <div className="mt-8 grid gap-4 sm:grid-cols-2">
        {data?.translations.map((t) => (
          <div key={t.language.code} className="rounded-2xl border bg-card p-5 shadow-sm">
            <div className="text-xs uppercase tracking-widest text-secondary">{t.language.name}</div>
            <LangText lang={t.language.code} dir={t.language.direction} as="div" className="mt-1 font-display text-2xl">
              {t.text}
            </LangText>
            <div className="mt-1 text-sm text-muted-foreground">{t.backTranslation ?? data.english}</div>
            <TranslationStatus translation={t} className="mt-2" />
          </div>
        ))}
      </div>
    </section>
  );
}
