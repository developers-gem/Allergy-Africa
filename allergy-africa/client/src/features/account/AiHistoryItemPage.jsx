import { useQuery } from "@tanstack/react-query";
import { Link, useParams } from "react-router";
import { aiApi } from "@/api/services.js";
import { ErrorState } from "@/components/common/ErrorState.jsx";
import { LoadingState } from "@/components/common/LoadingState.jsx";
import { AnalysisResult } from "@/features/checker/AnalysisResult.jsx";
import { MODES } from "@/features/checker/labels.js";

/** One saved AI check, with its full answer and the feedback form. */
export function AiHistoryItemPage() {
  const { id } = useParams();
  const item = useQuery({
    queryKey: ["ai-history-item", id],
    queryFn: () => aiApi.historyItem(id),
    meta: { private: true },
  });
  return (
    <div>
      <title>AI check — AllergyAfrica</title>
      <Link to="/account/ai-history" className="text-sm font-semibold text-primary-ink">
        ← All checks
      </Link>
      {item.isLoading && <LoadingState className="mt-6" label="Loading…" />}
      {item.error && (
        <ErrorState
          className="mt-6"
          error={item.error}
          title="Couldn't load this check"
          onRetry={item.error.status === 404 ? undefined : item.refetch}
        />
      )}
      {item.data && (
        <>
          <h2 className="mt-4 font-display text-3xl">{item.data.identifiedDish || "AI check"}</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {new Date(item.data.createdAt).toLocaleString()} ·{" "}
            {MODES[item.data.mode]?.label ?? item.data.mode}
          </p>
          <blockquote className="mt-3 whitespace-pre-wrap rounded-xl border-l-4 bg-muted p-4 text-sm">
            {item.data.text}
          </blockquote>
          <div className="rounded-2xl border">
            <AnalysisResult result={{ ...item.data.result, feedback: item.data.feedback }} />
          </div>
        </>
      )}
    </div>
  );
}
