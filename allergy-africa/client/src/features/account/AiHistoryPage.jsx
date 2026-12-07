import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Link } from "react-router";
import { aiApi } from "@/api/services.js";
import { ConfirmButton } from "@/components/common/ConfirmButton.jsx";
import { EmptyState } from "@/components/common/EmptyState.jsx";
import { ErrorState } from "@/components/common/ErrorState.jsx";
import { LoadingState } from "@/components/common/LoadingState.jsx";
import { Pagination } from "@/components/common/Pagination.jsx";
import { MODES } from "@/features/checker/labels.js";
import { cn } from "@/lib/utils.js";

const when = (iso) =>
  new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });

/** The signed-in user's saved AI checks: open, rate or delete them. */
export function AiHistoryPage() {
  const [page, setPage] = useState(1);
  const qc = useQueryClient();
  const history = useQuery({
    queryKey: ["ai-history", page],
    queryFn: () => aiApi.history({ page, limit: 10 }),
    placeholderData: keepPreviousData,
    meta: { private: true },
  });
  const refresh = () => qc.invalidateQueries({ queryKey: ["ai-history"] });
  const remove = useMutation({ mutationFn: aiApi.deleteHistoryItem, onSuccess: refresh });
  const clear = useMutation({
    mutationFn: aiApi.clearHistory,
    onSuccess: () => (setPage(1), refresh()),
  });

  return (
    <div>
      <title>AI checks — AllergyAfrica</title>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-display text-3xl">Your AI checks</h2>
        {history.data?.meta.total > 0 && (
          <ConfirmButton
            onConfirm={() => clear.mutate()}
            confirmLabel="Delete all checks"
            title="Delete all saved checks?"
            className="text-sm font-semibold text-destructive"
          >
            Delete all
          </ConfirmButton>
        )}
      </div>
      <p className="mt-1 text-sm text-muted-foreground">
        Checks you saved from the AI allergen checker. Only you can see them.
      </p>
      {(remove.error || clear.error) && (
        <ErrorState className="mt-4" error={remove.error ?? clear.error} title="Couldn't delete" />
      )}
      {history.isLoading && <LoadingState variant="list" className="mt-6" label="Loading your checks…" />}
      {history.error && (
        <ErrorState
          className="mt-6"
          error={history.error}
          title="Couldn't load your checks"
          onRetry={history.refetch}
        />
      )}
      {history.data?.items.length === 0 && (
        <EmptyState className="mt-6" title="No saved checks yet">
          <Link to="/checker" className="font-semibold text-primary-ink underline">
            Check a dish
          </Link>{" "}
          and it will appear here.
        </EmptyState>
      )}
      {history.data?.items.length > 0 && (
        <>
          <ul className="mt-6 divide-y rounded-2xl border">
            {history.data.items.map((h) => (
              <li key={h.id} className="flex flex-wrap items-start justify-between gap-3 p-4">
                <div className="min-w-0 flex-1">
                  <Link
                    to={`/account/ai-history/${h.id}`}
                    className="font-semibold hover:underline"
                  >
                    {h.identifiedDish || h.text}
                  </Link>
                  <p className="truncate text-sm text-muted-foreground">{h.text}</p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {when(h.createdAt)} · {MODES[h.mode]?.label ?? h.mode} · answer in{" "}
                    {h.answerLanguage}
                    {h.feedback && (
                      <> · rated {h.feedback.rating === "helpful" ? "helpful" : "not helpful"}</>
                    )}
                  </p>
                  <div className="mt-2 flex flex-wrap gap-1">
                    {h.emergency && (
                      <span className="rounded-full bg-destructive px-2 py-0.5 text-xs text-destructive-foreground">
                        Reaction reported
                      </span>
                    )}
                    {h.allergens.map((a) => (
                      <span
                        key={a.name}
                        className={cn(
                          "rounded-full border px-2 py-0.5 text-xs",
                          a.likelihood === "high" && "border-destructive",
                          a.matchesAvoidList && "bg-destructive/10",
                        )}
                      >
                        {a.name}
                      </span>
                    ))}
                  </div>
                </div>
                <ConfirmButton
                  onConfirm={() => remove.mutate(h.id)}
                  confirmLabel="Confirm delete"
                  title="Delete this check?"
                />
              </li>
            ))}
          </ul>
          <Pagination meta={history.data.meta} onPageChange={setPage} />
        </>
      )}
    </div>
  );
}
