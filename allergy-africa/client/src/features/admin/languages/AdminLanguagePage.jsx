import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useParams, useSearchParams } from "react-router";
import { languageAdminApi } from "@/api/services.js";
import { ErrorState } from "@/components/common/ErrorState.jsx";
import { LangText } from "@/components/common/LangText.jsx";
import { LoadingState } from "@/components/common/LoadingState.jsx";
import { useAuth } from "@/context/AuthContext.jsx";
import { cn } from "@/lib/utils.js";
import { DialectsPanel } from "./DialectsPanel.jsx";
import { LanguageForm } from "./LanguageForm.jsx";
import { ReviewersPanel } from "./ReviewersPanel.jsx";
import { TranslationsPanel } from "./TranslationsPanel.jsx";

const TABS = [
  ["translations", "Translations"],
  ["dialects", "Dialects"],
  ["reviewers", "Reviewers"],
  ["settings", "Settings"],
];

/** One language: translations and review, dialects, reviewers and settings. */
export function AdminLanguagePage() {
  const { code } = useParams();
  const [params, setParams] = useSearchParams();
  const { user, can } = useAuth();
  const qc = useQueryClient();
  const tab = TABS.some(([k]) => k === params.get("tab")) ? params.get("tab") : "translations";
  const detail = useQuery({ queryKey: ["admin-language", code], queryFn: () => languageAdminApi.get(code), meta: { private: true } });
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["admin-language", code] });
    qc.invalidateQueries({ queryKey: ["admin-languages"] });
    qc.invalidateQueries({ queryKey: ["languages"] });
    qc.invalidateQueries({ queryKey: ["language", code] });
  };
  const save = useMutation({ mutationFn: (body) => languageAdminApi.update(code, body), onSuccess: refresh });

  if (detail.isLoading) return <LoadingState />;
  if (detail.error) return <ErrorState error={detail.error} title={detail.error.status === 404 ? "Language not found" : "Couldn't load this language"} onRetry={detail.refetch} />;
  const lang = detail.data;
  const canManage = can("language:manage");
  const reviewer = can("translation:verify") ? (lang.reviewers.find((r) => r.user.id === user.id) ?? null) : null;
  const c = lang.coverage;

  return (
    <div>
      <Link to="/admin/languages" className="text-sm text-primary-ink underline">
        ← All languages
      </Link>
      <h2 className="mt-2 font-display text-3xl">
        {lang.name}{" "}
        <LangText lang={lang.code} dir={lang.direction} className="text-xl text-muted-foreground">
          {lang.nativeName}
        </LangText>
      </h2>
      <p className="text-sm text-muted-foreground">
        Phrases {c.phrases.translated}/{c.phrases.total} ({c.phrases.missing} missing, {c.phrases.approved} approved, {c.phrases.nativeVerified} native-checked, {c.phrases.aiUnreviewed} AI-unreviewed) · Ingredients{" "}
        {c.ingredients.translated}/{c.ingredients.total} · Dishes {c.dishes.translated}/{c.dishes.total}
      </p>
      <p className="mt-1 text-sm">
        {reviewer ? `You review ${lang.name}${reviewer.nativeSpeaker ? " as a native speaker" : ""}.` : `You are not a ${lang.name} reviewer, so you can add and edit translations but not approve them.`}
      </p>
      <div role="tablist" aria-label={`${lang.name} administration`} className="mt-4 flex flex-wrap gap-1 border-b">
        {TABS.map(([key, label]) => (
          <button
            key={key}
            role="tab"
            type="button"
            aria-selected={tab === key}
            onClick={() => setParams(key === "translations" ? {} : { tab: key }, { replace: true })}
            className={cn("-mb-px border-b-2 px-4 py-2 text-sm font-semibold", tab === key ? "border-primary" : "border-transparent text-muted-foreground")}
          >
            {label}
          </button>
        ))}
      </div>
      <div role="tabpanel" className="mt-5">
        {tab === "translations" && <TranslationsPanel language={lang} me={user.id} reviewer={reviewer} canManage={canManage} />}
        {tab === "dialects" && <DialectsPanel language={lang} canManage={canManage} onChanged={refresh} />}
        {tab === "reviewers" && <ReviewersPanel language={lang} canManage={canManage} onChanged={refresh} />}
        {tab === "settings" &&
          (canManage ? (
            <>
              <LanguageForm key={lang.version} language={lang} onSubmit={(body) => save.mutate(body)} pending={save.isPending} error={save.error} submitLabel="Save settings" />
              {save.isSuccess && <p className="mt-2 text-sm text-secondary">Saved.</p>}
            </>
          ) : (
            <p className="text-sm text-muted-foreground">Only administrators can change language settings.</p>
          ))}
      </div>
    </div>
  );
}
