import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Link, useSearchParams } from "react-router";
import { accountApi } from "@/api/services.js";
import { EmptyState } from "@/components/common/EmptyState.jsx";
import { ErrorState } from "@/components/common/ErrorState.jsx";
import { LoadingState } from "@/components/common/LoadingState.jsx";
import { Pagination } from "@/components/common/Pagination.jsx";
import { LEVEL_LABELS, SAVED_TYPES, savedKey } from "@/features/personal/constants.js";
import { useToggleSaved } from "@/features/personal/hooks.js";
import { cn, formatDate } from "@/lib/utils.js";

const BROWSE = { dish: "/dishes", ingredient: "/ingredients", vendor: "/vendors" };

function ProfileMatches({ entry }) {
  if (entry.type === "vendor") {
    const s = entry.item.avoidSummary;
    if (!s) return null;
    const contains = s.declared_contains + s.usually_contains;
    return (
      <p className="mt-2 text-xs">
        {contains > 0 && <span className="mr-2 rounded-full bg-destructive/15 px-2 py-0.5 font-semibold text-destructive">{contains} dish{contains === 1 ? "" : "es"} with allergens from your profile</span>}
        {s.declared_may_contain > 0 && <span className="mr-2 rounded-full bg-accent px-2 py-0.5">{s.declared_may_contain} may contain them</span>}
        {s.not_provided > 0 && <span className="rounded-full border px-2 py-0.5">{s.not_provided} without allergen information</span>}
      </p>
    );
  }
  if (!entry.profileMatches.length) return <p className="mt-2 text-xs text-muted-foreground">Nothing from your allergy profile is listed for this in our database. That doesn&apos;t make it safe: ask the cook.</p>;
  return (
    <p className="mt-2 flex flex-wrap gap-1.5 text-xs" aria-label="Matches with your allergy profile">
      {entry.profileMatches.map((m) => (
        <span key={m.slug} className="rounded-full bg-destructive/15 px-2 py-0.5 font-semibold text-destructive">
          {m.name}{m.level ? `: ${LEVEL_LABELS[m.level] ?? m.level.replace("_", " ")}` : ""} · in your profile
        </span>
      ))}
    </p>
  );
}

function SavedEntry({ entry, type }) {
  const toggle = useToggleSaved(type);
  const name = entry.item?.name ?? `This ${SAVED_TYPES[type].noun}`;
  return (
    <li className="flex flex-wrap items-start justify-between gap-3 rounded-2xl border bg-card p-4">
      <div className="min-w-0 flex-1">
        {entry.available ? (
          <Link to={SAVED_TYPES[type].path(entry.item)} className="font-semibold hover:underline">{name}</Link>
        ) : (
          <span className="font-semibold text-muted-foreground">No longer available</span>
        )}
        {entry.item?.description && <p className="mt-0.5 line-clamp-2 text-sm text-muted-foreground">{entry.item.description}</p>}
        {entry.item?.city && <p className="mt-0.5 text-sm text-muted-foreground">{entry.item.city}{entry.item.country ? `, ${entry.item.country.name}` : ""}</p>}
        {entry.available && <ProfileMatches entry={entry} />}
        <p className="mt-1 text-xs text-muted-foreground">Saved {formatDate(entry.savedAt)}</p>
      </div>
      <button type="button" className="text-xs font-semibold text-destructive disabled:opacity-50" disabled={toggle.isPending} onClick={() => toggle.mutate({ id: entry.id, saved: true })} aria-label={`Remove ${name}`}>
        Remove
      </button>
    </li>
  );
}

/** /account/saved: saved dishes and ingredients, and favourite vendors, checked against the allergy profile. */
export function SavedPage() {
  const [params, setParams] = useSearchParams();
  const type = SAVED_TYPES[params.get("type")] ? params.get("type") : "dish";
  const page = Number(params.get("page")) || 1;
  const list = useQuery({ queryKey: [...savedKey(type), "list", page], queryFn: () => accountApi.saved({ type, page, limit: 20 }), placeholderData: keepPreviousData, meta: { private: true } });

  return (
    <div className="space-y-5">
      <title>Saved — AllergyAfrica</title>
      <div role="tablist" aria-label="Saved items" className="flex flex-wrap gap-2">
        {Object.entries(SAVED_TYPES).map(([k, t]) => (
          <button
            key={k}
            type="button"
            role="tab"
            aria-selected={type === k}
            className={cn("rounded-full border px-4 py-1.5 text-sm", type === k ? "border-foreground bg-foreground font-semibold text-background" : "hover:border-foreground")}
            onClick={() => setParams({ type: k }, { replace: true })}
          >
            {t.label}
          </button>
        ))}
      </div>
      <div role="tabpanel" aria-busy={list.isFetching}>
        {list.isLoading ? (
          <LoadingState label="Loading…" />
        ) : list.error ? (
          <ErrorState error={list.error} onRetry={list.refetch} />
        ) : list.data.items.length === 0 ? (
          <EmptyState title={`No saved ${SAVED_TYPES[type].label.toLowerCase()}`}>
            <Link to={BROWSE[type]} className="underline">Browse {SAVED_TYPES[type].label.toLowerCase().replace("favourite ", "")}</Link> and use the save button.
          </EmptyState>
        ) : (
          <ul className="space-y-3">{list.data.items.map((e) => <SavedEntry key={e.id} entry={e} type={type} />)}</ul>
        )}
        <Pagination meta={list.data?.meta} onPageChange={(p) => setParams({ type, page: String(p) }, { replace: true })} />
      </div>
    </div>
  );
}
