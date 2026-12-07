import { Link, useParams } from "react-router";
import { ErrorState } from "@/components/common/ErrorState.jsx";
import { LoadingState } from "@/components/common/LoadingState.jsx";
import { Markdown } from "@/components/common/Markdown.jsx";
import { VerificationPanel } from "@/components/common/VerificationBadge.jsx";
import { PageHeader } from "@/components/layout/PageHeader.jsx";
import { useArticle } from "@/hooks/queries.js";
import { formatDate } from "@/lib/utils.js";
import { NotFoundPage } from "@/pages/NotFoundPage.jsx";

const RefList = ({ title, items, base }) =>
  items.length > 0 && (
    <div>
      <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">{title}</h2>
      <ul className="mt-2 flex flex-wrap gap-2">
        {items.map((r) => (
          <li key={r.slug}><Link to={`${base}/${r.slug}`} className="inline-block rounded-full border px-3 py-1 text-sm hover:border-foreground">{r.name}</Link></li>
        ))}
      </ul>
    </div>
  );

export function ArticlePage() {
  const { slug } = useParams();
  const { data: a, isLoading, error, refetch } = useArticle(slug);
  if (error?.status === 404) return <NotFoundPage />;
  return (
    <>
      <title>{a ? `${a.title} — AllergyAfrica` : "Article — AllergyAfrica"}</title>
      <PageHeader title={a?.title ?? "Article"} subtitle={a?.summary} />
      <article className="mx-auto max-w-3xl px-6 py-10">
        <Link to="/learn" className="text-sm font-semibold text-primary-ink">← All articles</Link>
        {isLoading && <LoadingState variant="detail" className="mt-6" label="Loading article…" />}
        {error && <ErrorState className="mt-6" error={error} onRetry={refetch} />}
        {a && (
          <>
            <p className="mt-4 text-xs text-muted-foreground">
              {[a.authorName, a.publishedAt && formatDate(a.publishedAt)].filter(Boolean).join(" · ")}
            </p>
            <VerificationPanel verification={a.verification} what="article" />
            <Markdown source={a.body} className="mt-4" />
            <div className="mt-10 space-y-4 border-t pt-6">
              <RefList title="Allergens" items={a.allergens} base="/allergens" />
              <RefList title="Dishes" items={a.dishes} base="/dishes" />
              <RefList title="Ingredients" items={a.ingredients} base="/ingredients" />
            </div>
          </>
        )}
      </article>
    </>
  );
}
