import { Link } from "react-router";
import { LangText } from "@/components/common/LangText.jsx";
import { formatDate } from "@/lib/utils.js";
import { categoryLabel, STATUS_LABELS } from "./constants.js";

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** A discussion in the list: title, category, language, links to the food database and activity counts. */
export function QuestionCard({ question: q }) {
  return (
    <article className="rounded-2xl border bg-card p-5">
      <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        <span className="rounded-full bg-secondary/15 px-2 py-0.5 font-semibold text-secondary">{categoryLabel(q.category)}</span>
        <span>Answers in {q.language.name}</span>
        <span>· {q.author?.displayName ?? "Former member"}</span>
        <span>· {formatDate(q.createdAt)}</span>
        {q.locked && <span className="rounded-full bg-muted px-2 py-0.5">Locked</span>}
        {q.status !== "published" && <span className="rounded-full bg-accent px-2 py-0.5 font-semibold text-foreground">{STATUS_LABELS[q.status]}</span>}
        {q.safety && <span className="rounded-full bg-destructive/15 px-2 py-0.5 font-semibold text-destructive">{q.safety.flag === "flagged" ? "Flagged as possible misinformation" : "Reported: under review"}</span>}
      </div>
      <h2 className="mt-2 font-display text-xl">
        <Link to={`/community/questions/${q.id}`} className="hover:underline">
          <LangText lang={q.language.code}>{q.title}</LangText>
        </Link>
      </h2>
      {q.excerpt && <LangText lang={q.language.code} as="p" className="mt-1 line-clamp-2 text-sm text-muted-foreground">{q.excerpt}</LangText>}
      {(q.links.dish || q.links.ingredient || q.links.allergens.length > 0) && (
        <p className="mt-2 flex flex-wrap gap-1.5 text-xs">
          {q.links.dish && <Link to={`/dishes/${q.links.dish.slug}`} className="rounded-full border px-2 py-0.5 hover:border-foreground">{q.links.dish.name}</Link>}
          {q.links.ingredient && <Link to={`/ingredients/${q.links.ingredient.slug}`} className="rounded-full border px-2 py-0.5 hover:border-foreground">{q.links.ingredient.name}</Link>}
          {q.links.allergens.map((a) => <Link key={a.slug} to={`/allergens/${a.slug}`} className="rounded-full border px-2 py-0.5 hover:border-foreground">{a.name}</Link>)}
        </p>
      )}
      <p className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
        <span>{plural(q.answerCount, "answer")}</span>
        <span>{plural(q.likeTotal, "helpful vote")}</span>
        <span>{plural(q.commentCount, "comment")}</span>
        {q.hasAiAnswer && <span>Includes an AI-generated answer</span>}
        {q.saved && <span className="font-semibold text-foreground">Saved</span>}
      </p>
    </article>
  );
}
