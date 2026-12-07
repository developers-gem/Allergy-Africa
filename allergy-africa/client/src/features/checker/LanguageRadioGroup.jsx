import { useRef } from "react";
import { CheckIcon } from "@/components/common/icons.jsx";
import { cn } from "@/lib/utils.js";

/** Pill radio group with roving tabindex and arrow-key navigation (WAI-ARIA radio pattern). */
export function LanguageRadioGroup({ languages, value, onChange, label = "Answer in:" }) {
  const refs = useRef([]);
  const index = Math.max(
    0,
    languages.findIndex((l) => l.code === value),
  );

  const onKeyDown = (e) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    const next = (index + step + languages.length) % languages.length;
    onChange(languages[next].code);
    refs.current[next]?.focus();
  };

  return (
    <div className="flex flex-wrap items-center gap-2">
      <span id="answer-language-label" className="mr-1 text-sm font-semibold">
        {label}
      </span>
      <div
        role="radiogroup"
        aria-labelledby="answer-language-label"
        className="flex flex-wrap gap-2"
        onKeyDown={onKeyDown}
      >
        {languages.map((l, i) => {
          const checked = i === index;
          return (
            <button
              key={l.code}
              ref={(el) => (refs.current[i] = el)}
              type="button"
              role="radio"
              aria-checked={checked}
              tabIndex={checked ? 0 : -1}
              onClick={() => onChange(l.code)}
              className={cn(
                "inline-flex min-h-9 items-center gap-1 rounded-full border px-3.5 text-sm font-medium transition",
                checked
                  ? "border-foreground bg-foreground text-background"
                  : "border-foreground/20 bg-card hover:border-foreground",
              )}
            >
              {checked && <CheckIcon className="size-3.5" />}
              {l.name}
            </button>
          );
        })}
      </div>
    </div>
  );
}
