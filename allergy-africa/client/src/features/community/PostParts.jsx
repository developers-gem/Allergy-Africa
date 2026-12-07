import { Link } from "react-router";
import { Avatar } from "@/components/common/Avatar.jsx";
import { LangText } from "@/components/common/LangText.jsx";
import { Notice } from "@/components/common/Notice.jsx";
import { formatDate } from "@/lib/utils.js";
import { HOLD_REASONS, SCREEN_LABELS, STATUS_LABELS } from "./constants.js";
import { highlightSegments } from "./highlight.js";

/** Text with the sentences flagged by automatic screening highlighted. */
export function Highlighted({ text, flags = [] }) {
  return highlightSegments(text ?? "", flags).map((s, i) =>
    s.flag ? (
      <mark key={i} className="rounded bg-accent/70 px-0.5 text-foreground" title={s.flag.message}>
        {s.text}
        <span className="sr-only"> ({SCREEN_LABELS[s.flag.kind]}: {s.flag.message})</span>
      </mark>
    ) : (
      <span key={i}>{s.text}</span>
    ),
  );
}

/** One note per kind of flag, explaining the highlights. Highlights mean "check this", never "this is wrong". */
export function FlagNotes({ flags = [] }) {
  const kinds = [...new Map(flags.filter((f) => f.kind !== "links").map((f) => [f.kind, f])).values()];
  if (!kinds.length) return null;
  return (
    <ul className="mt-2 space-y-0.5 text-xs text-muted-foreground" aria-label="Highlighted claims">
      {kinds.map((f) => (
        <li key={f.kind}>
          <span className="mr-1 rounded bg-accent/70 px-1 font-semibold text-foreground">{SCREEN_LABELS[f.kind]}</span>
          {f.message}
        </li>
      ))}
    </ul>
  );
}

/** Post text with flagged sentences highlighted and explained. */
export function PostBody({ text, flags = [], lang, className = "", notes = true }) {
  return (
    <div className={className}>
      <LangText lang={lang} as="p" className="whitespace-pre-line text-sm">
        <Highlighted text={text} flags={flags} />
      </LangText>
      {notes && <FlagNotes flags={flags} />}
    </div>
  );
}

/** Public warning for posts reported or flagged as dangerous allergy misinformation. */
export function SafetyBanner({ safety }) {
  if (!safety) return null;
  return (
    <Notice tone="danger" className="mt-3">
      {safety.flag === "flagged" ? (
        <>
          <b>Moderators flagged this as possible allergy misinformation.</b> {safety.note}
        </>
      ) : (
        <>
          <b>A reader reported this as possibly dangerous allergy misinformation.</b> Our moderators are reviewing it. Don&apos;t rely on it.
        </>
      )}
    </Notice>
  );
}

/** Shown to the author (and moderators) while a post is held, rejected or removed. */
export function StatusBanner({ post }) {
  if (post.status === "published" || !post.moderation) return null;
  const reasons = post.moderation.holdReasons.map((r) => HOLD_REASONS[r]).filter(Boolean);
  return (
    <Notice tone={post.status === "pending" ? "warning" : "danger"} className="mt-3" role="status">
      <b>{STATUS_LABELS[post.status]}.</b>{" "}
      {post.status === "pending" && reasons.length > 0 && <>Only you and our moderators can see it, because {reasons.join("; ")}. </>}
      {post.moderation.reason && <>Moderator&apos;s note: {post.moderation.reason} </>}
      {post.status === "rejected" && post.canEdit && "Edit it to send it back for approval."}
    </Notice>
  );
}

/** Author link with staff badge, date, and edit markers. */
export function AuthorLine({ author, date, editedAt, moderatorEdited, children }) {
  return (
    <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
      {author ? (
        <Link to={`/community/members/${author.id}`} className="flex items-center gap-1.5 font-semibold text-foreground hover:underline">
          <Avatar user={author} />
          {author.displayName}
        </Link>
      ) : (
        <span>Former member</span>
      )}
      {author?.badge && <span className="rounded-full bg-secondary/15 px-2 py-0.5 font-semibold text-secondary">{author.badge}</span>}
      <span>· {formatDate(date)}</span>
      {editedAt && <span>· edited</span>}
      {moderatorEdited && <span title={moderatorEdited.reason}>· edited by a moderator{moderatorEdited.reason ? `: ${moderatorEdited.reason}` : ""}</span>}
      {children}
    </div>
  );
}

/** The label every AI-generated text carries. */
export function AiLabel({ children = "AI-generated" }) {
  return <span className="inline-block rounded-full border border-secondary px-2 py-0.5 text-xs font-semibold uppercase tracking-wider text-secondary">{children}</span>;
}
