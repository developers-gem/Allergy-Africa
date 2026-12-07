import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { vendorDashboardApi } from "@/api/services.js";
import { ConfirmButton } from "@/components/common/ConfirmButton.jsx";
import { Pagination } from "@/components/common/Pagination.jsx";
import { inputClass } from "@/components/form/Field.jsx";
import { FEEDBACK_TOPICS, formatDate } from "@/features/vendors/constants.js";
import { useVendorMutation } from "./hooks.js";
import { MutationError, panel, primary } from "./shared.jsx";

function Respond({ vendor, item }) {
  const [text, setText] = useState(item.response?.text ?? "");
  const [open, setOpen] = useState(!item.response);
  const save = useVendorMutation(vendor.id, () => vendorDashboardApi.respond(vendor.id, item.id, text), { onSuccess: () => setOpen(false) });
  const remove = useVendorMutation(vendor.id, () => vendorDashboardApi.removeResponse(vendor.id, item.id));
  if (item.status === "hidden") return <p className="mt-2 text-xs text-destructive">Hidden by our moderators: {item.moderationReason}</p>;
  if (!open && item.response) {
    return (
      <div className="mt-3 rounded-lg bg-muted p-3 text-sm">
        <p className="text-xs font-semibold">Your response · {formatDate(item.response.editedAt ?? item.response.at)}</p>
        <p className="mt-1 whitespace-pre-line">{item.response.text}</p>
        <div className="mt-2 flex gap-3 text-xs">
          <button type="button" className="font-semibold text-primary-ink" onClick={() => setOpen(true)}>Edit</button>
          <ConfirmButton title="Remove your reply?" confirmLabel="Remove reply" onConfirm={() => remove.mutateAsync()}>Remove</ConfirmButton>
        </div>
      </div>
    );
  }
  return (
    <form className="mt-3 space-y-2" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
      <label className="block text-sm">
        <span className="mb-1 block text-xs font-semibold">Public response</span>
        <textarea className={inputClass} rows={2} maxLength={2000} value={text} onChange={(e) => setText(e.target.value)} />
      </label>
      <MutationError error={save.error} />
      <button className={primary} disabled={save.isPending || text.trim().length < 2}>{save.isPending ? "Saving…" : item.response ? "Save response" : "Respond"}</button>
    </form>
  );
}

export function FeedbackPanel({ vendor }) {
  const [page, setPage] = useState(1);
  const [awaiting, setAwaiting] = useState(false);
  const { data, error } = useQuery({ queryKey: ["vendor-dashboard", vendor.id, "feedback", page, awaiting], queryFn: () => vendorDashboardApi.feedback(vendor.id, { page, limit: 10, awaiting }), meta: { private: true } });
  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">Responses are public. Please don&apos;t promise that food is allergen-safe; explain what is in it and how you prepare it.</p>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={awaiting} onChange={(e) => { setAwaiting(e.target.checked); setPage(1); }} />
        Only show feedback awaiting a response
      </label>
      {error && <p role="alert" className="text-sm text-destructive">{error.message}</p>}
      {data?.items.length === 0 && <p className="text-sm text-muted-foreground">{awaiting ? "Nothing awaiting a response." : "No feedback yet."}</p>}
      <ul className="space-y-3">
        {data?.items.map((f) => (
          <li key={f.id} className={panel}>
            <p className="text-xs text-muted-foreground">
              <b className="text-foreground">{f.author?.displayName ?? "Former member"}</b> · {FEEDBACK_TOPICS[f.topic]}{f.dish?.name && ` · ${f.dish.name}`} · {formatDate(f.createdAt)}
            </p>
            <p className="mt-2 whitespace-pre-line text-sm">{f.text}</p>
            <Respond key={`${f.id}-${f.response?.text ?? ""}`} vendor={vendor} item={f} />
          </li>
        ))}
      </ul>
      <Pagination meta={data?.meta} onPageChange={setPage} />
    </div>
  );
}
