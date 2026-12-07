import { Link, useParams, useSearchParams } from "react-router";
import { ErrorState } from "@/components/common/ErrorState.jsx";
import { LoadingState } from "@/components/common/LoadingState.jsx";
import { PageHeader } from "@/components/layout/PageHeader.jsx";
import { typeLabel } from "@/features/vendors/constants.js";
import { cn } from "@/lib/utils.js";
import { DetailsForm } from "./DetailsForm.jsx";
import { DishesPanel } from "./DishesPanel.jsx";
import { FeedbackPanel } from "./FeedbackPanel.jsx";
import { ImagesPanel } from "./ImagesPanel.jsx";
import { useOwnVendor } from "./hooks.js";
import { StatusPill } from "./shared.jsx";
import { StatusPanel } from "./StatusPanel.jsx";

const TABS = [
  { key: "status", label: "Status" },
  { key: "details", label: "Business details" },
  { key: "dishes", label: "Dishes and allergens" },
  { key: "images", label: "Photos" },
  { key: "feedback", label: "Feedback" },
];

/** /vendor-dashboard/:id — one business. Ownership is checked by the API on every request. */
export function ManageVendorPage() {
  const { id } = useParams();
  const [params, setParams] = useSearchParams();
  const tab = TABS.some((t) => t.key === params.get("tab")) ? params.get("tab") : "status";
  const { data: v, isLoading, error, refetch } = useOwnVendor(id);

  if (isLoading) return <LoadingState className="mx-auto max-w-5xl px-6 py-16" label="Loading your listing…" />;
  if (error) return <ErrorState className="mx-auto max-w-5xl px-6 py-16" error={error} onRetry={refetch} />;

  return (
    <>
      <title>{`${v.name} — Vendor dashboard`}</title>
      <PageHeader title={v.name} subtitle={`${typeLabel(v.type)} · ${v.city}${v.country ? `, ${v.country.name}` : ""}`} />
      <section className="mx-auto max-w-5xl px-6 py-10">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link to="/vendor-dashboard" className="text-sm font-semibold text-primary-ink">← Your businesses</Link>
          <div className="flex items-center gap-3">
            <StatusPill status={v.listing.status} />
            <Link to={`/vendors/${v.slug}`} className="text-sm font-semibold text-primary-ink">{v.listing.status === "approved" ? "View public listing" : "Preview listing"}</Link>
          </div>
        </div>
        <nav aria-label="Listing sections" className="mt-6 flex flex-wrap gap-2" role="tablist">
          {TABS.map((t) => (
            <button
              key={t.key}
              type="button"
              role="tab"
              aria-selected={tab === t.key}
              onClick={() => setParams({ tab: t.key }, { replace: true })}
              className={cn("rounded-full px-4 py-2 text-sm hover:bg-muted", tab === t.key && "bg-foreground font-semibold text-background hover:bg-foreground")}
            >
              {t.label}
            </button>
          ))}
        </nav>
        <div className="mt-6" role="tabpanel">
          {tab === "status" && <StatusPanel vendor={v} goTo={(key) => setParams({ tab: key }, { replace: true })} />}
          {tab === "details" && <DetailsForm key={v.id} vendor={v} />}
          {tab === "dishes" && <DishesPanel vendor={v} />}
          {tab === "images" && <ImagesPanel vendor={v} />}
          {tab === "feedback" && <FeedbackPanel vendor={v} />}
        </div>
      </section>
    </>
  );
}
