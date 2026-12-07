import { useRef, useState } from "react";
import { vendorDashboardApi } from "@/api/services.js";
import { ConfirmButton } from "@/components/common/ConfirmButton.jsx";
import { Field, inputClass } from "@/components/form/Field.jsx";
import { useVendorMutation } from "./hooks.js";
import { MutationError, panel, primary } from "./shared.jsx";

/** Business photos: upload with a description, choose the cover (first image), edit descriptions, remove. */
export function ImagesPanel({ vendor }) {
  const file = useRef();
  const [alt, setAlt] = useState("");
  const [editing, setEditing] = useState({});
  const upload = useVendorMutation(vendor.id, () => vendorDashboardApi.addImage(vendor.id, file.current.files[0], alt), {
    onSuccess: () => {
      setAlt("");
      if (file.current) file.current.value = "";
    },
  });
  const update = useVendorMutation(vendor.id, ({ imageId, body }) => vendorDashboardApi.updateImage(vendor.id, imageId, body));
  const remove = useVendorMutation(vendor.id, (imageId) => vendorDashboardApi.removeImage(vendor.id, imageId));

  return (
    <div className="space-y-6">
      <form className={`${panel} grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end`} onSubmit={(e) => { e.preventDefault(); upload.mutate(); }}>
        <Field label="Photo" hint="JPEG, PNG or WebP, up to 8 MB. We remove location data from photos.">
          <input ref={file} type="file" accept="image/jpeg,image/png,image/webp" required className="text-sm" />
        </Field>
        <Field label="Describe the photo" hint="For people who can't see it, e.g. 'Our stall at Balogun market'">
          <input className={inputClass} value={alt} onChange={(e) => setAlt(e.target.value)} required minLength={3} maxLength={300} />
        </Field>
        <button className={primary} disabled={upload.isPending || vendor.images.length >= 10}>{upload.isPending ? "Uploading…" : "Upload"}</button>
        <div className="sm:col-span-3"><MutationError error={upload.error} /></div>
      </form>
      <p className="text-sm text-muted-foreground">{vendor.images.length} of 10 photos. The first photo is the cover in the directory.</p>
      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {vendor.images.map((img, i) => (
          <li key={img.id} className="rounded-xl border p-3">
            <img src={img.url} alt={img.alt} loading="lazy" decoding="async" width={img.width} height={img.height} className="h-40 w-full rounded-lg object-cover" />
            {i === 0 && <p className="mt-2 text-xs font-semibold">Cover photo</p>}
            <label className="mt-2 block text-xs">
              <span className="sr-only">Description of photo {i + 1}</span>
              <input className={inputClass} value={editing[img.id] ?? img.alt} onChange={(e) => setEditing({ ...editing, [img.id]: e.target.value })} />
            </label>
            <div className="mt-2 flex flex-wrap items-center gap-3 text-xs">
              {editing[img.id] !== undefined && editing[img.id] !== img.alt && (
                <button type="button" className="font-semibold text-primary-ink" onClick={() => update.mutate({ imageId: img.id, body: { alt: editing[img.id] } })}>Save description</button>
              )}
              {i > 0 && <button type="button" className="font-semibold" onClick={() => update.mutate({ imageId: img.id, body: { cover: true } })}>Make cover</button>}
              <ConfirmButton title="Remove this photo?" confirmLabel="Remove photo" onConfirm={() => remove.mutateAsync(img.id)}>Remove</ConfirmButton>
            </div>
          </li>
        ))}
      </ul>
      <MutationError error={update.error ?? remove.error} />
    </div>
  );
}
