import { Link } from "react-router";
import { ErrorState } from "@/components/common/ErrorState.jsx";
import { LoadingState } from "@/components/common/LoadingState.jsx";
import { useAllergens } from "@/hooks/queries.js";

export function AllergenGuide() {
  const { data, isLoading, error, refetch } = useAllergens();
  return (
    <section id="allergens" aria-labelledby="allergens-heading" className="bg-muted">
      <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6 sm:py-16">
        <h2 id="allergens-heading" className="font-display text-3xl sm:text-4xl">
          Where allergens hide
        </h2>
        <p className="mt-1 text-muted-foreground">The common allergens, and the African dishes and ingredients they turn up in.</p>
        {isLoading && <LoadingState variant="cards" className="mt-8" />}
        {error && <ErrorState className="mt-8" error={error} onRetry={refetch} />}
        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {data?.map((a) => (
            <div key={a.slug} className="rounded-2xl border border-l-4 border-l-primary bg-card p-5 shadow-sm">
              <h3 className="font-display text-xl">
                <Link to={`/allergens/${a.slug}`} className="hover:underline">{a.name}</Link>
              </h3>
              <p className="mt-1 text-sm text-muted-foreground">{a.whereItHides}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
