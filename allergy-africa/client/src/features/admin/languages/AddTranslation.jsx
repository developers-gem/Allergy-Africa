import { useMutation } from "@tanstack/react-query";
import { useId, useState } from "react";
import { languageAdminApi } from "@/api/services.js";
import { button, input, primary } from "./ui.js";

/** Adds a translation written by the current user (not AI). */
export function AddTranslation({ kind, target, language, dialects, onAdded }) {
  const ids = { text: useId(), back: useId(), dialect: useId(), field: useId(), synonymKind: useId() };
  const [open, setOpen] = useState(false);
  const [v, setV] = useState({ text: "", backTranslation: "", dialect: "", field: "name", synonymKind: "local_name" });
  const add = useMutation({
    mutationFn: () =>
      languageAdminApi.createTranslation({
        kind,
        target: target.id,
        language: language.code,
        dialect: v.dialect || null,
        text: v.text.trim(),
        backTranslation: v.backTranslation.trim(),
        ...(kind === "dish" ? { field: v.field } : {}),
        ...(kind === "ingredient" ? { synonymKind: v.synonymKind } : {}),
      }),
    onSuccess: () => {
      setV({ text: "", backTranslation: "", dialect: "", field: "name", synonymKind: "local_name" });
      setOpen(false);
      onAdded();
    },
  });
  if (!open)
    return (
      <button type="button" className={button} onClick={() => setOpen(true)}>
        + Add {language.name} translation<span className="sr-only"> for {target.label}</span>
      </button>
    );
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        add.mutate();
      }}
      className="space-y-2 rounded-xl border border-dashed p-3"
    >
      <label htmlFor={ids.text} className="text-xs font-semibold">
        {kind === "ingredient" ? "Name" : kind === "dish" && v.field === "description" ? "Description" : "Text"} in {language.name}
      </label>
      <textarea id={ids.text} rows={2} lang={language.code} dir={language.direction} className={input} value={v.text} onChange={(e) => setV({ ...v, text: e.target.value })} />
      <label htmlFor={ids.back} className="text-xs font-semibold">
        Literal English meaning (helps reviewers)
      </label>
      <input id={ids.back} className={input} value={v.backTranslation} onChange={(e) => setV({ ...v, backTranslation: e.target.value })} />
      <div className="grid gap-2 sm:grid-cols-2">
        <div>
          <label htmlFor={ids.dialect} className="text-xs font-semibold">
            Dialect
          </label>
          <select id={ids.dialect} className={input} value={v.dialect} onChange={(e) => setV({ ...v, dialect: e.target.value })}>
            <option value="">General (all dialects)</option>
            {dialects.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
        </div>
        {kind === "dish" && (
          <div>
            <label htmlFor={ids.field} className="text-xs font-semibold">
              What is it?
            </label>
            <select id={ids.field} className={input} value={v.field} onChange={(e) => setV({ ...v, field: e.target.value })}>
              <option value="name">Dish name</option>
              <option value="description">Short description</option>
            </select>
          </div>
        )}
        {kind === "ingredient" && (
          <div>
            <label htmlFor={ids.synonymKind} className="text-xs font-semibold">
              Kind of name
            </label>
            <select id={ids.synonymKind} className={input} value={v.synonymKind} onChange={(e) => setV({ ...v, synonymKind: e.target.value })}>
              <option value="local_name">Local name</option>
              <option value="translation">Translation of the English name</option>
              <option value="alternative_spelling">Alternative spelling</option>
            </select>
          </div>
        )}
      </div>
      {kind === "ingredient" && <p className="text-xs text-muted-foreground">The AI checker matches ingredient names, so a content editor must publish new names before they go live.</p>}
      {add.error && <p className="text-sm text-destructive">{add.error.fieldErrors?.().text ?? add.error.message}</p>}
      <div className="flex gap-2">
        <button className={primary} disabled={add.isPending || !v.text.trim()}>
          {add.isPending ? "Adding…" : "Add"}
        </button>
        <button type="button" className={button} onClick={() => setOpen(false)}>
          Cancel
        </button>
      </div>
    </form>
  );
}
