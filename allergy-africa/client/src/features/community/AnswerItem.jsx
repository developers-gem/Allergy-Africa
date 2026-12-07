import { buttonClass } from "@/components/common/button.js";
import { useId, useState } from "react";
import { Link } from "react-router";
import { communityApi } from "@/api/services.js";
import { ConfirmButton } from "@/components/common/ConfirmButton.jsx";
import { inputClass } from "@/components/form/Field.jsx";
import { useAuth } from "@/context/AuthContext.jsx";
import { cn } from "@/lib/utils.js";
import { TranslateButton } from "./AiTools.jsx";
import { useDiscussionMutation } from "./hooks.js";
import { AiLabel, AuthorLine, PostBody, SafetyBanner, StatusBanner } from "./PostParts.jsx";
import { ReportButton } from "./ReportButton.jsx";

/** Inline edit form for an answer or comment body. */
function EditBody({ initial, label, max, onSave, onCancel, pending, error }) {
  const id = useId();
  const [body, setBody] = useState(initial);
  return (
    <form className="mt-2 space-y-2" onSubmit={(e) => { e.preventDefault(); onSave(body); }}>
      <label htmlFor={id} className="sr-only">{label}</label>
      <textarea id={id} className={inputClass} rows={3} maxLength={max} value={body} onChange={(e) => setBody(e.target.value)} />
      {error && <p role="alert" className="text-xs text-destructive">{error.message}</p>}
      <div className="flex gap-3 text-sm">
        <button className={buttonClass({ size: "sm" })} disabled={pending || body.trim().length < 2}>Save</button>
        <button type="button" className="text-xs" onClick={onCancel}>Cancel</button>
      </div>
    </form>
  );
}

function CommentItem({ comment: c, question, canModerate }) {
  const { isAuthenticated } = useAuth();
  const [editing, setEditing] = useState(false);
  const save = useDiscussionMutation(question.id, (body) => communityApi.updateComment(c.id, { body }), { onSuccess: () => setEditing(false) });
  const qc = useDiscussionMutation(question.id, () => communityApi.removeComment(c.id));
  return (
    <li id={`comment-${c.id}`} className="border-l-2 pl-3">
      {editing ? (
        <EditBody initial={c.body} label="Edit your comment" max={1000} onSave={(body) => save.mutate(body)} onCancel={() => setEditing(false)} pending={save.isPending} error={save.error} />
      ) : (
        <PostBody text={c.body} flags={c.screening} lang={question.language.code} />
      )}
      <StatusBanner post={c} />
      <SafetyBanner safety={c.safety} />
      <AuthorLine author={c.author} date={c.createdAt} editedAt={c.editedAt} moderatorEdited={c.moderatorEdited}>
        {c.canEdit && !editing && <button type="button" className="font-semibold text-primary-ink" onClick={() => setEditing(true)}>Edit</button>}
        {c.canDelete && <ConfirmButton title="Delete this comment?" onConfirm={() => qc.mutateAsync()} />}
        {isAuthenticated && !c.isOwn && <ReportButton targetType="comment" targetId={c.id} />}
        {canModerate && <Link className="font-semibold text-secondary" to={`/admin/community/posts/comment/${c.id}`}>Moderate</Link>}
      </AuthorLine>
    </li>
  );
}

/** One answer: AI label when AI-generated, highlighted claims, helpful votes, comments and actions. */
export function AnswerItem({ answer: a, question, languages }) {
  const { isAuthenticated, can } = useAuth();
  const canModerate = can("moderation:manage");
  const [editing, setEditing] = useState(false);
  const [commenting, setCommenting] = useState(false);
  const [comment, setComment] = useState("");
  const commentId = useId();
  const like = useDiscussionMutation(question.id, () => (a.liked ? communityApi.unlike(a.id) : communityApi.like(a.id)));
  const save = useDiscussionMutation(question.id, (body) => communityApi.updateAnswer(a.id, { body }), { onSuccess: () => setEditing(false) });
  const remove = useDiscussionMutation(question.id, () => communityApi.removeAnswer(a.id));
  const post = useDiscussionMutation(question.id, () => communityApi.comment(a.id, { body: comment }), {
    onSuccess: () => {
      setComment("");
      setCommenting(false);
    },
  });
  const ai = a.origin === "ai";

  return (
    <article id={`answer-${a.id}`} aria-label={ai ? "AI-generated answer" : `Answer by ${a.author?.displayName ?? "a former member"}`} className={cn("rounded-2xl border p-5", ai && "border-2 border-accent")}>
      {ai && (
        <div className="mb-3">
          <AiLabel>AI-generated · not medical advice</AiLabel>
          <p className="mt-1 text-xs text-muted-foreground">
            Shared by {a.ai.sharedBy?.displayName ?? "a member"}{a.ai.model ? ` · ${a.ai.model}` : ""}. {a.ai.notice}
          </p>
        </div>
      )}
      {editing ? (
        <EditBody initial={a.body} label="Edit your answer" max={5000} onSave={(body) => save.mutate(body)} onCancel={() => setEditing(false)} pending={save.isPending} error={save.error} />
      ) : (
        <PostBody text={a.body} flags={a.screening} lang={question.language.code} />
      )}
      <StatusBanner post={a} />
      <SafetyBanner safety={a.safety} />

      <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
        <AuthorLine author={ai ? null : a.author} date={a.createdAt} editedAt={a.editedAt} moderatorEdited={a.moderatorEdited}>
          {ai && <span>· AI answer</span>}
        </AuthorLine>
        <div className="flex flex-wrap items-center gap-3 text-xs">
          {a.status === "published" && (
            <button
              type="button"
              aria-pressed={a.liked}
              disabled={!a.canLike || like.isPending}
              title={!isAuthenticated ? "Sign in to vote" : a.isOwn ? "You can't vote for your own answer" : undefined}
              onClick={() => like.mutate()}
              className={cn("rounded-full border px-3 py-1 font-semibold disabled:cursor-default disabled:opacity-70", a.liked ? "border-secondary bg-secondary text-primary-foreground" : "hover:border-foreground")}
            >
              Helpful · {a.likeCount}
            </button>
          )}
          {a.canEdit && !ai && !editing && <button type="button" className="font-semibold text-primary-ink" onClick={() => setEditing(true)}>Edit</button>}
          {a.canDelete && <ConfirmButton title="Delete this answer?" onConfirm={() => remove.mutateAsync()} />}
          {isAuthenticated && !a.isOwn && <ReportButton targetType="answer" targetId={a.id} />}
          <TranslateButton targetType="answer" id={a.id} languages={languages} />
          {canModerate && <Link className="font-semibold text-secondary" to={`/admin/community/posts/answer/${a.id}`}>Moderate</Link>}
        </div>
      </div>
      {like.error && <p role="alert" className="mt-2 text-xs text-destructive">{like.error.message}</p>}

      {(a.comments.length > 0 || (isAuthenticated && question.canAnswer && a.status === "published")) && (
        <div className="mt-4 rounded-xl bg-muted/50 p-3">
          {a.comments.length > 0 && (
            <ul className="space-y-3" aria-label="Comments">
              {a.comments.map((c) => <CommentItem key={c.id} comment={c} question={question} canModerate={canModerate} />)}
            </ul>
          )}
          {isAuthenticated && question.canAnswer && a.status === "published" &&
            (commenting ? (
              <form className="mt-3 space-y-2" onSubmit={(e) => { e.preventDefault(); post.mutate(); }}>
                <label htmlFor={commentId} className="sr-only">Your comment</label>
                <textarea id={commentId} className={inputClass} rows={2} maxLength={1000} value={comment} onChange={(e) => setComment(e.target.value)} placeholder="Add a comment or ask a follow-up…" />
                {post.error && <p role="alert" className="text-xs text-destructive">{post.error.message}</p>}
                <div className="flex gap-3">
                  <button className={buttonClass({ size: "sm" })} disabled={post.isPending || comment.trim().length < 2}>Post comment</button>
                  <button type="button" className="text-xs" onClick={() => setCommenting(false)}>Cancel</button>
                </div>
              </form>
            ) : (
              <button type="button" className="mt-2 text-xs font-semibold text-primary-ink" onClick={() => setCommenting(true)}>Add a comment</button>
            ))}
        </div>
      )}
    </article>
  );
}
