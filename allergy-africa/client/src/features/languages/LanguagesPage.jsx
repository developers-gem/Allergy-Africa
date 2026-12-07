import { useState } from "react";
import { Link, useParams } from "react-router";
import { ErrorState } from "@/components/common/ErrorState.jsx";
import { LangText } from "@/components/common/LangText.jsx";
import { LoadingState } from "@/components/common/LoadingState.jsx";
import { SearchInput } from "@/components/common/SearchInput.jsx";
import { PageHeader } from "@/components/layout/PageHeader.jsx";
import { useLanguages, useReference } from "@/hooks/queries.js";
import { useDebouncedValue } from "@/hooks/useDebouncedValue.js";
import { usePreferredLanguage } from "@/hooks/usePreferredLanguage.js";
import { cn } from "@/lib/utils.js";
import { LanguageDetail } from "./LanguageDetail.jsx";

/** Language hub: directory (search by language, dialect or place; filter by region) and one language. */
export function LanguagesPage() {
  const { code } = useParams();
  const [q, setQ] = useState("");
  const [region, setRegion] = useState("");
  const search = useDebouncedValue(q.trim(), 250);
  const languages = useLanguages("hub", { q: search || undefined, region: region || undefined });
  const reference = useReference();
  const preferred = usePreferredLanguage();
  const activeCode = code ?? (preferred.code !== "en" ? preferred.code : null) ?? languages.data?.[0]?.code;
  const regionName = (r) => reference.data?.regions.find((x) => x.code === r)?.name ?? r;

  return (
    <>
      <title>Language hub — AllergyAfrica</title>
      <PageHeader
        title="Language hub"
        subtitle="Allergy phrases, ingredient names and dish names in African languages and their dialects. Copy a phrase or show it full screen to a cook."
      />
      <section className="mx-auto grid max-w-6xl gap-8 px-6 py-10 md:grid-cols-[280px_1fr]">
        <aside aria-label="Language directory">
          <SearchInput size="sm" label="Search languages, dialects or places" value={q} onChange={setQ} placeholder="Language, dialect or country…" />
          <label className="mt-3 block text-sm">
            <span className="sr-only">Region</span>
            <select value={region} onChange={(e) => setRegion(e.target.value)} className="w-full rounded-full border bg-card px-4 py-2 text-sm">
              <option value="">All regions</option>
              {(reference.data?.regions ?? []).map((r) => (
                <option key={r.code} value={r.code}>
                  {r.name}
                </option>
              ))}
            </select>
          </label>
          {languages.isLoading && <LoadingState variant="cards" className="mt-4" />}
          {languages.error && <ErrorState className="mt-4" error={languages.error} onRetry={languages.refetch} />}
          <ul className="mt-4 space-y-1" aria-busy={languages.isFetching}>
            {(languages.data ?? []).map((l) => (
              <li key={l.code}>
                <Link
                  to={`/languages/${l.code}`}
                  aria-current={l.code === activeCode ? "page" : undefined}
                  className={cn("block w-full rounded-xl px-4 py-2.5 text-left transition", l.code === activeCode ? "bg-secondary text-primary-foreground" : "hover:bg-muted")}
                >
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="font-semibold">{l.name}</span>
                    {preferred.code === l.code && <span className="text-xs">Your language</span>}
                  </div>
                  <LangText lang={l.code} dir={l.direction} as="div" className="text-sm opacity-90">
                    {l.nativeName}
                  </LangText>
                  <div className="text-xs opacity-75">
                    {l.regions.map(regionName).join(", ") || l.areas} · {l.coverage.phrases.translated}/{l.coverage.phrases.total} phrases
                  </div>
                  {l.matchedDialects.length > 0 && <div className="mt-1 text-xs font-semibold">Dialect: {l.matchedDialects.map((d) => d.name).join(", ")}</div>}
                </Link>
              </li>
            ))}
            {languages.data?.length === 0 && <li className="px-2 text-sm text-muted-foreground">No language or dialect matches “{search}”.</li>}
          </ul>
        </aside>
        <div>{activeCode ? <LanguageDetail code={activeCode} regionName={regionName} /> : !languages.isLoading && <p className="text-muted-foreground">Choose a language.</p>}</div>
      </section>
    </>
  );
}
