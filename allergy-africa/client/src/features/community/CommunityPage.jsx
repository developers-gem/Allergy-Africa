import { buttonClass } from "@/components/common/button.js";
import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { EmptyState } from "@/components/common/EmptyState.jsx";
import { ErrorState } from "@/components/common/ErrorState.jsx";
import { LoadingState } from "@/components/common/LoadingState.jsx";
import { Pagination } from "@/components/common/Pagination.jsx";
import { SearchInput } from "@/components/common/SearchInput.jsx";
import { SignInPrompt } from "@/components/common/SignInPrompt.jsx";
import { PageHeader } from "@/components/layout/PageHeader.jsx";
import { useAuth } from "@/context/AuthContext.jsx";
import { useAllergens, useLanguages, useQuestions } from "@/hooks/queries.js";
import { useDebouncedValue } from "@/hooks/useDebouncedValue.js";
import { cn } from "@/lib/utils.js";
import { CATEGORIES, SORTS } from "./constants.js";
import { TermExplainer } from "./AiTools.jsx";
import { QuestionCard } from "./QuestionCard.jsx";

const select = "rounded-lg border bg-background px-3 py-2 text-sm";
const chip = (on) => cn("rounded-full border px-3 py-1 text-sm", on ? "border-foreground bg-foreground text-background" : "border-border hover:border-foreground");

/** /community: search and filter discussions (kept in the URL), with latest, trending and other views. */
export function CommunityPage() {
  const { isAuthenticated, status } = useAuth();
  const [params, setParams] = useSearchParams();
  const get = (k) => params.get(k) ?? "";
  const set = (changes) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(changes)) (v ? next.set(k, v) : next.delete(k));
    if (!("page" in changes)) next.delete("page");
    setParams(next, { replace: true });
  };
  const [q, setQ] = useState(get("q"));
  const search = useDebouncedValue(q.trim());
  useEffect(() => {
    if (search !== get("q")) set({ q: search });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);

  const view = get("view") || "latest"; // a sort, or "saved" / "mine"
  const languages = useLanguages();
  const allergens = useAllergens();
  const filters = {
    q: get("q") || undefined,
    language: get("language") || undefined,
    category: get("category") || undefined,
    allergen: get("allergen") || undefined,
    dish: get("dish") || undefined,
    ingredient: get("ingredient") || undefined,
    sort: SORTS.some((s) => s.key === view) ? view : "latest",
    saved: view === "saved" ? true : undefined,
    mine: view === "mine" ? true : undefined,
    page: Number(get("page")) || 1,
    limit: 10,
  };
  const { data, isPending, isFetching, error, refetch } = useQuestions(filters, { ready: status !== "loading" });
  const views = [...SORTS, ...(isAuthenticated ? [{ key: "saved", label: "Saved" }, { key: "mine", label: "My posts" }] : [])];
  const anyFilter = ["q", "language", "category", "allergen", "dish", "ingredient"].some((k) => get(k));

  return (
    <>
      <title>Community Q&amp;A — AllergyAfrica</title>
      <PageHeader title="Community Q&A" subtitle="Ask about African dishes, ingredients and allergens, in the language you want answers in. Answers come from members and are not medical advice." />
      <section className="mx-auto max-w-5xl px-6 py-10">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <SearchInput className="min-w-[220px] flex-1" size="sm" label="Search discussions" value={q} onChange={setQ} placeholder="Search questions…" />
          {isAuthenticated ? (
            <Link to="/community/ask" className={buttonClass({ size: "lg" })}>
              + Ask a question
            </Link>
          ) : (
            <SignInPrompt label="Sign in to ask, answer or save discussions" />
          )}
        </div>

        <nav aria-label="Discussion views" className="mt-6 flex flex-wrap gap-2">
          {views.map((v) => (
            <button key={v.key} type="button" aria-pressed={view === v.key} className={chip(view === v.key)} onClick={() => set({ view: v.key === "latest" ? "" : v.key })}>
              {v.label}
            </button>
          ))}
        </nav>

        <div className="mt-4 flex flex-wrap items-center gap-3">
          <select aria-label="Language" className={select} value={get("language")} onChange={(e) => set({ language: e.target.value })}>
            <option value="">All languages</option>
            {languages.data?.map((l) => <option key={l.code} value={l.code}>{l.name}</option>)}
          </select>
          <select aria-label="Category" className={select} value={get("category")} onChange={(e) => set({ category: e.target.value })}>
            <option value="">All topics</option>
            {Object.entries(CATEGORIES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
          <select aria-label="Allergen" className={select} value={get("allergen")} onChange={(e) => set({ allergen: e.target.value })}>
            <option value="">Any allergen</option>
            {allergens.data?.map((a) => <option key={a.slug} value={a.slug}>{a.name}</option>)}
          </select>
          {(get("dish") || get("ingredient")) && (
            <span className="rounded-full bg-muted px-3 py-1 text-sm">
              About {get("dish") || get("ingredient")}
            </span>
          )}
          {anyFilter && (
            <button type="button" className="text-sm font-semibold text-primary-ink" onClick={() => { setQ(""); setParams(view === "latest" ? {} : { view }, { replace: true }); }}>
              Clear filters
            </button>
          )}
        </div>

        {get("language") && get("language") !== "en" && (
          <p className="mt-3 text-sm">
            <Link to={`/languages/${get("language")}`} className="font-semibold text-primary-ink underline">
              Allergy phrases in {languages.data?.find((l) => l.code === get("language"))?.name ?? get("language")}
            </Link>{" "}
            from our language hub.
          </p>
        )}

        <div className="mt-8 grid gap-8 lg:grid-cols-[1fr_18rem]">
          <div className="space-y-4" aria-busy={isFetching}>
            {isPending ? (
              <LoadingState variant="list" label="Loading discussions…" />
            ) : error ? (
              <ErrorState error={error} title="Couldn't load discussions" onRetry={refetch} />
            ) : data.items.length === 0 ? (
              <EmptyState title={view === "saved" ? "No saved discussions" : view === "mine" ? "You haven't posted yet" : anyFilter ? "No discussions match" : "No questions yet"}>
                {view === "saved" ? "Use Save on a discussion to keep it here." : isAuthenticated ? "Ask the first one." : "Sign in to ask the first one."}
              </EmptyState>
            ) : (
              <>
                {data.items.map((x) => <QuestionCard key={x.id} question={x} />)}
                <Pagination meta={data.meta} onPageChange={(p) => set({ page: String(p) })} />
              </>
            )}
          </div>
          <aside className="space-y-4">
            <TermExplainer />
            <p className="text-xs text-muted-foreground">
              Community and AI answers are not medical advice and never confirm that a food is safe. Always confirm ingredients with the cook, and follow your allergy plan.
            </p>
          </aside>
        </div>
      </section>
    </>
  );
}
