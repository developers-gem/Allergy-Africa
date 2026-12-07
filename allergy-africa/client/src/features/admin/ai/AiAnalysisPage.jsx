import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { adminApi } from "@/api/services.js";
import { ErrorState } from "@/components/common/ErrorState.jsx";
import { LoadingState } from "@/components/common/LoadingState.jsx";
import { Notice } from "@/components/common/Notice.jsx";
import { useAuth } from "@/context/AuthContext.jsx";
import { AnalysisResult } from "@/features/checker/AnalysisResult.jsx";
import { MODES } from "@/features/checker/labels.js";
import { formatDateTime } from "@/lib/utils.js";
import { ConfirmDialog } from "../ui/ConfirmDialog.jsx";
import { btnDanger } from "../ui/styles.js";

/** /admin/ai/analyses/:id: one stored check in full. The server records every view in the audit log. */
export function AiAnalysisPage() {
  const { id } = useParams();
  const { can } = useAuth();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [deleting, setDeleting] = useState(false);
  // Fetched once per visit, so a refocus doesn't record extra audit entries.
  const item = useQuery({ queryKey: ["admin-ai-analysis", id], queryFn: () => adminApi.aiAnalysis(id), staleTime: Infinity, refetchOnWindowFocus: false, meta: { private: true } });
  const remove = useMutation({
    mutationFn: (reason) => adminApi.deleteAiAnalysis(id, reason),
    onSuccess: () => {
      qc.removeQueries({ queryKey: ["admin-ai-analysis", id] });
      qc.invalidateQueries({ queryKey: ["admin-ai-analyses"] });
      navigate("/admin/ai/analyses", { replace: true });
    },
  });

  if (item.isLoading) return <LoadingState label="Loading analysis…" />;
  if (item.error) return <ErrorState error={item.error} onRetry={item.refetch} />;
  const a = item.data;
  const fmtCost = (u) => (u.cost == null ? "—" : `${u.cost} ${u.costCurrency ?? ""}`);

  return (
    <div className="space-y-6">
      <title>AI analysis — Administration — AllergyAfrica</title>
      <Link to="/admin/ai/analyses" className="text-sm underline">← All analyses</Link>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl">{a.identifiedDish || "Unidentified dish"}</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {formatDateTime(a.createdAt)} · {a.user ? <Link className="underline" to={`/admin/ai/analyses?user=${a.user.id}`}>{a.user.displayName}</Link> : "Guest"} · {MODES[a.mode]?.label ?? a.mode} · {a.model ?? "unknown model"} (prompt {a.promptVersion ?? "?"})
          </p>
        </div>
        {can("ai:manage") && <button type="button" className={btnDanger} onClick={() => setDeleting(true)}>Delete analysis</button>}
      </div>
      <Notice>Your viewing of this check has been recorded in the audit log. Use what you see here only to improve the service or deal with a report.</Notice>

      <section className="rounded-2xl border bg-card p-5">
        <h2 className="font-semibold">What was asked</h2>
        <p className="mt-2 whitespace-pre-wrap break-words text-sm">{a.text}</p>
        <dl className="mt-3 grid gap-x-6 gap-y-1 text-xs text-muted-foreground sm:grid-cols-3">
          <div><dt className="inline">Input language: </dt><dd className="inline">{a.inputLanguage || "not given"}</dd></div>
          <div><dt className="inline">Answer language: </dt><dd className="inline">{a.answerLanguage}</dd></div>
          <div><dt className="inline">Avoid list: </dt><dd className="inline">{a.avoid?.length ? a.avoid.join(", ") : "none"}</dd></div>
          {a.injectionSuspected && <div className="sm:col-span-3 text-destructive">Prompt injection suspected: the instructions in the text were ignored.</div>}
          {a.expiresAt && <div><dt className="inline">Deleted automatically: </dt><dd className="inline">{formatDateTime(a.expiresAt)}</dd></div>}
        </dl>
      </section>

      {a.feedback && (
        <section className="rounded-2xl border bg-card p-5 text-sm">
          <h2 className="font-semibold">Feedback from the person</h2>
          <p className="mt-1">{a.feedback.rating === "helpful" ? "Helpful" : "Not helpful"}{a.feedback.issues?.length ? ` · ${a.feedback.issues.join(", ")}` : ""}</p>
          {a.feedback.comment && <p className="mt-1 whitespace-pre-wrap text-muted-foreground">{a.feedback.comment}</p>}
        </section>
      )}

      {a.usage.length > 0 && (
        <section tabIndex={0} aria-label="Requests to the model" className="overflow-x-auto rounded-2xl border bg-card p-5">
          <h2 className="font-semibold">Requests to the model</h2>
          <table className="mt-2 w-full text-left text-sm">
            <thead className="text-xs text-muted-foreground"><tr><th className="py-1">Status</th><th>Latency</th><th>Tokens</th><th>Cost</th><th>Attempts</th><th>"Safe" claims removed</th></tr></thead>
            <tbody>
              {a.usage.map((u, i) => (
                <tr key={i} className="border-t">
                  <td className="py-1">{u.status}{u.errorCode ? ` (${u.errorCode})` : ""}</td>
                  <td>{u.latencyMs != null ? `${(u.latencyMs / 1000).toFixed(1)} s` : "—"}</td>
                  <td>{u.totalTokens ?? "—"}</td>
                  <td>{fmtCost(u)}</td>
                  <td>{u.attempts ?? 1}</td>
                  <td>{u.safetyClaimsRemoved ?? 0}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      <section>
        <h2 className="mb-3 font-semibold">The answer as the person saw it</h2>
        {a.result ? (
          <AnalysisResult showFeedback={false} result={{ id: a.id, saved: true, feedbackToken: null, createdAt: a.createdAt, mode: a.mode, answerLanguage: a.answerLanguage, ...a.result, personal: null }} />
        ) : (
          <p className="text-sm text-muted-foreground">No answer was stored.</p>
        )}
      </section>

      <ConfirmDialog
        open={deleting}
        tone="danger"
        title="Delete this analysis?"
        confirmLabel="Delete"
        reason={{ label: "Reason (recorded in the audit log)", min: 5, max: 300 }}
        busy={remove.isPending}
        error={remove.error}
        onCancel={() => setDeleting(false)}
        onConfirm={(reason) => remove.mutate(reason)}
      >
        <p>The check and its answer are removed permanently, including from the person&apos;s own history. Usage and cost records are kept without the link.</p>
      </ConfirmDialog>
    </div>
  );
}
