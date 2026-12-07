import { useState } from "react";
import { Link, useParams } from "react-router";
import { Avatar } from "@/components/common/Avatar.jsx";
import { EmptyState } from "@/components/common/EmptyState.jsx";
import { ErrorState } from "@/components/common/ErrorState.jsx";
import { LoadingState } from "@/components/common/LoadingState.jsx";
import { Pagination } from "@/components/common/Pagination.jsx";
import { PageHeader } from "@/components/layout/PageHeader.jsx";
import { useAuth } from "@/context/AuthContext.jsx";
import { cn, formatDate } from "@/lib/utils.js";
import { discussionPath } from "./constants.js";
import { useCommunityProfile, useMemberActivity } from "./hooks.js";
import { QuestionCard } from "./QuestionCard.jsx";

function AnswerExcerpt({ answer: a }) {
  return (
    <li className="rounded-2xl border bg-card p-4">
      <Link to={discussionPath(a.question.id, a.id)} className="font-semibold hover:underline">{a.question.title}</Link>
      <p className="mt-1 line-clamp-3 text-sm text-muted-foreground">{a.excerpt}</p>
      <p className="mt-2 text-xs text-muted-foreground">
        {a.origin === "ai" && <span className="mr-1 font-semibold uppercase text-secondary">AI-generated answer shared ·</span>}
        {formatDate(a.createdAt)} · {a.likeCount} found it helpful
      </p>
    </li>
  );
}

const TABS = [
  { key: "questions", label: "Questions" },
  { key: "answers", label: "Answers" },
];

/** /community/members/:id: a member's public community profile and their published posts. */
export function MemberPage() {
  const { id } = useParams();
  const { can } = useAuth();
  const [type, setType] = useState("questions");
  const [page, setPage] = useState(1);
  const profile = useCommunityProfile(id);
  const activity = useMemberActivity(id, { type, page, limit: 10 });
  const p = profile.data;

  return (
    <>
      <title>{`${p?.displayName ?? "Member"} — Community Q&A — AllergyAfrica`}</title>
      <PageHeader title={p?.displayName ?? "Community member"} subtitle={p ? `Member since ${formatDate(p.joinedAt)}` : undefined} />
      <section className="mx-auto max-w-4xl px-6 py-10">
        <Link to="/community" className="text-sm font-semibold text-primary-ink">← All discussions</Link>
        {profile.isLoading ? (
          <LoadingState label="Loading profile…" />
        ) : profile.error ? (
          <ErrorState error={profile.error} title="Couldn't load this profile" onRetry={profile.refetch} />
        ) : (
          <>
            <div className="mt-6 flex flex-wrap items-start gap-5">
              <Avatar user={p} size="lg" />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="font-display text-3xl">{p.displayName}</h2>
                  {p.badge && <span className="rounded-full bg-secondary/15 px-2 py-0.5 text-xs font-semibold text-secondary">{p.badge}</span>}
                </div>
                {p.bio ? <p className="mt-2 whitespace-pre-line text-sm">{p.bio}</p> : <p className="mt-2 text-sm text-muted-foreground">No bio yet.</p>}
                <div className="mt-3 flex flex-wrap gap-4 text-sm">
                  {p.isMe && <Link to="/account/profile" className="font-semibold text-primary-ink">Edit your bio</Link>}
                  {can("moderation:manage") && !p.isMe && <Link to={`/admin/community/members/${p.id}`} className="font-semibold text-secondary">Moderation record</Link>}
                </div>
              </div>
            </div>
            <dl className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
              {[
                ["Questions", p.stats.questions],
                ["Answers", p.stats.answers],
                ["Comments", p.stats.comments],
                ["Found helpful", p.stats.likesReceived],
              ].map(([label, n]) => (
                <div key={label} className="rounded-2xl border bg-card p-4">
                  <dt className="text-xs uppercase tracking-wider text-muted-foreground">{label}</dt>
                  <dd className="font-display text-3xl">{n}</dd>
                </div>
              ))}
            </dl>

            <div role="tablist" aria-label="Posts" className="mt-10 flex gap-2">
              {TABS.map((t) => (
                <button
                  key={t.key}
                  type="button"
                  role="tab"
                  aria-selected={type === t.key}
                  className={cn("rounded-full px-4 py-2 text-sm hover:bg-muted", type === t.key && "bg-foreground font-semibold text-background hover:bg-foreground")}
                  onClick={() => { setType(t.key); setPage(1); }}
                >
                  {t.label}
                </button>
              ))}
            </div>
            <div role="tabpanel" className="mt-4" aria-busy={activity.isFetching}>
              {activity.isLoading ? (
                <LoadingState variant="list" label="Loading posts…" />
              ) : activity.error ? (
                <ErrorState error={activity.error} onRetry={activity.refetch} />
              ) : activity.data.items.length === 0 ? (
                <EmptyState title={type === "questions" ? "No questions yet" : "No answers yet"} />
              ) : type === "questions" ? (
                <div className="space-y-4">{activity.data.items.map((q) => <QuestionCard key={q.id} question={q} />)}</div>
              ) : (
                <ul className="space-y-3">{activity.data.items.map((a) => <AnswerExcerpt key={a.id} answer={a} />)}</ul>
              )}
              <Pagination meta={activity.data?.meta} onPageChange={setPage} />
            </div>
          </>
        )}
      </section>
    </>
  );
}
