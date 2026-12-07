import { Link } from "react-router";
import { ErrorState } from "@/components/common/ErrorState.jsx";
import { LoadingState } from "@/components/common/LoadingState.jsx";
import { VerificationBadge } from "@/components/common/VerificationBadge.jsx";
import { PageHeader } from "@/components/layout/PageHeader.jsx";
import { useAllergens } from "@/hooks/queries.js";

export function AllergensPage() {
  const { data, isLoading, error, refetch } = useAllergens();
  return (
    <>
      <title>Allergens — AllergyAfrica</title>
      <PageHeader title="Allergens" subtitle="What each allergen is, where it hides in African cooking and what to look for on labels." />
      <section className="mx-auto max-w-5xl px-6 py-10">
        {isLoading && <LoadingState variant="cards" count={6} label="Loading allergens…" />}
        {error && <ErrorState error={error} onRetry={refetch} />}
        {data && (
          <ul className="grid gap-4 sm:grid-cols-2">
            {data.map((a) => (
              <li key={a.slug} className="rounded-2xl border bg-card p-5">
                <div className="flex items-start justify-between gap-2">
                  <h2 className="font-display text-2xl">
                    <Link to={`/allergens/${a.slug}`} className="hover:underline">{a.name}</Link>
                  </h2>
                  <VerificationBadge verification={a.verification} />
                </div>
                <p className="mt-2 text-sm">{a.description || a.whereItHides}</p>
                {a.description && a.whereItHides && <p className="mt-2 text-xs text-muted-foreground">{a.whereItHides}</p>}
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
