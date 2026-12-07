import { buttonClass } from "@/components/common/button.js";
import { useId, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router";
import { communityApi } from "@/api/services.js";
import { ConfirmButton } from "@/components/common/ConfirmButton.jsx";
import { ErrorState } from "@/components/common/ErrorState.jsx";
import { LangText } from "@/components/common/LangText.jsx";
import { LoadingState } from "@/components/common/LoadingState.jsx";
import { Notice } from "@/components/common/Notice.jsx";
import { Pagination } from "@/components/common/Pagination.jsx";
import { SignInPrompt } from "@/components/common/SignInPrompt.jsx";
import { Field, inputClass } from "@/components/form/Field.jsx";
import { PageHeader } from "@/components/layout/PageHeader.jsx";
import { useAuth } from "@/context/AuthContext.jsx";
import { useLanguages } from "@/hooks/queries.js";
import { AiSuggestion, ClaimCheck, TermExplainer, TranslateButton } from "./AiTools.jsx";
import { AnswerItem } from "./AnswerItem.jsx";
import { categoryLabel, CATEGORIES } from "./constants.js";
import { useDiscussionMutation, useQuestion } from "./hooks.js";
import { AuthorLine, FlagNotes, Highlighted, PostBody, SafetyBanner, StatusBanner } from "./PostParts.jsx";
import { ReportButton } from "./ReportButton.jsx";

function EditQuestion({ question: q, onDone }) {
  const [f, setF] = useState({ title: q.title, body: q.body, category: q.category });
  const save = useDiscussionMutation(q.id, () => communityApi.updateQuestion(q.id, f), { onSuccess: onDone });
  const errors = save.error?.fieldErrors?.() ?? {};
  return (
    <form className="space-y-3" noValidate onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
      <Field label="Question" error={errors.title}><input className={inputClass} maxLength={200} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></Field>
      <Field label="Details" error={errors.body}><textarea className={inputClass} rows={4} maxLength={5000} value={f.body} onChange={(e) => setF({ ...f, body: e.target.value })} /></Field>
      <Field label="Topic">
        <select className={inputClass} value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })}>
          {Object.entries(CATEGORIES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </Field>
      {save.error && !Object.keys(errors).length && <p role="alert" className="text-sm text-destructive">{save.error.message}</p>}
      <div className="flex gap-3">
        <button className={buttonClass()} disabled={save.isPending}>Save changes</button>
        <button type="button" className="text-sm" onClick={onDone}>Cancel</button>
      </div>
    </form>
  );
}

function AnswerForm({ question }) {
  const id = useId();
  const [body, setBody] = useState("");
  const post = useDiscussionMutation(question.id, () => communityApi.answer(question.id, { body }), { onSuccess: () => setBody("") });
  return (
    <form className="mt-8 space-y-3 rounded-2xl border-2 border-primary p-5" onSubmit={(e) => { e.preventDefault(); if (body.trim().length >= 2) post.mutate(); }}>
      <label htmlFor={id} className="block font-display text-xl">Your answer</label>
      <p className="text-xs text-muted-foreground">Share what you know, in {question.language.name} if you can. Say what dishes usually contain rather than calling food safe, and remind people to ask the cook.</p>
      <textarea id={id} className={inputClass} rows={4} maxLength={5000} placeholder={`Write your answer in ${question.language.name}…`} value={body} onChange={(e) => setBody(e.target.value)} />
      <ClaimCheck text={body} />
      {post.error && <p role="alert" className="text-sm text-destructive">{post.error.message}</p>}
      {post.data?.status === "pending" && <Notice tone="warning" role="status">Your answer is waiting for moderator approval. Only you can see it until then.</Notice>}
      <button disabled={post.isPending || body.trim().length < 2} className="rounded-full bg-primary px-5 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-50">
        {post.isPending ? "Posting…" : "Post answer"}
      </button>
    </form>
  );
}

/** /community/questions/:id: the full discussion. */
export function QuestionPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { isAuthenticated, can } = useAuth();
  const [params, setParams] = useSearchParams();
  const answerSort = params.get("sort") ?? "helpful";
  const page = Number(params.get("page")) || 1;
  const { data, isPending, error, refetch } = useQuestion(id, { answerSort, page, limit: 20 });
  const languages = useLanguages();
  const [editing, setEditing] = useState(false);
  const save = useDiscussionMutation(id, () => (data.question.saved ? communityApi.unsave(id) : communityApi.save(id)));
  const remove = useDiscussionMutation(id, () => communityApi.removeQuestion(id), { onSuccess: () => navigate("/community") });

  if (isPending || error)
    return (
      <>
        <PageHeader title="Community Q&A" />
        <section className="mx-auto max-w-4xl px-6 py-10">
          {isPending ? <LoadingState variant="list" label="Loading discussion…" /> : <ErrorState error={error} title="Couldn't load this discussion" onRetry={refetch} />}
        </section>
      </>
    );
  const { question: q, meta } = data;
  const langs = languages.data ?? [{ code: "en", name: "English" }];

  return (
    <>
      <title>{`${q.title} — Community Q&A — AllergyAfrica`}</title>
      <PageHeader title={<LangText lang={q.language.code}><Highlighted text={q.title} flags={q.screening} /></LangText>} />
      <section className="mx-auto max-w-4xl px-6 py-10">
        <Link to="/community" className="text-sm font-semibold text-primary-ink">← All discussions</Link>
        <article className="mt-4" aria-label="Question">
          <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            <Link to={`/community?category=${q.category}`} className="rounded-full bg-secondary/15 px-2 py-0.5 font-semibold text-secondary">{categoryLabel(q.category)}</Link>
            <Link to={`/community?language=${q.language.code}`}>Answers in {q.language.name}</Link>
            <span>· {q.viewCount} views</span>
          </div>
          {editing ? (
            <div className="mt-4"><EditQuestion question={q} onDone={() => setEditing(false)} /></div>
          ) : (
            <>
              {q.body && <PostBody className="mt-3" text={q.body} flags={q.screening} lang={q.language.code} notes={false} />}
              <FlagNotes flags={q.screening} />
            </>
          )}
          <StatusBanner post={q} />
          <SafetyBanner safety={q.safety} />
          {(q.links.dish || q.links.ingredient || q.links.allergens.length > 0) && (
            <p className="mt-3 flex flex-wrap gap-1.5 text-xs">
              <span className="text-muted-foreground">About:</span>
              {q.links.dish && <Link to={`/dishes/${q.links.dish.slug}`} className="rounded-full border px-2 py-0.5 hover:border-foreground">{q.links.dish.name}</Link>}
              {q.links.ingredient && <Link to={`/ingredients/${q.links.ingredient.slug}`} className="rounded-full border px-2 py-0.5 hover:border-foreground">{q.links.ingredient.name}</Link>}
              {q.links.allergens.map((a) => <Link key={a.slug} to={`/allergens/${a.slug}`} className="rounded-full border px-2 py-0.5 hover:border-foreground">{a.name}</Link>)}
            </p>
          )}
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            <AuthorLine author={q.author} date={q.createdAt} editedAt={q.editedAt} moderatorEdited={q.moderatorEdited} />
            <div className="flex flex-wrap items-center gap-3 text-xs">
              {isAuthenticated && (
                <button type="button" aria-pressed={q.saved} className={buttonClass({ variant: "outline", size: "sm" })} onClick={() => save.mutate()} disabled={save.isPending}>
                  {q.saved ? "Saved ✓" : "Save"}
                </button>
              )}
              {q.canEdit && !editing && <button type="button" className="font-semibold text-primary-ink" onClick={() => setEditing(true)}>Edit</button>}
              {q.canDelete && <ConfirmButton title="Delete this question?" description="Its answers and comments are removed too. This can't be undone." onConfirm={() => remove.mutateAsync()} />}
              {isAuthenticated && !q.isOwn && <ReportButton targetType="question" targetId={q.id} />}
              <TranslateButton targetType="question" id={q.id} languages={langs} />
              {can("moderation:manage") && <Link className="font-semibold text-secondary" to={`/admin/community/posts/question/${q.id}`}>Moderate</Link>}
            </div>
          </div>
        </article>

        {q.locked && <Notice className="mt-6">A moderator locked this discussion. It can't get new answers or comments.</Notice>}
        {q.language.code !== "en" && (
          <p className="mt-4 text-sm">
            <Link to={`/languages/${q.language.code}`} className="font-semibold text-primary-ink underline">Allergy phrases in {q.language.name}</Link> from our language hub.
          </p>
        )}

        <div className="mt-10 flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-display text-2xl">{meta.total} {meta.total === 1 ? "answer" : "answers"}</h2>
          <label className="text-sm">
            <span className="mr-2">Sort by</span>
            <select className="rounded-lg border bg-background px-2 py-1" value={answerSort} onChange={(e) => setParams({ sort: e.target.value }, { replace: true })}>
              <option value="helpful">Most helpful</option>
              <option value="oldest">Oldest first</option>
              <option value="newest">Newest first</option>
            </select>
          </label>
        </div>
        <p className="mt-2 text-xs text-muted-foreground">Answers are shared experience, not medical advice. Nothing here confirms that a food is safe for you: always confirm ingredients with the cook.</p>
        <div className="mt-4 space-y-4">
          {q.answers.map((a) => <AnswerItem key={a.id} answer={a} question={q} languages={langs} />)}
          {q.answers.length === 0 && <p className="text-sm text-muted-foreground">No answers yet.</p>}
        </div>
        <Pagination meta={meta} onPageChange={(p) => setParams({ sort: answerSort, page: String(p) }, { replace: true })} />

        {isAuthenticated && q.status === "published" && !q.locked && <AiSuggestion question={q} />}
        {q.canAnswer ? (
          <AnswerForm question={q} />
        ) : (
          !isAuthenticated && (
            <div className="mt-8">
              <SignInPrompt label="Sign in to answer, comment, vote or save this discussion" />
            </div>
          )
        )}
        <div className="mt-10 max-w-md">
          <TermExplainer language={q.language.code} />
        </div>
      </section>
    </>
  );
}
