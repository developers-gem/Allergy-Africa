import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Link, useSearchParams } from "react-router";
import { communityApi } from "@/api/services.js";
import { EmptyState } from "@/components/common/EmptyState.jsx";
import { ErrorState } from "@/components/common/ErrorState.jsx";
import { LoadingState } from "@/components/common/LoadingState.jsx";
import { Pagination } from "@/components/common/Pagination.jsx";
import { useAuth } from "@/context/AuthContext.jsx";
import { QuestionCard } from "@/features/community/QuestionCard.jsx";
import { queryKeys } from "@/hooks/queries.js";
import { cn } from "@/lib/utils.js";

const VIEWS = { mine: "Your questions", saved: "Saved discussions" };

/** /account/community: the member's questions (any status) and saved discussions. */
export function CommunityActivityPage() {
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const view = params.get("view") === "saved" ? "saved" : "mine";
  const page = Number(params.get("page")) || 1;
  const filters = { [view]: true, page, limit: 10 };
  const list = useQuery({ queryKey: [...queryKeys.questions, filters], queryFn: () => communityApi.list(filters), placeholderData: keepPreviousData });

  return (
    <div className="space-y-5">
      <title>Your community activity — AllergyAfrica</title>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div role="tablist" aria-label="Community" className="flex flex-wrap gap-2">
          {Object.entries(VIEWS).map(([k, label]) => (
            <button key={k} type="button" role="tab" aria-selected={view === k} onClick={() => setParams(k === "mine" ? {} : { view: k }, { replace: true })}
              className={cn("rounded-full border px-4 py-1.5 text-sm", view === k ? "border-foreground bg-foreground font-semibold text-background" : "hover:border-foreground")}>
              {label}
            </button>
          ))}
        </div>
        <div className="flex gap-3 text-sm font-semibold">
          <Link to={`/community/members/${user.id}`} className="text-primary-ink underline">Your public profile</Link>
          <Link to="/community/ask" className="text-primary-ink underline">Ask a question</Link>
        </div>
      </div>
      <div role="tabpanel" aria-busy={list.isFetching}>
        {list.isLoading ? (
          <LoadingState label="Loading…" />
        ) : list.error ? (
          <ErrorState error={list.error} onRetry={list.refetch} />
        ) : list.data.items.length === 0 ? (
          <EmptyState title={view === "mine" ? "You haven't asked anything yet" : "No saved discussions"}>
            <Link to="/community" className="underline">Visit the community</Link>
          </EmptyState>
        ) : (
          <div className="space-y-4">{list.data.items.map((q) => <QuestionCard key={q.id} question={q} />)}</div>
        )}
        <Pagination meta={list.data?.meta} onPageChange={(p) => setParams({ ...(view === "saved" ? { view } : {}), page: String(p) }, { replace: true })} />
      </div>
    </div>
  );
}
