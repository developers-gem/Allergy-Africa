import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useId, useState } from "react";
import { adminApi } from "@/api/services.js";
import { ErrorState } from "@/components/common/ErrorState.jsx";
import { LoadingState } from "@/components/common/LoadingState.jsx";
import { Notice } from "@/components/common/Notice.jsx";
import { FormError, inputClass } from "@/components/form/Field.jsx";
import { useAuth } from "@/context/AuthContext.jsx";
import { formatDateTime } from "@/lib/utils.js";
import { AdminPageHeader } from "./ui/AdminUi.jsx";
import { ConfirmDialog } from "./ui/ConfirmDialog.jsx";
import { btnPrimary } from "./ui/styles.js";

const SWITCHES = [
  ["registrationOpen", "New sign-ups", "When off, nobody can create an account (staff can still create accounts in Users)."],
  ["vendorRegistrationOpen", "Vendor registrations", "When off, members can't register new businesses. Existing listings are unchanged."],
  ["communityPostingOpen", "Community posting", "When off, members can read and save discussions but can't post or edit. Moderators can still post."],
  ["aiChecksEnabled", "AI features", "When off, the AI checker and community AI tools stop. The food database keeps working."],
];

const toForm = (s) => ({
  registrationOpen: s.registrationOpen,
  vendorRegistrationOpen: s.vendorRegistrationOpen,
  communityPostingOpen: s.communityPostingOpen,
  aiChecksEnabled: s.aiChecksEnabled,
  aiDailyCostLimit: s.aiDailyCostLimit === null ? "" : String(s.aiDailyCostLimit),
  announcement: { ...s.announcement },
});

/** /admin/settings: platform-wide switches. Everyone with settings:view can read; only super admins change them. */
export function AdminSettingsPage() {
  const { can } = useAuth();
  const editable = can("system:configure");
  const qc = useQueryClient();
  const settings = useQuery({ queryKey: ["admin-settings"], queryFn: adminApi.settings, meta: { private: true } });
  const [f, setF] = useState(null);
  const [confirming, setConfirming] = useState(false);
  const ids = { limit: useId(), message: useId(), tone: useId(), link: useId() };
  useEffect(() => {
    if (settings.data) setF(toForm(settings.data));
  }, [settings.data]);

  const save = useMutation({
    mutationFn: () =>
      adminApi.saveSettings({
        version: settings.data.version,
        ...Object.fromEntries(SWITCHES.map(([k]) => [k, f[k]])),
        aiDailyCostLimit: f.aiDailyCostLimit === "" ? null : Number(f.aiDailyCostLimit),
        announcement: { active: f.announcement.active, message: f.announcement.message, tone: f.announcement.tone, link: f.announcement.link },
      }),
    onSuccess: (data) => {
      setConfirming(false);
      qc.setQueryData(["admin-settings"], data);
      qc.invalidateQueries({ queryKey: ["public-settings"] });
      qc.invalidateQueries({ queryKey: ["ai-status"] });
    },
  });

  if (settings.isLoading || (!f && !settings.error)) return <LoadingState label="Loading settings…" />;
  if (settings.error) return <ErrorState error={settings.error} onRetry={settings.refetch} />;
  const s = settings.data;
  const changes = [
    ...SWITCHES.filter(([k]) => f[k] !== s[k]).map(([k, label]) => `${label}: ${f[k] ? "on" : "off"}`),
    ...(String(s.aiDailyCostLimit ?? "") !== f.aiDailyCostLimit ? [`AI daily limit: ${f.aiDailyCostLimit === "" ? "server default" : f.aiDailyCostLimit}`] : []),
    ...(JSON.stringify(s.announcement) !== JSON.stringify(f.announcement) ? [`Site banner: ${f.announcement.active ? "shown" : "hidden"}`] : []),
  ];
  const limitValid = f.aiDailyCostLimit === "" || (Number(f.aiDailyCostLimit) >= 0 && Number.isFinite(Number(f.aiDailyCostLimit)));

  return (
    <div className="space-y-6">
      <title>Platform settings — Administration — AllergyAfrica</title>
      <AdminPageHeader
        title="Platform settings"
        description="Switches that apply to the whole platform and are enforced by the server. Every change is recorded in the audit log with the old and new values."
      />
      {!editable && <Notice>Only super administrators can change these settings. You can see them because you are an administrator.</Notice>}
      <p className="text-xs text-muted-foreground">
        {s.updatedAt ? `Last changed ${formatDateTime(s.updatedAt)}${s.updatedBy ? ` by ${s.updatedBy.displayName}` : ""}.` : "Never changed: the defaults apply."}
      </p>

      <form
        className="space-y-6"
        onSubmit={(e) => {
          e.preventDefault();
          if (changes.length && limitValid) setConfirming(true);
        }}
      >
        <fieldset disabled={!editable} className="space-y-3 rounded-2xl border bg-card p-5">
          <legend className="px-1 font-semibold">Features</legend>
          {SWITCHES.map(([key, label, hint]) => (
            <label key={key} className="flex items-start gap-3">
              <input type="checkbox" className="mt-1" checked={f[key]} onChange={(e) => setF({ ...f, [key]: e.target.checked })} />
              <span>
                <span className="font-semibold">{label}</span> <span className="text-xs text-muted-foreground">({f[key] ? "on" : "off"})</span>
                <span className="block text-sm text-muted-foreground">{hint}</span>
              </span>
            </label>
          ))}
        </fieldset>

        <fieldset disabled={!editable} className="space-y-2 rounded-2xl border bg-card p-5">
          <legend className="px-1 font-semibold">AI spending limit</legend>
          <label htmlFor={ids.limit} className="text-sm">Daily limit over the last 24 hours{s.serverDefaults.aiCostCurrency ? ` (${s.serverDefaults.aiCostCurrency})` : ""}</label>
          <input id={ids.limit} type="number" min="0" step="0.01" className={`${inputClass} max-w-xs`} value={f.aiDailyCostLimit} aria-invalid={!limitValid} onChange={(e) => setF({ ...f, aiDailyCostLimit: e.target.value })} placeholder={`Server default: ${s.serverDefaults.aiDailyCostLimit || "no limit"}`} />
          <p className="text-xs text-muted-foreground">Leave empty to use the server&apos;s setting ({s.serverDefaults.aiDailyCostLimit || "no limit"}). 0 means no limit. AI requests stop for everyone when the limit is reached.</p>
        </fieldset>

        <fieldset disabled={!editable} className="space-y-3 rounded-2xl border bg-card p-5">
          <legend className="px-1 font-semibold">Site banner</legend>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={f.announcement.active} onChange={(e) => setF({ ...f, announcement: { ...f.announcement, active: e.target.checked } })} />
            Show a banner at the top of every public page
          </label>
          <div>
            <label htmlFor={ids.message} className="text-sm font-semibold">Message</label>
            <textarea id={ids.message} rows={2} maxLength={300} className={inputClass} value={f.announcement.message} onChange={(e) => setF({ ...f, announcement: { ...f.announcement, message: e.target.value } })} />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor={ids.tone} className="text-sm font-semibold">Style</label>
              <select id={ids.tone} className={inputClass} value={f.announcement.tone} onChange={(e) => setF({ ...f, announcement: { ...f.announcement, tone: e.target.value } })}>
                <option value="info">Information</option>
                <option value="warning">Warning</option>
              </select>
            </div>
            <div>
              <label htmlFor={ids.link} className="text-sm font-semibold">Link (optional, a page on this site)</label>
              <input id={ids.link} className={inputClass} value={f.announcement.link} placeholder="/learn/eating-out" onChange={(e) => setF({ ...f, announcement: { ...f.announcement, link: e.target.value } })} />
            </div>
          </div>
        </fieldset>

        {editable && (
          <div className="flex items-center gap-3">
            <button type="submit" className={btnPrimary} disabled={!changes.length || !limitValid}>Review and save</button>
            {!changes.length && <span className="text-sm text-muted-foreground">No changes.</span>}
            {save.isSuccess && !changes.length && <span role="status" className="text-sm">Saved.</span>}
          </div>
        )}
        {!confirming && <FormError error={save.error} />}
      </form>

      <ConfirmDialog open={confirming} title="Save platform settings?" confirmLabel="Save" busy={save.isPending} error={save.error} onCancel={() => setConfirming(false)} onConfirm={() => save.mutate()}>
        <p>These changes apply to everyone within a few seconds:</p>
        <ul className="list-disc pl-5">{changes.map((c) => <li key={c}>{c}</li>)}</ul>
      </ConfirmDialog>
    </div>
  );
}
