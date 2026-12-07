import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Link, useNavigate } from "react-router";
import { languageAdminApi } from "@/api/services.js";
import { ErrorState } from "@/components/common/ErrorState.jsx";
import { LangText } from "@/components/common/LangText.jsx";
import { LoadingState } from "@/components/common/LoadingState.jsx";
import { useAuth } from "@/context/AuthContext.jsx";
import { LanguageForm } from "./LanguageForm.jsx";
import { button, pct } from "./ui.js";

function Coverage({ label, c }) {
  return (
    <div className="text-xs">
      <div className="flex justify-between gap-2">
        <span>{label}</span>
        <span className="tabular-nums">
          {c.translated}/{c.total}
        </span>
      </div>
      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden="true">
        <div className="h-full bg-secondary" style={{ width: `${pct(c.translated, c.total)}%` }} />
      </div>
      <div className="mt-0.5 text-muted-foreground">
        {c.approved} approved · {c.nativeVerified} native-checked{c.aiUnreviewed ? ` · ${c.aiUnreviewed} AI-unreviewed` : ""}
      </div>
    </div>
  );
}

/** Languages with translation coverage; admins add languages here. */
export function AdminLanguagesPage() {
  const { can } = useAuth();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [adding, setAdding] = useState(false);
  const list = useQuery({ queryKey: ["admin-languages"], queryFn: languageAdminApi.list, meta: { private: true } });
  const create = useMutation({
    mutationFn: languageAdminApi.create,
    onSuccess: (lang) => {
      qc.invalidateQueries({ queryKey: ["admin-languages"] });
      qc.invalidateQueries({ queryKey: ["languages"] });
      navigate(`/admin/languages/${lang.code}`);
    },
  });
  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-3xl">Languages</h2>
          <p className="text-sm text-muted-foreground">Coverage counts phrases, ingredients and dishes with at least one translation that isn&apos;t rejected.</p>
        </div>
        <div className="flex gap-2">
          <Link to="/admin/languages/phrases" className={button}>
            Allergy phrases
          </Link>
          {can("language:manage") && (
            <button type="button" className={button} onClick={() => setAdding((s) => !s)} aria-expanded={adding}>
              {adding ? "Close" : "+ Add language"}
            </button>
          )}
        </div>
      </div>
      {adding && (
        <div className="mt-4 rounded-2xl border-2 border-primary p-5">
          <h3 className="mb-3 font-display text-xl">New language</h3>
          <LanguageForm onSubmit={(body) => create.mutate(body)} pending={create.isPending} error={create.error} submitLabel="Add language" />
        </div>
      )}
      {list.isLoading && <LoadingState className="mt-6" />}
      {list.error && <ErrorState className="mt-6" error={list.error} onRetry={list.refetch} />}
      <ul className="mt-6 grid gap-3 md:grid-cols-2">
        {list.data?.map((l) => (
          <li key={l.code} className="rounded-2xl border p-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <Link to={`/admin/languages/${l.code}`} className="font-semibold text-primary-ink underline">
                  {l.name}
                </Link>{" "}
                <LangText lang={l.code} dir={l.direction} className="text-muted-foreground">
                  {l.nativeName}
                </LangText>
                <div className="text-xs text-muted-foreground">
                  {l.code} · {l.dialects.length} dialects · {l.reviewerCount} reviewer{l.reviewerCount === 1 ? "" : "s"}
                  {!l.isActive && " · inactive"}
                  {l.flags.aiAnswers && " · AI answers"}
                </div>
              </div>
              {l.coverage.phrases.missing > 0 && (
                <Link to={`/admin/languages/${l.code}?state=missing`} className="rounded-full bg-accent px-2.5 py-0.5 text-xs text-accent-foreground">
                  {l.coverage.phrases.missing} phrases missing
                </Link>
              )}
            </div>
            <div className="mt-3 grid gap-3 sm:grid-cols-3">
              <Coverage label="Phrases" c={l.coverage.phrases} />
              <Coverage label="Ingredients" c={l.coverage.ingredients} />
              <Coverage label="Dishes" c={l.coverage.dishes} />
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
