import { recountAnswer, recountQuestion } from "./community.events.js";
import { Answer, Question } from "./community.model.js";
import { screenText } from "./community.screen.js";

/**
 * Upgrades community content created before Phase 8. Idempotent: only documents still carrying the old
 * statuses ("open", "closed" for questions; "visible" for answers) are changed.
 *
 *  - open → published; closed → published and locked; hidden and deleted are kept.
 *  - visible answers → published, marked as human-written.
 *  - Existing posts are screened so uncertain safety claims are highlighted, but they are not held for
 *    approval retroactively: moderators can review them from the reports and safety queues.
 *  - Categories default to "general"; counters are recomputed.
 */
export async function migrateCommunity() {
  const questions = Question.collection;
  const answers = Answer.collection;
  const oldQuestions = await questions.find({ status: { $in: ["open", "closed"] } }).toArray();
  for (const q of oldQuestions) {
    await questions.updateOne(
      { _id: q._id },
      {
        $set: {
          status: "published",
          locked: q.status === "closed",
          category: q.category ?? "general",
          publishedAt: q.publishedAt ?? q.createdAt,
          lastActivityAt: q.lastActivityAt ?? q.updatedAt ?? q.createdAt,
          screening: { flags: screenText(q.title, q.body).flags, checkedAt: new Date() },
        },
      },
    );
  }
  const oldAnswers = await answers.find({ status: "visible" }).toArray();
  for (const a of oldAnswers) {
    await answers.updateOne(
      { _id: a._id },
      { $set: { status: "published", origin: a.origin ?? "human", publishedAt: a.publishedAt ?? a.createdAt, screening: { flags: screenText(a.body).flags, checkedAt: new Date() } } },
    );
  }
  const touched = new Set([...oldQuestions.map((q) => String(q._id)), ...oldAnswers.map((a) => String(a.question))]);
  for (const a of oldAnswers) await recountAnswer(a._id);
  for (const id of touched) await recountQuestion(id);
  return { questions: oldQuestions.length, answers: oldAnswers.length };
}
