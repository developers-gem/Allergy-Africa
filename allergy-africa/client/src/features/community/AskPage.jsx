import { buttonClass } from "@/components/common/button.js";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Link, useNavigate } from "react-router";
import { communityApi, contentApi } from "@/api/services.js";
import { AllergenFilter } from "@/components/common/AllergenFilter.jsx";
import { Notice } from "@/components/common/Notice.jsx";
import { Field, inputClass } from "@/components/form/Field.jsx";
import { RecordPicker } from "@/components/form/RecordPicker.jsx";
import { PageHeader } from "@/components/layout/PageHeader.jsx";
import { useAuth } from "@/context/AuthContext.jsx";
import { queryKeys, useLanguages } from "@/hooks/queries.js";
import { usePreferredLanguage } from "@/hooks/usePreferredLanguage.js";
import { ClaimCheck } from "./AiTools.jsx";
import { CATEGORIES } from "./constants.js";

/** /community/ask: a question with a topic, the answer language and optional links to the food database. */
export function AskPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const languages = useLanguages();
  const preferred = usePreferredLanguage();
  const [f, setF] = useState({ title: "", body: "", category: "dish", language: "", dish: null, ingredient: null, allergens: [] });
  const language = f.language || (languages.data?.some((l) => l.code === preferred.code) ? preferred.code : "en");
  const set = (changes) => setF((x) => ({ ...x, ...changes }));
  const ask = useMutation({
    mutationFn: () =>
      communityApi.ask({ title: f.title, body: f.body, category: f.category, language, dish: f.dish?.slug ?? null, ingredient: f.ingredient?.slug ?? null, allergens: f.allergens }),
    onSuccess: (q) => {
      qc.invalidateQueries({ queryKey: queryKeys.questions });
      navigate(`/community/questions/${q.id}`);
    },
  });
  const errors = ask.error?.fieldErrors?.() ?? {};
  const suspended = user.community?.status === "suspended";

  return (
    <>
      <title>Ask a question — AllergyAfrica</title>
      <PageHeader title="Ask the community" subtitle="Members answer from their own experience. Link the dish, ingredient or allergen so others can find your question." />
      <section className="mx-auto max-w-3xl px-6 py-10">
        {suspended && (
          <Notice tone="danger" className="mb-6" role="alert">
            A moderator has suspended you from posting{user.community.until ? ` until ${new Date(user.community.until).toLocaleDateString()}` : ""}. {user.community.reason}
          </Notice>
        )}
        {!user.emailVerified && (
          <Notice tone="warning" className="mb-6">
            Confirm your email address before posting. <Link className="underline" to="/account">Go to your account</Link>.
          </Notice>
        )}
        {user.community?.status === "premoderated" && <Notice className="mb-6">A moderator reviews your posts before they appear.</Notice>}
        <form
          noValidate
          className="space-y-5"
          onSubmit={(e) => {
            e.preventDefault();
            ask.mutate();
          }}
        >
          <Field label="Your question" hint="One clear question, e.g. Does ofe nsala usually contain crayfish?" error={errors.title}>
            <input className={inputClass} maxLength={200} value={f.title} onChange={(e) => set({ title: e.target.value })} />
          </Field>
          <Field label="More details (optional)" hint="Where you are eating, what you already know, and which allergies matter. Don't share private medical details." error={errors.body}>
            <textarea className={inputClass} rows={5} maxLength={5000} value={f.body} onChange={(e) => set({ body: e.target.value })} />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Topic" error={errors.category}>
              <select className={inputClass} value={f.category} onChange={(e) => set({ category: e.target.value })}>
                {Object.entries(CATEGORIES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </Field>
            <Field label="Answers in" hint="The language you would like answers in" error={errors.language}>
              <select className={inputClass} value={language} onChange={(e) => set({ language: e.target.value })}>
                {(languages.data ?? [{ code: "en", name: "English" }]).map((l) => <option key={l.code} value={l.code}>{l.name}</option>)}
              </select>
            </Field>
          </div>
          <fieldset className="space-y-3 rounded-2xl border p-4">
            <legend className="px-1 text-sm font-semibold">Link to our food database (optional)</legend>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <p className="mb-1 text-xs font-semibold">Dish</p>
                <RecordPicker label="Dish" placeholder="Search dishes, e.g. egusi" value={f.dish} onChange={(dish) => set({ dish })} search={(q) => contentApi.dishes({ q, limit: 8 })} />
                {errors.dish && <p className="mt-1 text-xs text-destructive">{errors.dish}</p>}
              </div>
              <div>
                <p className="mb-1 text-xs font-semibold">Ingredient</p>
                <RecordPicker label="Ingredient" placeholder="Search ingredients, e.g. iru" value={f.ingredient} onChange={(ingredient) => set({ ingredient })} search={(q) => contentApi.ingredients({ q, limit: 8 })} />
                {errors.ingredient && <p className="mt-1 text-xs text-destructive">{errors.ingredient}</p>}
              </div>
            </div>
            <div>
              <p className="mb-1 text-xs font-semibold">Allergens it's about (up to 5)</p>
              <AllergenFilter label="" groupLabel="Allergens the question is about" selected={f.allergens} onToggle={(slug) => set({ allergens: f.allergens.includes(slug) ? f.allergens.filter((s) => s !== slug) : [...f.allergens, slug].slice(0, 5) })} />
            </div>
          </fieldset>

          <ClaimCheck text={`${f.title}\n${f.body}`} />

          {ask.error && (
            <p role="alert" className="text-sm text-destructive">
              {Object.keys(errors).length ? "Please fix the highlighted fields." : ask.error.message}
            </p>
          )}
          <div className="flex items-center gap-3">
            <button className={buttonClass({ size: "lg" })} disabled={ask.isPending || suspended}>
              {ask.isPending ? "Posting…" : "Post question"}
            </button>
            <Link to="/community" className="text-sm">Cancel</Link>
          </div>
          <p className="text-xs text-muted-foreground">
            Questions that say a food is safe, repeat a dangerous allergy myth or contain links are checked by a moderator before they appear.
          </p>
        </form>
      </section>
    </>
  );
}
