import mongoose from "mongoose";
import { audit } from "../audit/audit.model.js";
import { notify } from "../notifications/notification.service.js";
import { Answer, AnswerLike, Comment, Question, SavedQuestion } from "./community.model.js";

/** Recomputes a question's counters from published content (robust against any missed increment). */
export async function recountQuestion(questionId) {
  const id = new mongoose.Types.ObjectId(String(questionId));
  const [answerCount, commentCount, likes, saveCount, ai] = await Promise.all([
    Answer.countDocuments({ question: id, status: "published" }),
    Comment.countDocuments({ question: id, status: "published" }),
    Answer.aggregate([{ $match: { question: id, status: "published" } }, { $group: { _id: null, n: { $sum: "$likeCount" } } }]),
    SavedQuestion.countDocuments({ question: id }),
    Answer.exists({ question: id, origin: "ai", status: { $in: ["published", "pending"] } }),
  ]);
  await Question.updateOne({ _id: id }, { answerCount, commentCount, likeTotal: likes[0]?.n ?? 0, saveCount, hasAiAnswer: Boolean(ai) });
}

export async function recountAnswer(answerId) {
  const [likeCount, commentCount] = await Promise.all([AnswerLike.countDocuments({ answer: answerId }), Comment.countDocuments({ answer: answerId, status: "published" })]);
  await Answer.updateOne({ _id: answerId }, { likeCount, commentCount });
}

/**
 * Side effects of content becoming public for the first time: activity time and notifications
 * (question author, answer author, people who saved the discussion).
 */
export async function onFirstPublished(type, post, { logger } = {}) {
  if (type === "question") return;
  const question = await Question.findById(post.question).select("author title").lean();
  if (!question) return;
  await Question.updateOne({ _id: question._id }, { lastActivityAt: new Date() });
  if (type === "answer") {
    await notify({ user: question.author, type: "question_answered", actor: post.author, question: question._id, answer: post._id, text: question.title, data: { ai: post.origin === "ai" } }, logger);
    const savers = await SavedQuestion.find({ question: question._id, user: { $nin: [question.author, post.author] } }).select("user").lean();
    await Promise.all(savers.map((s) => notify({ user: s.user, type: "saved_question_answered", actor: post.author, question: question._id, answer: post._id, text: question.title }, logger)));
  }
  if (type === "comment") {
    const answer = await Answer.findById(post.answer).select("author").lean();
    if (answer) await notify({ user: answer.author, type: "answer_commented", actor: post.author, question: question._id, answer: answer._id, comment: post._id, text: question.title }, logger);
  }
}

/** The question title a post belongs to, for notification text. */
export async function discussionTitle(type, post) {
  if (type === "question") return post.title;
  return (await Question.findById(post.question).select("title").lean())?.title ?? "";
}

const refs = (type, post) => ({
  question: type === "question" ? post._id : post.question,
  answer: type === "answer" ? post._id : type === "comment" ? post.answer : null,
  comment: type === "comment" ? post._id : null,
});

/** Tells the author what happened to their post (held, approved, rejected, hidden, restored, edited, flagged…). */
export async function notifyModeration(type, post, action, { actor = null, reason = "", holdReasons, logger } = {}) {
  await notify(
    {
      user: post.author?._id ?? post.author,
      type: "moderation",
      actor: null, // moderators act for the team; their identity isn't shown to the author
      ...refs(type, post),
      text: await discussionTitle(type, post),
      data: { action, targetType: type, reason, ...(holdReasons ? { holdReasons } : {}), by: actor ? "moderator" : "system" },
    },
    logger,
  );
}

/** Moderation audit entry. The target is the author; details identify the post. */
export function auditModeration(action, { actor, type, post, ip, details = {} }, logger) {
  return audit(`community.${action}`, { actor: actor?._id ?? actor ?? null, target: post?.author?._id ?? post?.author ?? null, ip, details: { targetType: type, targetId: post ? String(post._id) : undefined, ...details } }, logger);
}
