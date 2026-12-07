import { useState } from "react";
import { Link } from "react-router";
import { EmptyState } from "@/components/common/EmptyState.jsx";
import { ErrorState } from "@/components/common/ErrorState.jsx";
import { LoadingState } from "@/components/common/LoadingState.jsx";
import { Pagination } from "@/components/common/Pagination.jsx";
import { VerificationBadge } from "@/components/common/VerificationBadge.jsx";
import { PageHeader } from "@/components/layout/PageHeader.jsx";
import { useArticles } from "@/hooks/queries.js";
import { ARTICLE_CATEGORY_LABELS } from "@/lib/content.js";


export function ArticlesPage() {
  const [page, setPage] = useState(1);
  const { data, isLoading, error, refetch } = useArticles({ page, limit: 12 });
  return (
    <>
      <title>Learn — AllergyAfrica</title>
      <PageHeader title="Learn" subtitle="Short guides to food allergies in African cooking. Educational only — not medical advice." />
      <section className="mx-auto max-w-4xl px-6 py-10">
        {isLoading ? (
          <LoadingState variant="cards" label="Loading articles…" />
        ) : error ? (
          <ErrorState error={error} onRetry={refetch} />
        ) : data.items.length === 0 ? (
          <EmptyState title="No articles yet" />
        ) : (
          <>
            <ul className="space-y-4">
              {data.items.map((a) => (
                <li key={a.id} className="rounded-2xl border bg-card p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs uppercase tracking-widest text-muted-foreground">
                    <span>{ARTICLE_CATEGORY_LABELS[a.category] ?? a.category}</span>
                    <VerificationBadge verification={a.verification} />
                  </div>
                  <h2 className="mt-1 font-display text-2xl"><Link to={`/learn/${a.slug}`} className="hover:underline">{a.title}</Link></h2>
                  <p className="mt-2 text-sm">{a.summary}</p>
                </li>
              ))}
            </ul>
            <Pagination meta={data.meta} onPageChange={setPage} />
          </>
        )}
      </section>
    </>
  );
}
