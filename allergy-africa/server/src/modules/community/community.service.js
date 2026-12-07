import mongoose from "mongoose";
import { ApiError } from "../../lib/ApiError.js";
import { escapeRegex, normalizeText } from "../../lib/text.js";
import { Allergen } from "../allergens/allergen.model.js";
import { Dish } from "../dishes/dish.model.js";
import { Ingredient } from "../ingredients/ingredient.model.js";
import { Language } from "../languages/language.model.js";
import { getActiveLanguage } from "../languages/language.service.js";
import { notifyLike } from "../notifications/notification.service.js";
import { User } from "../users/user.model.js";
import { assertCanParticipate, canSee, initialState, isModerator, isOwner, visibleFilter } from "./community.access.js";
import { AUTO_HOLD_REPORTS, HIGH_PRIORITY_REASONS, LIMITS } from "./community.constants.js";
import { AUTHOR, LINKS, toAnswerDto, toCommentDto, toCommunityAuthor, toQuestionDto, toQuestionSummary } from "./community.dto.js";
import { auditModeration, notifyModeration, onFirstPublished, recountAnswer, recountQuestion } from "./community.events.js";
import { Answer, AnswerLike, Comment, CommunityReport, MODELS, PostRevision, Question, SavedQuestion } from "./community.model.js";

const DAY_MS = 24 * 60 * 60 * 1000;

// ─── helpers ────────────────────────────────────────────────────────────────

export async function languageNameMap(codes) {
  const langs = await Language.find({ code: { $in: [...new Set(codes)] } }).select("code name").lean();
  return new Map(langs.map((l) => [l.code, l.name]));
}

async function assertLanguage(code) {
  if (!(await getActiveLanguage(code))) throw ApiError.validation([{ location: "body", path: "language", message: `Unknown language "${code}"` }]);
}

/** Resolves the dish / ingredient / allergen slugs a question links to. Unknown slugs are a validation error. */
async function resolveLinks({ dish, ingredient, allergens }) {
  const out = {};
  const bad = (path, message) => ApiError.validation([{ location: "body", path, message }]);
  if (dish !== undefined) {
    out.dish = dish ? (await Dish.findOne({ slug: dish, status: "published" }).select("_id").lean())?._id : null;
    if (dish && !out.dish) throw bad("dish", `No published dish "${dish}"`);
  }
  if (ingredient !== undefined) {
    out.ingredient = ingredient ? (await Ingredient.findOne({ slug: ingredient, status: "published" }).select("_id").lean())?._id : null;
    if (ingredient && !out.ingredient) throw bad("ingredient", `No published ingredient "${ingredient}"`);
  }
  if (allergens !== undefined) {
    const docs = await Allergen.find({ slug: { $in: allergens } }).select("_id slug").lean();
    const missing = allergens.filter((s) => !docs.some((d) => d.slug === s));
    if (missing.length) throw bad("allergens", `Unknown allergens: ${missing.join(", ")}`);
    out.allergens = allergens.map((s) => docs.find((d) => d.slug === s)._id);
  }
  return out;
}

const searchTextOf = (q) => normalizeText(`${q.title} ${q.body ?? ""}`);

async function loadPost(type, id, viewer, { populate = true } = {}) {
  let query = MODELS[type].findById(id);
  if (populate) query = query.populate(AUTHOR);
  if (populate && type === "question") query = query.populate(LINKS);
  const post = await query.lean();
  if (!post || !canSee(post, viewer)) throw ApiError.notFound(type === "question" ? "Question" : type === "answer" ? "Answer" : "Comment");
  return post;
}

async function loadOpenQuestion(id, viewer) {
  const q = await loadPost("question", id, viewer, { populate: false });
  if (q.status !== "published") throw ApiError.conflict("This question isn't published yet, so it can't be answered.", "QUESTION_NOT_OPEN");
  if (q.locked) throw ApiError.conflict("This discussion has been locked by a moderator.", "QUESTION_LOCKED");
  return q;
}

/** Keeps the previous text of an edited post. */
function saveRevision(type, post, editor, { byModerator = false, reason = "" } = {}) {
  return PostRevision.create({ targetType: type, target: post._id, editor: editor._id, byModerator, reason, previous: { title: post.title, body: post.body } });
}

/** Notifies and audits a post that screening (or the author's standing) held for approval. */
async function afterHold(type, post, user, holdReasons, ctx) {
  await notifyModeration(type, post, "held", { holdReasons, logger: ctx.logger });
  await auditModeration("post_held", { actor: null, type, post, ip: ctx.ip, details: { holdReasons } }, ctx.logger);
}

// ─── questions ──────────────────────────────────────────────────────────────

const SORTS = {
  latest: { createdAt: -1, _id: -1 },
  active: { lastActivityAt: -1, _id: -1 },
  unanswered: { createdAt: -1, _id: -1 },
  top: { likeTotal: -1, answerCount: -1, createdAt: -1, _id: -1 },
};

/**
 * Lists discussions. `trending` ranks recent activity (answers, helpful votes, comments, saves and
 * views), decayed by age; the other sorts are plain field orders.
 */
export async function listQuestions(query, viewer) {
  const { q, language, category, dish, ingredient, allergen, author, sort, saved, mine, page, limit } = query;
  const and = [];
  if (mine) {
    if (!viewer) throw ApiError.unauthorized();
    and.push({ author: viewer._id, status: { $ne: "deleted" } });
  } else {
    // Held and rejected posts appear in "mine" (and in moderation queues), never in the public lists.
    and.push({ status: "published" });
  }
  if (saved) {
    if (!viewer) throw ApiError.unauthorized();
    const ids = await SavedQuestion.find({ user: viewer._id }).select("question").lean();
    and.push({ _id: { $in: ids.map((s) => s.question) } });
  }
  if (author) and.push({ author: new mongoose.Types.ObjectId(String(author)) });
  if (language) and.push({ language });
  if (category) and.push({ category });
  if (q) and.push({ searchText: { $regex: escapeRegex(normalizeText(q)) } });
  if (sort === "unanswered") and.push({ answerCount: 0 });
  for (const [key, model, path] of [
    ["dish", Dish, "dish"],
    ["ingredient", Ingredient, "ingredient"],
    ["allergen", Allergen, "allergens"],
  ]) {
    const slug = { dish, ingredient, allergen }[key];
    if (!slug) continue;
    const doc = await model.findOne({ slug }).select("_id").lean();
    and.push({ [path]: doc?._id ?? null });
  }
  const filter = { $and: and };

  let items;
  let total;
  if (sort === "trending") {
    const since = new Date(Date.now() - 30 * DAY_MS);
    const trendingFilter = { $and: [...and, { lastActivityAt: { $gte: since } }] };
    [items, total] = await Promise.all([
      Question.aggregate([
        { $match: trendingFilter },
        {
          $addFields: {
            _ageHours: { $divide: [{ $subtract: ["$$NOW", "$createdAt"] }, 3_600_000] },
            _activity: { $add: [1, { $multiply: ["$answerCount", 3] }, { $multiply: ["$likeTotal", 2] }, "$commentCount", { $multiply: ["$saveCount", 2] }, { $multiply: ["$viewCount", 0.05] }] },
          },
        },
        { $addFields: { _score: { $divide: ["$_activity", { $pow: [{ $add: ["$_ageHours", 2] }, 1.3] }] } } },
        { $sort: { _score: -1, lastActivityAt: -1, _id: -1 } },
        { $skip: (page - 1) * limit },
        { $limit: limit },
        { $project: { _ageHours: 0, _activity: 0, _score: 0, searchText: 0 } },
      ]),
      Question.countDocuments(trendingFilter),
    ]);
    items = await Question.populate(items, [AUTHOR, ...LINKS]);
  } else {
    [items, total] = await Promise.all([
      Question.find(filter).sort(SORTS[sort] ?? SORTS.latest).skip((page - 1) * limit).limit(limit).populate(AUTHOR).populate(LINKS).lean(),
      Question.countDocuments(filter),
    ]);
  }
  const [names, savedIds] = await Promise.all([
    languageNameMap(items.map((i) => i.language)),
    viewer ? SavedQuestion.find({ user: viewer._id, question: { $in: items.map((i) => i._id) } }).select("question").lean() : [],
  ]);
  const savedSet = new Set(savedIds.map((s) => String(s.question)));
  return {
    items: items.map((i) => toQuestionSummary(i, viewer, { languageNames: names, saved: savedSet.has(String(i._id)) })),
    meta: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)), sort },
  };
}

const ANSWER_SORTS = { helpful: { likeCount: -1, createdAt: 1, _id: 1 }, oldest: { createdAt: 1, _id: 1 }, newest: { createdAt: -1, _id: -1 } };

/** One discussion with a page of answers, their comments and the viewer's likes. */
export async function getQuestion(id, viewer, { answerSort = "helpful", page = 1, limit = 20 } = {}, { countView = false } = {}) {
  const q = await loadPost("question", id, viewer);
  if (countView && !isOwner(q, viewer)) await Question.updateOne({ _id: q._id }, { $inc: { viewCount: 1 } });
  const answerFilter = { $and: [{ question: q._id }, visibleFilter(viewer)] };
  const [answers, total, names, saved] = await Promise.all([
    Answer.find(answerFilter).sort(ANSWER_SORTS[answerSort]).skip((page - 1) * limit).limit(limit).populate(AUTHOR).lean(),
    Answer.countDocuments(answerFilter),
    languageNameMap([q.language]),
    viewer ? SavedQuestion.exists({ user: viewer._id, question: q._id }) : null,
  ]);
  const answerIds = answers.map((a) => a._id);
  const [comments, likes] = await Promise.all([
    Comment.find({ $and: [{ answer: { $in: answerIds } }, visibleFilter(viewer)] }).sort({ createdAt: 1 }).limit(answerIds.length * LIMITS.commentsPerAnswer).populate(AUTHOR).lean(),
    viewer ? AnswerLike.find({ user: viewer._id, answer: { $in: answerIds } }).select("answer").lean() : [],
  ]);
  const liked = new Set(likes.map((l) => String(l.answer)));
  const byAnswer = new Map();
  for (const c of comments) byAnswer.set(String(c.answer), [...(byAnswer.get(String(c.answer)) ?? []), c]);
  const answerDtos = answers.map((a) => toAnswerDto(a, viewer, { liked: liked.has(String(a._id)), comments: (byAnswer.get(String(a._id)) ?? []).slice(0, LIMITS.commentsPerAnswer) }));
  const dto = toQuestionDto(q, viewer, { languageNames: names, saved: Boolean(saved), answers: answerDtos });
  if (countView && !isOwner(q, viewer)) dto.viewCount += 1;
  return { question: dto, meta: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)), answerSort } };
}

export async function createQuestion(body, user, ctx = {}) {
  await assertCanParticipate(user, { posting: true });
  await assertLanguage(body.language);
  const links = await resolveLinks(body);
  const state = initialState(user, [body.title, body.body]);
  const now = new Date();
  const q = await Question.create({
    title: body.title,
    body: body.body,
    language: body.language,
    category: body.category,
    ...links,
    author: user._id,
    status: state.status,
    screening: state.screening,
    moderation: { holdReasons: state.holdReasons },
    publishedAt: state.status === "published" ? now : null,
    lastActivityAt: now,
    searchText: searchTextOf(body),
  });
  if (state.status === "pending") await afterHold("question", q, user, state.holdReasons, ctx);
  return (await getQuestion(q._id, user)).question;
}

/**
 * Author edits. Edits are re-screened: a published post can be held again, and a rejected one
 * goes back to the approval queue. Hidden posts can't be edited (a moderator decision).
 */
async function authorEdit(type, id, changes, user, ctx) {
  await assertCanParticipate(user, { posting: true });
  const post = await loadPost(type, id, user, { populate: false });
  if (!isOwner(post, user)) throw ApiError.forbidden();
  if (!["published", "pending", "rejected"].includes(post.status)) throw ApiError.conflict("A moderator removed this post, so it can't be edited.", "POST_NOT_EDITABLE");
  const next = { ...post, ...changes };
  const state = initialState(user, type === "question" ? [next.title, next.body] : [next.body]);
  let status = state.status;
  let holdReasons = state.holdReasons;
  if (post.status === "rejected") {
    status = isModerator(user) ? "published" : "pending";
    holdReasons = isModerator(user) ? [] : [...new Set(["resubmitted", ...holdReasons])];
  } else if (post.status === "pending") {
    // Holds that editing can't clear (reports, a premoderated author) stay until a moderator decides.
    const sticky = (post.moderation?.holdReasons ?? []).filter((r) => ["reports", "resubmitted"].includes(r));
    holdReasons = [...new Set([...sticky, ...holdReasons])];
    status = holdReasons.length ? "pending" : "published";
  }
  await saveRevision(type, post, user);
  const update = {
    ...changes,
    status,
    screening: state.screening,
    "moderation.holdReasons": holdReasons,
    editedAt: new Date(),
    ...(status === "published" && !post.publishedAt ? { publishedAt: new Date() } : {}),
    ...(type === "question" ? { searchText: searchTextOf(next) } : {}),
  };
  await MODELS[type].updateOne({ _id: post._id }, update, { runValidators: true });
  const saved = { ...post, ...update };
  if (status === "pending" && post.status !== "pending") await afterHold(type, saved, user, holdReasons, ctx);
  if (status === "published" && !post.publishedAt) await onFirstPublished(type, saved, ctx);
  if (type !== "question") await recountQuestion(post.question);
  if (type === "comment") await recountAnswer(post.answer);
  return post;
}

export async function updateQuestion(id, patch, user, ctx = {}) {
  if (patch.language) await assertLanguage(patch.language);
  const { dish, ingredient, allergens, ...fields } = patch;
  const links = await resolveLinks({ dish, ingredient, allergens });
  await authorEdit("question", id, { ...fields, ...links }, user, ctx);
  return (await getQuestion(id, user)).question;
}

async function authorDelete(type, id, user) {
  const post = await loadPost(type, id, user, { populate: false });
  if (!isOwner(post, user)) throw ApiError.forbidden("Only the author can delete this. Moderators remove posts from the moderation screen, with a reason.");
  await MODELS[type].updateOne({ _id: post._id }, { status: "deleted", deletedAt: new Date() });
  if (type !== "question") await recountQuestion(post.question);
  if (type === "comment") await recountAnswer(post.answer);
  if (type === "answer") await Comment.updateMany({ answer: post._id, status: { $ne: "deleted" } }, { status: "deleted", deletedAt: new Date() });
}

export const deleteQuestion = (id, user) => authorDelete("question", id, user);

// ─── answers and comments ───────────────────────────────────────────────────

async function answerDto(id, viewer) {
  const a = await Answer.findById(id).populate(AUTHOR).lean();
  const comments = await Comment.find({ $and: [{ answer: a._id }, visibleFilter(viewer)] }).sort({ createdAt: 1 }).limit(LIMITS.commentsPerAnswer).populate(AUTHOR).lean();
  const liked = viewer ? Boolean(await AnswerLike.exists({ answer: a._id, user: viewer._id })) : false;
  return toAnswerDto(a, viewer, { liked, comments });
}

/** Creates an answer (human, or AI text shared by `user` via community.ai.js) and runs its side effects. */
export async function insertAnswer(question, { body, origin = "human", ai = null }, user, ctx = {}) {
  const state = initialState(user, [body]);
  const a = await Answer.create({
    question: question._id,
    author: user._id,
    body,
    origin,
    ai,
    status: state.status,
    screening: state.screening,
    moderation: { holdReasons: state.holdReasons },
    publishedAt: state.status === "published" ? new Date() : null,
  });
  if (state.status === "published") await onFirstPublished("answer", a, ctx);
  else await afterHold("answer", a, user, state.holdReasons, ctx);
  await recountQuestion(question._id);
  return a;
}

export async function createAnswer(questionId, body, user, ctx = {}) {
  await assertCanParticipate(user, { posting: true });
  const q = await loadOpenQuestion(questionId, user);
  const a = await insertAnswer(q, { body: body.body }, user, ctx);
  return answerDto(a._id, user);
}

export async function updateAnswer(id, body, user, ctx = {}) {
  const a = await Answer.findById(id).select("origin").lean();
  if (a?.origin === "ai") throw ApiError.conflict("AI-generated answers can't be edited. Delete it, or write your own answer.", "AI_ANSWER_NOT_EDITABLE");
  await authorEdit("answer", id, { body: body.body }, user, ctx);
  return answerDto(id, user);
}

export const deleteAnswer = (id, user) => authorDelete("answer", id, user);

export async function createComment(answerId, body, user, ctx = {}) {
  await assertCanParticipate(user, { posting: true });
  const answer = await loadPost("answer", answerId, user, { populate: false });
  if (answer.status !== "published") throw ApiError.conflict("You can comment once this answer is published.", "ANSWER_NOT_OPEN");
  await loadOpenQuestion(answer.question, user);
  const state = initialState(user, [body.body]);
  const c = await Comment.create({
    answer: answer._id,
    question: answer.question,
    author: user._id,
    body: body.body,
    status: state.status,
    screening: state.screening,
    moderation: { holdReasons: state.holdReasons },
    publishedAt: state.status === "published" ? new Date() : null,
  });
  if (state.status === "published") await onFirstPublished("comment", c, ctx);
  else await afterHold("comment", c, user, state.holdReasons, ctx);
  await Promise.all([recountAnswer(answer._id), recountQuestion(answer.question)]);
  return toCommentDto(await Comment.findById(c._id).populate(AUTHOR).lean(), user);
}

export async function updateComment(id, body, user, ctx = {}) {
  await authorEdit("comment", id, { body: body.body }, user, ctx);
  return toCommentDto(await Comment.findById(id).populate(AUTHOR).lean(), user);
}

export const deleteComment = (id, user) => authorDelete("comment", id, user);

// ─── likes and saves ────────────────────────────────────────────────────────

export async function likeAnswer(id, user, ctx = {}) {
  await assertCanParticipate(user);
  const a = await loadPost("answer", id, user, { populate: false });
  if (a.status !== "published") throw ApiError.conflict("Only published answers can be liked.", "ANSWER_NOT_OPEN");
  if (isOwner(a, user)) throw new ApiError(403, "CANNOT_LIKE_OWN", "You can't like your own answer.");
  let created = false;
  try {
    await AnswerLike.create({ answer: a._id, question: a.question, user: user._id });
    created = true;
  } catch (err) {
    if (err?.code !== 11000) throw err;
  }
  await recountAnswer(a._id);
  await recountQuestion(a.question);
  if (created) {
    const q = await Question.findById(a.question).select("title").lean();
    await notifyLike({ user: a.author, actor: user._id, question: a.question, answer: a._id, text: q?.title ?? "" }, ctx.logger);
  }
  const { likeCount } = await Answer.findById(a._id).select("likeCount").lean();
  return { liked: true, likeCount };
}

export async function unlikeAnswer(id, user) {
  const a = await loadPost("answer", id, user, { populate: false });
  await AnswerLike.deleteOne({ answer: a._id, user: user._id });
  await recountAnswer(a._id);
  await recountQuestion(a.question);
  const { likeCount } = await Answer.findById(a._id).select("likeCount").lean();
  return { liked: false, likeCount };
}

export async function saveQuestion(id, user) {
  const q = await loadPost("question", id, user, { populate: false });
  await SavedQuestion.updateOne({ user: user._id, question: q._id }, { $setOnInsert: { user: user._id, question: q._id } }, { upsert: true });
  await recountQuestion(q._id);
  return { saved: true };
}

export async function unsaveQuestion(id, user) {
  const q = await loadPost("question", id, user, { populate: false });
  await SavedQuestion.deleteOne({ user: user._id, question: q._id });
  await recountQuestion(q._id);
  return { saved: false };
}

// ─── reports ────────────────────────────────────────────────────────────────

async function reportTarget(targetType, targetId, user) {
  if (targetType === "user") {
    const target = await User.findOne({ _id: targetId, status: "active" }).select("displayName bio role").lean();
    if (!target) throw ApiError.notFound("User");
    return { post: null, author: target._id, question: null, excerpt: `${target.displayName}${target.bio ? `: ${target.bio}` : ""}` };
  }
  const post = await loadPost(targetType, targetId, user, { populate: false });
  return {
    post,
    author: post.author,
    question: targetType === "question" ? post._id : post.question,
    excerpt: (targetType === "question" ? `${post.title}\n${post.body ?? ""}` : post.body).slice(0, 400),
  };
}

/**
 * Files a report. Reports of dangerous allergy misinformation put a public "under review" warning on
 * the post at once; enough distinct reports take a post out of public view until a moderator decides.
 */
export async function createReport({ targetType, targetId, reason, details }, user, ctx = {}) {
  const { post, author, question, excerpt } = await reportTarget(targetType, targetId, user);
  if (String(author) === String(user._id)) throw ApiError.badRequest("You can't report your own posts or profile.");
  let report;
  try {
    report = await CommunityReport.create({
      targetType,
      target: targetId,
      question,
      targetAuthor: author,
      reporter: user._id,
      reason,
      details,
      excerpt,
      priority: HIGH_PRIORITY_REASONS.includes(reason) ? "high" : "normal",
    });
  } catch (err) {
    if (err?.code === 11000) throw ApiError.conflict("You have already reported this. Our moderators will review it.", "ALREADY_REPORTED");
    throw err;
  }

  if (post) {
    const model = MODELS[targetType];
    if (reason === "dangerous_misinformation" && (post.safety?.flag ?? "none") === "none") {
      await model.updateOne({ _id: post._id }, { "safety.flag": "reported", "safety.at": new Date() });
    }
    const authorUser = await User.findById(post.author).select("role").lean();
    if (post.status === "published" && !isModerator(authorUser)) {
      const reporters = await CommunityReport.distinct("reporter", { targetType, target: post._id, status: { $in: ["open", "in_review"] } });
      if (reporters.length >= AUTO_HOLD_REPORTS) {
        await model.updateOne({ _id: post._id }, { status: "pending", $addToSet: { "moderation.holdReasons": "reports" } });
        if (targetType !== "question") await recountQuestion(post.question);
        if (targetType === "comment") await recountAnswer(post.answer);
        await notifyModeration(targetType, post, "held", { holdReasons: ["reports"], logger: ctx.logger });
        await auditModeration("auto_held", { actor: null, type: targetType, post, ip: ctx.ip, details: { reports: reporters.length } }, ctx.logger);
      }
    }
  }
  return { id: String(report._id), status: report.status, priority: report.priority, message: "Thank you. Our moderators will review this." };
}

export async function myReports(user, { page, limit }) {
  const filter = { reporter: user._id };
  const [items, total] = await Promise.all([CommunityReport.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean(), CommunityReport.countDocuments(filter)]);
  return {
    items: items.map((r) => ({ id: String(r._id), targetType: r.targetType, targetId: String(r.target), questionId: r.question ? String(r.question) : null, reason: r.reason, status: r.status, excerpt: r.excerpt, createdAt: r.createdAt, handledAt: r.handledAt })),
    meta: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
  };
}

// ─── profiles ───────────────────────────────────────────────────────────────

/** Public community profile: name, bio, badge, join date, contribution counts and recent posts. */
export async function getProfile(id, viewer) {
  if (!mongoose.isValidObjectId(id)) throw ApiError.notFound("Member");
  const user = await User.findOne({ _id: id, status: "active" }).select("displayName avatar role bio createdAt").lean();
  if (!user) throw ApiError.notFound("Member");
  const [questions, answers, comments, likes, recentQuestions, recentAnswers] = await Promise.all([
    Question.countDocuments({ author: user._id, status: "published" }),
    Answer.countDocuments({ author: user._id, status: "published", origin: "human" }),
    Comment.countDocuments({ author: user._id, status: "published" }),
    Answer.aggregate([{ $match: { author: user._id, status: "published" } }, { $group: { _id: null, n: { $sum: "$likeCount" } } }]),
    activity(user._id, "questions", { page: 1, limit: 5 }, viewer),
    activity(user._id, "answers", { page: 1, limit: 5 }, viewer),
  ]);
  return {
    ...toCommunityAuthor(user),
    bio: user.bio ?? "",
    joinedAt: user.createdAt,
    isMe: Boolean(viewer) && String(viewer._id) === String(user._id),
    stats: { questions, answers, comments, likesReceived: likes[0]?.n ?? 0 },
    recentQuestions: recentQuestions.items,
    recentAnswers: recentAnswers.items,
  };
}

async function activity(userId, type, { page, limit }, viewer) {
  if (type === "questions") {
    const filter = { author: userId, status: "published" };
    const [items, total] = await Promise.all([Question.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).populate(AUTHOR).populate(LINKS).lean(), Question.countDocuments(filter)]);
    const names = await languageNameMap(items.map((i) => i.language));
    return { items: items.map((i) => toQuestionSummary(i, viewer, { languageNames: names })), meta: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) } };
  }
  const filter = { author: userId, status: "published" };
  const [items, total] = await Promise.all([Answer.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).populate("question", "title status").lean(), Answer.countDocuments(filter)]);
  return {
    items: items
      .filter((a) => a.question?.status === "published")
      .map((a) => ({ id: String(a._id), excerpt: a.body.slice(0, 240), origin: a.origin, likeCount: a.likeCount, createdAt: a.createdAt, question: { id: String(a.question._id), title: a.question.title } })),
    meta: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
  };
}

export async function getActivity(id, { type, page, limit }, viewer) {
  if (!(await User.exists({ _id: id, status: "active" }))) throw ApiError.notFound("Member");
  return activity(new mongoose.Types.ObjectId(String(id)), type, { page, limit }, viewer);
}
