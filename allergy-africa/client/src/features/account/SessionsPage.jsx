import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { accountApi } from "@/api/services.js";
import { ConfirmButton } from "@/components/common/ConfirmButton.jsx";
import { ErrorState } from "@/components/common/ErrorState.jsx";
import { LoadingState } from "@/components/common/LoadingState.jsx";
import { useAuth } from "@/context/AuthContext.jsx";
import { Panel } from "./AccountLayout.jsx";
import { describeDevice } from "./describeDevice.js";

const formatDateTime = (iso) => new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });

export function SessionsPage() {
  const qc = useQueryClient();
  const { endSession } = useAuth();
  const sessions = useQuery({ queryKey: ["sessions"], queryFn: accountApi.sessions, meta: { private: true } });
  const refresh = () => qc.invalidateQueries({ queryKey: ["sessions"] });
  const others = useMutation({ mutationFn: accountApi.revokeOtherSessions, onSuccess: refresh });
  const otherCount = sessions.data?.filter((s) => !s.current).length ?? 0;

  return (
    <div className="space-y-6">
      <title>Devices — AllergyAfrica</title>
      <Panel title="Where you're signed in" description="Sign out any device you don't recognise, then change your password.">
        {sessions.isLoading ? (
          <LoadingState variant="list" label="Loading devices…" />
        ) : sessions.error ? (
          <ErrorState error={sessions.error} onRetry={sessions.refetch} />
        ) : (
          <ul className="divide-y">
            {sessions.data.map((s) => (
              <li key={s.id} className="flex flex-wrap items-center justify-between gap-3 py-4">
                <div>
                  <p className="font-semibold">
                    {describeDevice(s.userAgent)}
                    {s.current && <span className="ml-2 rounded-full bg-secondary/15 px-2 py-0.5 text-xs text-secondary">This device</span>}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Last active {formatDateTime(s.lastUsedAt)} · Signed in {formatDateTime(s.createdAt)}
                    {s.ip && ` · IP ${s.ip}`}
                  </p>
                </div>
                <ConfirmButton
                  className="text-sm text-destructive"
                  confirmLabel="Confirm sign out"
                  title="Sign this device out?"
                  description="Anyone using it will need to sign in again."
                  tone="default"
                  onConfirm={async () => {
                    await accountApi.revokeSession(s.id);
                    if (s.current) endSession("You signed out of this device.");
                    else await refresh();
                  }}
                >
                  Sign out
                </ConfirmButton>
              </li>
            ))}
          </ul>
        )}
        {otherCount > 0 && (
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <button type="button" onClick={() => others.mutate()} disabled={others.isPending} className="rounded-full border px-5 py-2.5 text-sm font-semibold disabled:opacity-50">
              {others.isPending ? "Signing out…" : `Sign out ${otherCount} other device${otherCount === 1 ? "" : "s"}`}
            </button>
            {others.error && <span role="alert" className="text-sm text-destructive">{others.error.message}</span>}
          </div>
        )}
      </Panel>
    </div>
  );
}
