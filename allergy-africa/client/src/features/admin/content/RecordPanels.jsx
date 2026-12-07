import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useId, useRef, useState } from "react";
import { contentAdminApi } from "@/api/services.js";
import { AllergenChip } from "@/components/common/AllergenChip.jsx";
import { VerificationBadge } from "@/components/common/VerificationBadge.jsx";
import { VERIFICATION_LABELS } from "@/lib/content.js";
import { inputClass } from "@/components/form/Field.jsx";
import { useAuth } from "@/context/AuthContext.jsx";
import { cn, formatDate } from "@/lib/utils.js";
import { STATUS_LABELS } from "./contentTypes.js";

const panel = "rounded-2xl border p-4";
const btn = "rounded-full border px-3 py-1 text-xs font-semibold hover:border-foreground disabled:opacity-40";

function useRecordMutation(type, id, fn) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: (record) => {
      qc.setQueryData(["admin-content-record", type, id], record);
      qc.invalidateQueries({ queryKey: ["admin-content", type] });
    },
  });
}

/** Draft → in review → published → archived. Publishing transitions need content:publish (enforced by the server). */
export function StatusPanel({ type, record }) {
  const { can } = useAuth();
  const m = useRecordMutation(type, record.id, (status) => contentAdminApi.setStatus(type, record.id, status));
  const publishing = (s) => s === "published" || s === "archived" || record.status === "published" || record.status === "archived";
  return (
    <section className={panel} aria-label="Publication status">
      <h2 className="text-sm font-semibold">Status: {STATUS_LABELS[record.status]}</h2>
      <div className="mt-2 flex flex-wrap gap-2">
        {Object.entries(STATUS_LABELS)
          .filter(([s]) => s !== record.status)
          .map(([s, label]) => (
            <button key={s} type="button" className={btn} disabled={m.isPending || (publishing(s) && !can("content:publish"))} onClick={() => m.mutate(s)}>
              {s === "published" ? "Publish" : s === "archived" ? "Archive" : `Move to ${label.toLowerCase()}`}
            </button>
          ))}
      </div>
      {m.error && <p role="alert" className="mt-2 text-xs text-destructive">{m.error.message}</p>}
    </section>
  );
}

/** Expert review: status, notes, resolve flags, add flags. Shown to holders of content:verify. */
export function VerificationPanel({ type, record }) {
  const { can } = useAuth();
  const v = record.verification;
  const [status, setStatus] = useState(v.status);
  const [notes, setNotes] = useState(v.notes ?? "");
  const [resolve, setResolve] = useState([]);
  const [newFlag, setNewFlag] = useState("");
  const ids = { status: useId(), notes: useId(), flag: useId() };
  const m = useRecordMutation(type, record.id, (body) => contentAdminApi.setVerification(type, record.id, body));
  const open = v.flags.filter((f) => !f.resolvedAt);
  const resolved = v.flags.filter((f) => f.resolvedAt);
  const allowed = can("content:verify");

  const save = (e) => {
    e.preventDefault();
    const body = { resolveFlags: resolve };
    if (status !== v.status) body.status = status;
    if (notes !== (v.notes ?? "")) body.notes = notes;
    if (newFlag.trim()) body.addFlags = [{ message: newFlag.trim() }];
    m.mutate(body, {
      onSuccess: (saved) => {
        setStatus(saved.verification.status);
        setNotes(saved.verification.notes ?? "");
        setResolve([]);
        setNewFlag("");
      },
    });
  };

  return (
    <section className={panel} aria-label="Expert review">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold">Review</h2>
        <VerificationBadge verification={v} />
      </div>
      {v.reviewedAt && <p className="mt-1 text-xs text-muted-foreground">Last reviewed {formatDate(v.reviewedAt)}{v.reviewedByName ? ` by ${v.reviewedByName}` : ""}</p>}
      {open.length > 0 && (
        <fieldset className="mt-3">
          <legend className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Open flags ({open.length})</legend>
          <ul className="mt-1 space-y-2">
            {open.map((f) => (
              <li key={f.id} className="text-xs">
                <label className="flex gap-2">
                  {allowed && <input type="checkbox" className="mt-0.5" checked={resolve.includes(f.id)} onChange={(e) => setResolve(e.target.checked ? [...resolve, f.id] : resolve.filter((x) => x !== f.id))} />}
                  <span><b>{f.code}</b>{f.field ? ` (${f.field})` : ""}: {f.message}</span>
                </label>
              </li>
            ))}
          </ul>
          {allowed && <p className="mt-1 text-xs text-muted-foreground">Tick flags you have checked to resolve them.</p>}
        </fieldset>
      )}
      {resolved.length > 0 && (
        <details className="mt-2 text-xs">
          <summary className="cursor-pointer text-muted-foreground">{resolved.length} resolved flag(s)</summary>
          <ul className="mt-1 list-disc pl-4">{resolved.map((f) => <li key={f.id}>{f.message} — resolved {formatDate(f.resolvedAt)}</li>)}</ul>
        </details>
      )}
      {type === "dishes" && record.allergenReview?.length > 0 && (
        <p className="mt-3 text-xs text-destructive">This dish cannot be marked verified until the declared allergens and the ingredient data agree (see “Computed allergens”).</p>
      )}
      {allowed ? (
        <form onSubmit={save} className="mt-3 space-y-2">
          <div>
            <label htmlFor={ids.status} className="mb-1 block text-xs font-semibold">Review status</label>
            <select id={ids.status} className={inputClass} value={status} onChange={(e) => setStatus(e.target.value)}>
              {Object.entries(VERIFICATION_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor={ids.notes} className="mb-1 block text-xs font-semibold">Reviewer notes</label>
            <textarea id={ids.notes} rows={2} className={inputClass} value={notes} onChange={(e) => setNotes(e.target.value)} />
          </div>
          <div>
            <label htmlFor={ids.flag} className="mb-1 block text-xs font-semibold">Add a flag</label>
            <input id={ids.flag} className={inputClass} value={newFlag} onChange={(e) => setNewFlag(e.target.value)} placeholder="What needs checking?" />
          </div>
          <button className="rounded-full bg-foreground px-4 py-2 text-xs font-semibold text-background disabled:opacity-50" disabled={m.isPending}>
            {m.isPending ? "Saving…" : "Save review"}
          </button>
          {m.error && <p role="alert" className="text-xs text-destructive">{m.error.message}</p>}
          {m.isSuccess && <p role="status" className="text-xs text-secondary">Review saved.</p>}
        </form>
      ) : (
        <p className="mt-3 text-xs text-muted-foreground">You need the content:verify permission to record a review.</p>
      )}
    </section>
  );
}

const SOURCE_LABELS = { declared: "declared", ingredient: "ingredients", hidden_ingredient: "hidden ingredient", variation: "variation", cross_contact: "cross-contact" };

/** Read-only: what the server computed from this dish's data (updated after every save). */
export function ComputedAllergensPanel({ record }) {
  return (
    <section className={panel} aria-label="Computed allergens">
      <h2 className="text-sm font-semibold">Computed allergens</h2>
      <ul className="mt-2 space-y-1 text-xs">
        {record.allergenSummary.length === 0 && <li className="text-muted-foreground">None recorded.</li>}
        {record.allergenSummary.map((s) => (
          <li key={s.allergen?.id}>
            <AllergenChip size="sm" name={s.allergen?.label} level={s.level} /> <span className="text-muted-foreground">from {s.sources.map((x) => SOURCE_LABELS[x] ?? x).join(", ")}</span>
          </li>
        ))}
      </ul>
      {record.allergenReview.length > 0 && (
        <>
          <h3 className="mt-3 text-xs font-semibold text-destructive">Needs expert review</h3>
          <ul className="mt-1 list-disc pl-4 text-xs">{record.allergenReview.map((r, i) => <li key={i}>{r.message}</li>)}</ul>
        </>
      )}
      {record.originalRecord && (
        <details className="mt-3 text-xs">
          <summary className="cursor-pointer font-semibold">Original record (read-only)</summary>
          <dl className="mt-1 space-y-1">
            <div><dt className="inline font-semibold">Source: </dt><dd className="inline">{record.originalRecord.source}</dd></div>
            <div><dt className="inline font-semibold">Region: </dt><dd className="inline">{record.originalRecord.region}</dd></div>
            <div><dt className="inline font-semibold">Local: </dt><dd className="inline">{record.originalRecord.local}</dd></div>
            <div><dt className="inline font-semibold">Allergens: </dt><dd className="inline">{record.originalRecord.allergens?.join(", ") || "none listed"}</dd></div>
            <div><dt className="inline font-semibold">Watch for: </dt><dd className="inline">{record.originalRecord.hidden?.join(" · ")}</dd></div>
          </dl>
        </details>
      )}
    </section>
  );
}

/** Dish photos: upload (alt text required), edit alt/credit, choose the cover, remove. */
export function DishImagesPanel({ record }) {
  const fileRef = useRef(null);
  const [alt, setAlt] = useState("");
  const [credit, setCredit] = useState("");
  const [license, setLicense] = useState("");
  const ids = { file: useId(), alt: useId(), credit: useId(), license: useId() };
  const upload = useRecordMutation("dishes", record.id, ({ file }) => contentAdminApi.uploadImage(record.id, file, { alt, credit, license }));
  const update = useRecordMutation("dishes", record.id, ({ imageId, body }) => contentAdminApi.updateImage(record.id, imageId, body));
  const remove = useRecordMutation("dishes", record.id, (imageId) => contentAdminApi.removeImage(record.id, imageId));

  const submit = (e) => {
    e.preventDefault();
    const file = fileRef.current?.files?.[0];
    if (!file) return;
    upload.mutate({ file }, { onSuccess: () => { setAlt(""); setCredit(""); setLicense(""); if (fileRef.current) fileRef.current.value = ""; } });
  };

  return (
    <section className={panel} aria-label="Images">
      <h2 className="text-sm font-semibold">Images ({record.images.length})</h2>
      <ul className="mt-2 space-y-3">
        {record.images.map((img, i) => (
          <li key={img.id} className="flex gap-3">
            <img src={img.url} alt={img.alt} loading="lazy" decoding="async" className="size-20 rounded-lg object-cover" />
            <div className="flex-1 text-xs">
              <ImageAlt img={img} onSave={(body) => update.mutate({ imageId: img.id, body })} />
              <div className="mt-1 flex gap-3">
                {i === 0 ? <span className="text-muted-foreground">Cover image</span> : <button type="button" className="font-semibold" onClick={() => update.mutate({ imageId: img.id, body: { cover: true } })}>Make cover</button>}
                <button type="button" className="font-semibold text-destructive" onClick={() => remove.mutate(img.id)}>Remove</button>
              </div>
            </div>
          </li>
        ))}
      </ul>
      <form onSubmit={submit} className="mt-3 space-y-2 border-t pt-3">
        <div>
          <label htmlFor={ids.file} className="mb-1 block text-xs font-semibold">Image (JPEG, PNG or WebP, up to 8 MB)</label>
          <input id={ids.file} ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" className="text-xs" required />
        </div>
        <div>
          <label htmlFor={ids.alt} className="mb-1 block text-xs font-semibold">Alt text (required)</label>
          <input id={ids.alt} className={inputClass} value={alt} onChange={(e) => setAlt(e.target.value)} required minLength={3} placeholder="Describe the photo" />
        </div>
        <div className="grid gap-2 sm:grid-cols-2">
          <div>
            <label htmlFor={ids.credit} className="mb-1 block text-xs font-semibold">Credit</label>
            <input id={ids.credit} className={inputClass} value={credit} onChange={(e) => setCredit(e.target.value)} />
          </div>
          <div>
            <label htmlFor={ids.license} className="mb-1 block text-xs font-semibold">Licence</label>
            <input id={ids.license} className={inputClass} value={license} onChange={(e) => setLicense(e.target.value)} />
          </div>
        </div>
        <button className="rounded-full bg-foreground px-4 py-2 text-xs font-semibold text-background disabled:opacity-50" disabled={upload.isPending}>{upload.isPending ? "Uploading…" : "Upload image"}</button>
        {[upload, update, remove].map((m, i) => m.error && <p key={i} role="alert" className="text-xs text-destructive">{m.error.message}</p>)}
      </form>
    </section>
  );
}

function ImageAlt({ img, onSave }) {
  const [alt, setAlt] = useState(img.alt);
  const id = useId();
  return (
    <div className="flex gap-2">
      <label htmlFor={id} className="sr-only">Alt text</label>
      <input id={id} className={cn(inputClass, "py-1 text-xs")} value={alt} onChange={(e) => setAlt(e.target.value)} />
      <button type="button" className={btn} disabled={alt === img.alt || alt.trim().length < 3} onClick={() => onSave({ alt })}>Save</button>
    </div>
  );
}
