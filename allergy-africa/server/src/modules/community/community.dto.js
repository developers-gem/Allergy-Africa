import { toAuthor } from "../users/user.model.js";
import { canSee, isModerator, isOwner } from "./community.access.js";
import { AI_ANSWER_NOTICE, AI_LABEL } from "./community.constants.js";

export const AUTHOR = { path: "author", select: "displayName avatar role" };
export const LINKS = [
  { path: "dish", select: "slug name" },
  { path: "ingredient", select: "slug name" },
  { path: "allergens", select: "slug name" },
];

const STAFF_BADGES = { moderator: "Moderator", admin: "Allergy Africa team", super_admin: "Allergy Africa team", content_editor: "Food knowledge team" };

/** Public author shape, with a badge for staff so readers can tell who moderates. */
export function toCommunityAuthor(user) {
  const a = toAuthor(user);
  if (!a) return null;
  return { ...a, badge: STAFF_BADGES[user.role] ?? null };
}

const ref = (doc) => (doc && typeof doc === "object" && doc.slug ? { slug: doc.slug, name: doc.name } : null);

/** Fields shared by questions, answers and comments. */
function postBase(p, viewer) {
  const own = isOwner(p, viewer);
  const mod = isModerator(viewer);
  const safety = p.safety?.flag === "reported" || p.safety?.flag === "flagged" ? { flag: p.safety.flag, note: p.safety.note || "" } : null;
  return {
    id: String(p._id),
    author: toCommunityAuthor(p.author),
    status: p.status,
    // What the automatic screening found, so readers see uncertain safety claims highlighted.
    screening: (p.screening?.flags ?? []).map((f) => ({ kind: f.kind, excerpt: f.excerpt, message: f.message })),
    safety,
    moderation:
      (own || mod) && p.status !== "published"
        ? { holdReasons: p.moderation?.holdReasons ?? [], reason: p.moderation?.reason ?? "" }
        : null,
    moderatorEdited: p.moderation?.editedAt ? { at: p.moderation.editedAt, reason: p.moderation.editReason || "" } : null,
    editedAt: p.editedAt ?? null,
    isOwn: own,
    canEdit: own && ["published", "pending", "rejected"].includes(p.status),
    canDelete: own,
    createdAt: p.createdAt,
    publishedAt: p.publishedAt ?? null,
  };
}

export function toCommentDto(c, viewer) {
  return { ...postBase(c, viewer), answerId: String(c.answer), body: c.body };
}

export function toAnswerDto(a, viewer, { liked = false, comments = [] } = {}) {
  const ai = a.origin === "ai";
  return {
    ...postBase(a, viewer),
    questionId: String(a.question),
    body: a.body,
    origin: a.origin ?? "human",
    // AI answers are always labelled, and the person who shared them is named separately.
    ai: ai ? { label: AI_LABEL, notice: AI_ANSWER_NOTICE, model: a.ai?.model ?? null, generatedAt: a.ai?.generatedAt ?? null, sharedBy: toCommunityAuthor(a.author) } : null,
    likeCount: a.likeCount ?? 0,
    liked,
    canLike: Boolean(viewer) && !isOwner(a, viewer) && a.status === "published",
    commentCount: a.commentCount ?? 0,
    comments: comments.filter((c) => canSee(c, viewer)).map((c) => toCommentDto(c, viewer)),
  };
}

export function toQuestionSummary(q, viewer, { languageNames, saved = false } = {}) {
  const base = postBase(q, viewer);
  return {
    id: base.id,
    title: q.title,
    excerpt: (q.body ?? "").slice(0, 240),
    category: q.category ?? "general",
    language: { code: q.language, name: languageNames?.get(q.language) ?? q.language },
    links: { dish: ref(q.dish), ingredient: ref(q.ingredient), allergens: (q.allergens ?? []).map(ref).filter(Boolean) },
    author: base.author,
    status: q.status,
    moderation: base.moderation,
    safety: base.safety,
    locked: Boolean(q.locked),
    answerCount: q.answerCount ?? 0,
    commentCount: q.commentCount ?? 0,
    likeTotal: q.likeTotal ?? 0,
    saveCount: q.saveCount ?? 0,
    viewCount: q.viewCount ?? 0,
    hasAiAnswer: Boolean(q.hasAiAnswer),
    saved,
    createdAt: q.createdAt,
    lastActivityAt: q.lastActivityAt ?? q.createdAt,
  };
}

export function toQuestionDto(q, viewer, { languageNames, saved = false, answers = [] } = {}) {
  const base = postBase(q, viewer);
  return {
    ...toQuestionSummary(q, viewer, { languageNames, saved }),
    ...base,
    title: q.title,
    body: q.body ?? "",
    canAnswer: Boolean(viewer) && q.status === "published" && !q.locked,
    answers,
  };
}
