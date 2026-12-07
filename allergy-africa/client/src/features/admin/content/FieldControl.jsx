import { buttonClass } from "@/components/common/button.js";
import { useId, useState } from "react";
import { inputClass } from "@/components/form/Field.jsx";
import { Markdown } from "@/components/common/Markdown.jsx";
import { cn } from "@/lib/utils.js";
import { VOCAB_LABEL } from "./contentTypes.js";
import { EntityPicker } from "./EntityPicker.jsx";
import { emptyItem } from "./form.js";

const chip = "inline-flex items-center gap-1 rounded-full border px-3 py-1 text-sm";

function options(field, reference) {
  if (field.options) return field.options;
  return (reference?.[field.vocab] ?? []).map((v) => [v, VOCAB_LABEL(v)]);
}

/** One editor control with its label, hint and server errors. */
export function FieldControl({ field, value, onChange, reference, errors }) {
  const id = useId();
  const describedBy = [field.hint && `${id}-hint`, errors?.length && `${id}-err`].filter(Boolean).join(" ") || undefined;
  const aria = { id, "aria-invalid": Boolean(errors?.length), "aria-describedby": describedBy };
  const isGroup = ["list", "regions"].includes(field.kind); // countries and refs label their own input
  const Label = isGroup ? "legend" : "label";
  const Wrapper = isGroup ? "fieldset" : "div";

  return (
    <Wrapper className="min-w-0">
      {field.kind !== "checkbox" && (
        <Label {...(isGroup ? {} : { htmlFor: id })} className="mb-1 block text-sm font-semibold">
          {field.label}
          {field.required && <span aria-hidden="true"> *</span>}
        </Label>
      )}
      <Control field={field} value={value} onChange={onChange} reference={reference} aria={aria} />
      {field.hint && <p id={`${id}-hint`} className="mt-1 text-xs text-muted-foreground">{field.hint}</p>}
      {errors?.length > 0 && (
        <ul id={`${id}-err`} className="mt-1 text-xs text-destructive">
          {errors.map((e) => <li key={e}>{e}</li>)}
        </ul>
      )}
    </Wrapper>
  );
}

function Control({ field, value, onChange, reference, aria }) {
  switch (field.kind) {
    case "textarea":
      return <textarea {...aria} rows={field.rows ?? 3} className={inputClass} value={value ?? ""} onChange={(e) => onChange(e.target.value)} />;
    case "markdown":
      return <MarkdownEditor aria={aria} value={value} onChange={onChange} />;
    case "number":
      return <input {...aria} type="number" className={cn(inputClass, "max-w-[10rem]")} value={value ?? 0} onChange={(e) => onChange(e.target.value)} />;
    case "checkbox":
      return (
        <label className="flex items-start gap-2 text-sm">
          <input {...aria} type="checkbox" className="mt-1 size-4" checked={Boolean(value)} onChange={(e) => onChange(e.target.checked)} />
          <span className="font-semibold">{field.label}</span>
        </label>
      );
    case "language":
      return <input {...aria} className={cn(inputClass, "max-w-[10rem]")} value={value ?? ""} onChange={(e) => onChange(e.target.value || null)} placeholder="e.g. yo" />;
    case "select":
      return (
        <select {...aria} className={inputClass} value={value ?? ""} onChange={(e) => onChange(e.target.value)}>
          {options(field, reference).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
      );
    case "tags":
      return <TagsInput aria={aria} value={value} onChange={onChange} />;
    case "regions":
      return (
        <div className="flex flex-wrap gap-2">
          {(reference?.regions ?? []).map((r) => {
            const on = value.includes(r.code);
            return (
              <button key={r.code} type="button" aria-pressed={on} className={cn(chip, on && "border-primary bg-primary text-primary-foreground")} onClick={() => onChange(on ? value.filter((x) => x !== r.code) : [...value, r.code])}>
                {r.name}
              </button>
            );
          })}
        </div>
      );
    case "countries":
      return <CountryPicker aria={aria} value={value} onChange={onChange} countries={reference?.countries ?? []} />;
    case "ref":
      return <EntityPicker {...aria} entity={field.entity} label={field.label} value={value} onChange={onChange} />;
    case "refs":
      return (
        <div>
          {value.length > 0 && (
            <ul className="mb-2 flex flex-wrap gap-2">
              {value.map((v) => (
                <li key={v.id} className={chip}>
                  {v.label}
                  <button type="button" aria-label={`Remove ${v.label}`} className="text-muted-foreground hover:text-destructive" onClick={() => onChange(value.filter((x) => x.id !== v.id))}>×</button>
                </li>
              ))}
            </ul>
          )}
          <EntityPicker {...aria} entity={field.entity} label={field.label} value={null} exclude={value.map((v) => v.id)} onChange={(v) => onChange([...value, v])} />
        </div>
      );
    case "list":
      return <ListEditor field={field} value={value} onChange={onChange} reference={reference} />;
    default:
      return <input {...aria} className={inputClass} value={value ?? ""} onChange={(e) => onChange(e.target.value)} />;
  }
}

function TagsInput({ aria, value, onChange }) {
  const [text, setText] = useState(() => (value ?? []).join("\n"));
  return (
    <textarea
      {...aria}
      rows={Math.max(2, Math.min(8, (value?.length ?? 0) + 1))}
      className={inputClass}
      value={text}
      placeholder="One per line"
      onChange={(e) => {
        setText(e.target.value);
        onChange(e.target.value.split("\n"));
      }}
    />
  );
}

function CountryPicker({ aria, value, onChange, countries }) {
  const name = (code) => countries.find((c) => c.code === code)?.name ?? code;
  return (
    <div>
      {value.length > 0 && (
        <ul className="mb-2 flex flex-wrap gap-2">
          {value.map((code) => (
            <li key={code} className={chip}>
              {name(code)}
              <button type="button" aria-label={`Remove ${name(code)}`} className="text-muted-foreground hover:text-destructive" onClick={() => onChange(value.filter((c) => c !== code))}>×</button>
            </li>
          ))}
        </ul>
      )}
      <select {...aria} className={inputClass} value="" onChange={(e) => e.target.value && onChange([...value, e.target.value])}>
        <option value="">Add a country…</option>
        {countries.filter((c) => !value.includes(c.code)).map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}
      </select>
    </div>
  );
}

function MarkdownEditor({ aria, value, onChange }) {
  const [preview, setPreview] = useState(false);
  return (
    <div>
      <div className="mb-2 flex gap-2 text-xs">
        <button type="button" aria-pressed={!preview} className={cn(chip, !preview && "bg-muted")} onClick={() => setPreview(false)}>Write</button>
        <button type="button" aria-pressed={preview} className={cn(chip, preview && "bg-muted")} onClick={() => setPreview(true)}>Preview</button>
      </div>
      {preview ? (
        <div className="min-h-40 rounded-lg border p-4"><Markdown source={value ?? ""} /></div>
      ) : (
        <textarea {...aria} rows={14} className={cn(inputClass, "font-mono text-sm")} value={value ?? ""} onChange={(e) => onChange(e.target.value)} />
      )}
      <p className="mt-1 text-xs text-muted-foreground">Supports ## headings, - lists, **bold**, *italic* and [links](/dishes). HTML is shown as text.</p>
    </div>
  );
}

function ListEditor({ field, value, onChange, reference }) {
  const update = (i, name, v) => onChange(value.map((item, j) => (j === i ? { ...item, [name]: v } : item)));
  const move = (i, d) => {
    const next = [...value];
    [next[i], next[i + d]] = [next[i + d], next[i]];
    onChange(next);
  };
  return (
    <div className="space-y-3">
      {value.map((item, i) => (
        <div key={i} className="rounded-xl border p-3" role="group" aria-label={`${field.itemLabel} ${i + 1}`}>
          <div className="grid gap-3 sm:grid-cols-2">
            {field.fields.map((sub) => (
              <div key={sub.name} className={["textarea", "refs"].includes(sub.kind) ? "sm:col-span-2" : ""}>
                <FieldControl field={sub} value={item[sub.name]} onChange={(v) => update(i, sub.name, v)} reference={reference} />
              </div>
            ))}
          </div>
          <div className="mt-2 flex gap-3 text-xs">
            <button type="button" disabled={i === 0} className="font-semibold disabled:opacity-40" onClick={() => move(i, -1)}>Move up</button>
            <button type="button" disabled={i === value.length - 1} className="font-semibold disabled:opacity-40" onClick={() => move(i, 1)}>Move down</button>
            <button type="button" className="font-semibold text-destructive" onClick={() => onChange(value.filter((_, j) => j !== i))}>Remove {field.itemLabel}</button>
          </div>
        </div>
      ))}
      <button type="button" className={buttonClass({ variant: "outline", size: "sm" })} onClick={() => onChange([...value, emptyItem(field.fields)])}>
        + Add {field.itemLabel}
      </button>
    </div>
  );
}
