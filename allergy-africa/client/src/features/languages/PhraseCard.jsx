import { LangText } from "@/components/common/LangText.jsx";
import { TranslationStatus } from "./TranslationStatus.jsx";

/** One allergy phrase: every translation (general and dialect versions), copy, show-to-cook and audio. */
export function PhraseCard({ language, phrase, copiedId, copyFailed, onCopy, onShow }) {
  if (!phrase.translations.length) {
    return (
      <li className="rounded-xl border border-dashed p-5 text-sm text-muted-foreground">
        <p lang="en">{phrase.english}</p>
        <p className="mt-1 text-xs">Not translated into {language.name} yet.</p>
      </li>
    );
  }
  return (
    <li className={phrase.category === "emergency" ? "rounded-xl border-2 border-destructive/50 bg-card p-5" : "rounded-xl border bg-card p-5"}>
      <p lang="en" className="text-sm text-muted-foreground">{phrase.english}</p>
      <ul className="mt-3 space-y-4">
        {phrase.translations.map((t) => {
          const id = `${language.code}-${phrase.key}-${t.id}`;
          return (
            <li key={t.id}>
              {t.dialect && <div className="text-xs font-semibold uppercase tracking-wider text-secondary">{t.dialect.name}</div>}
              <LangText lang={language.code} as="p" dir={language.direction} className="font-display text-2xl leading-snug">
                {t.text}
              </LangText>
              {t.backTranslation && <p className="mt-1 text-sm text-muted-foreground">Literally: “{t.backTranslation}”</p>}
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <TranslationStatus translation={t} />
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <button type="button" onClick={() => onCopy(id, t.text)} className="rounded-full border px-4 py-1.5 text-sm font-semibold hover:border-primary">
                  <span aria-live="polite">{copiedId === id ? (copyFailed ? "Couldn't copy: select the text" : "Copied ✓") : "Copy"}</span>
                  <span className="sr-only"> {phrase.english} in {language.name}</span>
                </button>
                <button type="button" onClick={() => onShow(phrase, t)} className="rounded-full border px-4 py-1.5 text-sm font-semibold hover:border-primary">
                  Show to cook<span className="sr-only"> ({phrase.english})</span>
                </button>
                {t.audio && (
                  <audio controls preload="none" src={t.audio.url} className="h-9" aria-label={`Listen: ${phrase.english} in ${language.name}`}>
                    <track kind="captions" />
                  </audio>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </li>
  );
}
