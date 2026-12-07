import { useId, useState } from "react";
import { useReference } from "@/hooks/queries.js";
import { codes, input, primary } from "./ui.js";

const EMPTY = { code: "", name: "", nativeName: "", alternateNames: [], family: "", script: "Latn", direction: "ltr", countries: [], areas: "", flags: { hub: true, aiAnswers: false }, aiPromptHint: "", notes: "", order: 100, isActive: true };

/** Create or edit a language. `language` is the admin DTO when editing. */
export function LanguageForm({ language, onSubmit, pending, error, submitLabel }) {
  const id = useId();
  const reference = useReference();
  const [v, setV] = useState(() => ({ ...EMPTY, ...(language ?? {}), countriesText: (language?.countries ?? []).join(", "), alternateText: (language?.alternateNames ?? []).join(", ") }));
  const set = (k) => (e) => setV((s) => ({ ...s, [k]: e.target.type === "checkbox" ? e.target.checked : e.target.value }));
  const errors = error?.fieldErrors?.() ?? {};
  const countryNames = codes(v.countriesText).map((c) => reference.data?.countries.find((x) => x.code === c)?.name ?? `${c}?`);
  const submit = (e) => {
    e.preventDefault();
    const body = {
      name: v.name,
      nativeName: v.nativeName,
      alternateNames: v.alternateText.split(",").map((s) => s.trim()).filter(Boolean),
      family: v.family,
      script: v.script,
      direction: v.direction,
      countries: codes(v.countriesText),
      areas: v.areas,
      flags: { hub: Boolean(v.flags.hub), aiAnswers: Boolean(v.flags.aiAnswers) },
      aiPromptHint: v.aiPromptHint,
      notes: v.notes,
      order: Number(v.order) || 0,
      isActive: Boolean(v.isActive),
    };
    onSubmit(language ? { ...body, version: language.version } : { ...body, code: v.code.trim().toLowerCase() });
  };
  const field = (key, label, props = {}) => (
    <div>
      <label htmlFor={`${id}-${key}`} className="mb-1 block text-xs font-semibold text-muted-foreground">
        {label}
      </label>
      <input id={`${id}-${key}`} className={input} value={v[key]} onChange={set(key)} {...props} />
      {errors[key] && <p className="mt-1 text-xs text-destructive">{errors[key]}</p>}
    </div>
  );
  return (
    <form onSubmit={submit} className="grid gap-3 sm:grid-cols-2" noValidate>
      {!language && field("code", "Code (BCP-47, e.g. ee or sw-cd) *", { required: true, maxLength: 15 })}
      {field("name", "English name *", { required: true, maxLength: 60 })}
      {field("nativeName", "Name in the language itself", { maxLength: 60 })}
      {field("alternateText", "Other names (comma-separated)")}
      {field("family", "Language family", { maxLength: 120 })}
      {field("script", "Script (ISO 15924: Latn, Ethi, Arab…)", { maxLength: 4 })}
      <div>
        <label htmlFor={`${id}-direction`} className="mb-1 block text-xs font-semibold text-muted-foreground">
          Writing direction
        </label>
        <select id={`${id}-direction`} className={input} value={v.direction} onChange={set("direction")}>
          <option value="ltr">Left to right</option>
          <option value="rtl">Right to left</option>
        </select>
      </div>
      <div>
        {field("countriesText", "Countries (ISO codes, e.g. NG, BJ)")}
        <p className="mt-1 text-xs text-muted-foreground">{countryNames.join(", ")}</p>
        {errors.countries && <p className="mt-1 text-xs text-destructive">{errors.countries}</p>}
      </div>
      {field("areas", "Where it is spoken, in words", { maxLength: 200 })}
      {field("aiPromptHint", "Hint for AI answers (e.g. use Geʽez script)", { maxLength: 300 })}
      {field("order", "Sort order", { type: "number", min: 0 })}
      <div className="flex flex-wrap items-center gap-4 text-sm sm:col-span-2">
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={v.flags.hub} onChange={(e) => setV((s) => ({ ...s, flags: { ...s.flags, hub: e.target.checked } }))} /> Show in the language hub
        </label>
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={v.flags.aiAnswers} onChange={(e) => setV((s) => ({ ...s, flags: { ...s.flags, aiAnswers: e.target.checked } }))} /> Offer as an AI answer language
        </label>
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={v.isActive} onChange={set("isActive")} /> Active
        </label>
      </div>
      <div className="sm:col-span-2">
        <label htmlFor={`${id}-notes`} className="mb-1 block text-xs font-semibold text-muted-foreground">
          Notes for the team
        </label>
        <textarea id={`${id}-notes`} rows={2} className={input} value={v.notes} onChange={set("notes")} maxLength={2000} />
      </div>
      {error && !Object.keys(errors).length && <p className="text-sm text-destructive sm:col-span-2">{error.message}</p>}
      <div className="sm:col-span-2">
        <button className={primary} disabled={pending}>
          {pending ? "Saving…" : submitLabel}
        </button>
      </div>
    </form>
  );
}
