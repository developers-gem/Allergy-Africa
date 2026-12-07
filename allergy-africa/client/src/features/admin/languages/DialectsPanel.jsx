import { useMutation } from "@tanstack/react-query";
import { useId, useState } from "react";
import { languageAdminApi } from "@/api/services.js";
import { ConfirmButton } from "@/components/common/ConfirmButton.jsx";
import { button, codes, input, primary } from "./ui.js";

function DialectForm({ dialect, onSubmit, pending, error, submitLabel, onCancel }) {
  const id = useId();
  const [v, setV] = useState({ name: dialect?.name ?? "", nativeName: dialect?.nativeName ?? "", countries: (dialect?.countries ?? []).join(", "), areas: dialect?.areas ?? "", notes: dialect?.notes ?? "", isActive: dialect?.isActive ?? true });
  const errors = error?.fieldErrors?.() ?? {};
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit({ name: v.name, nativeName: v.nativeName, countries: codes(v.countries), areas: v.areas, notes: v.notes, isActive: v.isActive });
      }}
      className="grid gap-2 sm:grid-cols-2"
    >
      {[
        ["name", "Name *"],
        ["nativeName", "Name in the language"],
        ["countries", "Countries (ISO codes)"],
        ["areas", "Where it is spoken"],
      ].map(([k, label]) => (
        <div key={k}>
          <label htmlFor={`${id}-${k}`} className="text-xs font-semibold">
            {label}
          </label>
          <input id={`${id}-${k}`} className={input} value={v[k]} onChange={(e) => setV({ ...v, [k]: e.target.value })} />
          {errors[k] && <p className="text-xs text-destructive">{errors[k]}</p>}
        </div>
      ))}
      <div className="sm:col-span-2">
        <label htmlFor={`${id}-notes`} className="text-xs font-semibold">
          Notes
        </label>
        <input id={`${id}-notes`} className={input} value={v.notes} onChange={(e) => setV({ ...v, notes: e.target.value })} />
      </div>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={v.isActive} onChange={(e) => setV({ ...v, isActive: e.target.checked })} /> Active
      </label>
      {error && !Object.keys(errors).length && <p className="text-sm text-destructive sm:col-span-2">{error.message}</p>}
      <div className="flex gap-2 sm:col-span-2">
        <button className={primary} disabled={pending || v.name.trim().length < 2}>
          {pending ? "Saving…" : submitLabel}
        </button>
        {onCancel && (
          <button type="button" className={button} onClick={onCancel}>
            Cancel
          </button>
        )}
      </div>
    </form>
  );
}

export function DialectsPanel({ language, canManage, onChanged }) {
  const [editing, setEditing] = useState(null);
  const [adding, setAdding] = useState(false);
  const create = useMutation({ mutationFn: (body) => languageAdminApi.createDialect(language.code, body), onSuccess: () => (setAdding(false), onChanged()) });
  const update = useMutation({ mutationFn: ({ id, body }) => languageAdminApi.updateDialect(id, body), onSuccess: () => (setEditing(null), onChanged()) });
  return (
    <section>
      {language.dialects.length === 0 && <p className="text-sm text-muted-foreground">No dialects yet.</p>}
      <ul className="space-y-2">
        {language.dialects.map((d) => (
          <li key={d.id} className="rounded-xl border p-3">
            {editing === d.id ? (
              <DialectForm dialect={d} onSubmit={(body) => update.mutate({ id: d.id, body })} pending={update.isPending} error={update.error} submitLabel="Save" onCancel={() => setEditing(null)} />
            ) : (
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div className="font-semibold">
                    {d.name} {d.nativeName && <span className="font-normal text-muted-foreground">{d.nativeName}</span>}
                    {!d.isActive && <span className="ml-2 text-xs text-muted-foreground">inactive</span>}
                  </div>
                  <div className="text-xs text-muted-foreground">
                    {[d.countries.join(", "), d.areas, d.source === "original_listing" ? "from the original data" : null].filter(Boolean).join(" · ")}
                  </div>
                </div>
                {canManage && (
                  <div className="flex gap-2">
                    <button type="button" className={button} onClick={() => setEditing(d.id)}>
                      Edit
                    </button>
                    <ConfirmButton
                      className={button}
                      onConfirm={async () => {
                        await languageAdminApi.deleteDialect(d.id);
                        onChanged();
                      }}
                    />
                  </div>
                )}
              </div>
            )}
          </li>
        ))}
      </ul>
      {canManage &&
        (adding ? (
          <div className="mt-4 rounded-xl border-2 border-primary p-4">
            <DialectForm onSubmit={(body) => create.mutate(body)} pending={create.isPending} error={create.error} submitLabel="Add dialect" onCancel={() => setAdding(false)} />
          </div>
        ) : (
          <button type="button" className={`${button} mt-4`} onClick={() => setAdding(true)}>
            + Add dialect
          </button>
        ))}
    </section>
  );
}
