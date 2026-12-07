import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { notificationsApi } from "@/api/services.js";
import { ErrorState } from "@/components/common/ErrorState.jsx";
import { LoadingState } from "@/components/common/LoadingState.jsx";
import { NOTIFICATION_PREFS } from "@/features/community/constants.js";

/** Which optional notifications the member receives. */
export function NotificationPreferences() {
  const qc = useQueryClient();
  const prefs = useQuery({ queryKey: ["notifications", "preferences"], queryFn: notificationsApi.preferences, meta: { private: true } });
  const update = useMutation({
    mutationFn: notificationsApi.updatePreferences,
    onSuccess: (data) => qc.setQueryData(["notifications", "preferences"], data),
  });
  return (
    <section aria-labelledby="notification-prefs" className="rounded-2xl border p-5">
      <h2 id="notification-prefs" className="font-semibold">Tell me when</h2>
      <p className="mt-1 text-xs text-muted-foreground">Moderation decisions, report outcomes and changes to your community standing are always sent.</p>
      {prefs.isLoading ? (
        <LoadingState label="Loading settings…" />
      ) : prefs.error ? (
        <ErrorState error={prefs.error} onRetry={prefs.refetch} />
      ) : (
        <ul className="mt-3 space-y-2">
          {Object.entries(NOTIFICATION_PREFS).map(([key, label]) => (
            <li key={key}>
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={prefs.data[key] ?? true} disabled={update.isPending} onChange={(e) => update.mutate({ [key]: e.target.checked })} />
                {label}
              </label>
            </li>
          ))}
        </ul>
      )}
      {update.error && <p role="alert" className="mt-2 text-xs text-destructive">{update.error.message}</p>}
    </section>
  );
}

