import { buttonClass } from "@/components/common/button.js";
import { useEffect, useRef } from "react";
import { LangText } from "@/components/common/LangText.jsx";
import { TranslationStatus } from "./TranslationStatus.jsx";

/** Full-screen view of one phrase in large type, to hold up to a cook or vendor. */
export function ShowToCook({ language, phrase, translation, onClose }) {
  const closeRef = useRef(null);
  useEffect(() => {
    const previous = document.activeElement;
    closeRef.current?.focus();
    const onKey = (e) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      previous?.focus?.();
    };
  }, [onClose]);
  return (
    <div role="dialog" aria-modal="true" aria-label={`${phrase.english} in ${language.name}`} className="fixed inset-0 z-50 flex flex-col bg-background p-6 sm:p-12">
      <div className="flex items-center justify-between gap-4">
        <TranslationStatus translation={translation} />
        <button ref={closeRef} type="button" onClick={onClose} className={buttonClass({ variant: "outline" })}>
          Close
        </button>
      </div>
      <div className="flex flex-1 flex-col justify-center">
        <LangText lang={language.code} as="p" dir={language.direction} className="font-display text-4xl leading-tight sm:text-6xl">
          {translation.text}
        </LangText>
        <p lang="en" className="mt-8 text-xl text-muted-foreground sm:text-2xl">
          {phrase.english}
        </p>
      </div>
      <p className="text-xs text-muted-foreground">Translation help only, not medical advice. In an emergency, call emergency services.</p>
    </div>
  );
}
