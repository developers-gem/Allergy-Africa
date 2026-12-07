import { sendCsv } from "../../lib/csv.js";
import { Router } from "express";
import { authenticateUser, authorizePermission, optionalAuthentication, requireVerifiedEmail } from "../../middleware/auth.js";
import { validate } from "../../middleware/validate.js";
import * as ai from "./community.ai.js";
import * as mod from "./community.moderation.js";
import { screenText } from "./community.screen.js";
import * as service from "./community.service.js";
import * as v from "./community.validation.js";

/**
 * Community Q&A.
 *   /questions   discussions, answers, saves, AI answer suggestions
 *   /answers     edits, likes and comments on answers
 *   /comments    edits of comments
 *   /community   reports, member profiles, screening and AI tools
 *   /admin/community  moderation (moderation:manage)
 * Posting needs community:post and a confirmed email; a moderator's suspension blocks it (community.access.js).
 */

const ctx = (req) => ({ logger: req.log, ip: req.ip });
const aiDeps = ({ gateway, config, logger }, req) => ({ gateway, config, logger: req.log ?? logger, user: req.user ?? null, requestId: req.id ?? null });
const post = [authenticateUser, authorizePermission("community:post"), requireVerifiedEmail];

export function questionRoutes(deps) {
  const { limiters } = deps;
  const router = Router();
  router.get("/", optionalAuthentication, validate({ query: v.listQuestionsQuery }), async (req, res) => {
    const { items, meta } = await service.listQuestions(req.valid.query, req.user);
    res.json({ data: items, meta });
  });
  router.get("/:id", optionalAuthentication, validate({ params: v.idParams, query: v.questionQuery }), async (req, res) => {
    const { question, meta } = await service.getQuestion(req.valid.params.id, req.user, req.valid.query, { countView: req.valid.query.page === 1 });
    res.json({ data: question, meta });
  });
  router.post("/", ...post, limiters.writes, validate({ body: v.questionBody }), async (req, res) =>
    res.status(201).json({ data: await service.createQuestion(req.valid.body, req.user, ctx(req)) }),
  );
  router.patch("/:id", ...post, limiters.writes, validate({ params: v.idParams, body: v.questionPatchBody }), async (req, res) =>
    res.json({ data: await service.updateQuestion(req.valid.params.id, req.valid.body, req.user, ctx(req)) }),
  );
  router.delete("/:id", authenticateUser, validate({ params: v.idParams }), async (req, res) => {
    await service.deleteQuestion(req.valid.params.id, req.user);
    res.status(204).end();
  });
  router.post("/:id/answers", ...post, limiters.writes, validate({ params: v.idParams, body: v.answerBody }), async (req, res) =>
    res.status(201).json({ data: await service.createAnswer(req.valid.params.id, req.valid.body, req.user, ctx(req)) }),
  );
  router.put("/:id/save", authenticateUser, validate({ params: v.idParams }), async (req, res) => res.json({ data: await service.saveQuestion(req.valid.params.id, req.user) }));
  router.delete("/:id/save", authenticateUser, validate({ params: v.idParams }), async (req, res) => res.json({ data: await service.unsaveQuestion(req.valid.params.id, req.user) }));
  router.post("/:id/ai-suggestion", authenticateUser, limiters.ai, validate({ params: v.idParams }), async (req, res) =>
    res.json({ data: await ai.suggestAnswer(req.valid.params.id, aiDeps(deps, req)) }),
  );
  router.post("/:id/ai-suggestions/:suggestionId/share", ...post, limiters.writes, validate({ params: v.suggestionParams }), async (req, res) =>
    res.status(201).json({ data: await ai.shareSuggestion(req.valid.params.id, req.valid.params.suggestionId, req.user, ctx(req)) }),
  );
  return router;
}

export function answerRoutes({ limiters }) {
  const router = Router();
  router.patch("/:id", ...post, limiters.writes, validate({ params: v.idParams, body: v.answerBody }), async (req, res) =>
    res.json({ data: await service.updateAnswer(req.valid.params.id, req.valid.body, req.user, ctx(req)) }),
  );
  router.delete("/:id", authenticateUser, validate({ params: v.idParams }), async (req, res) => {
    await service.deleteAnswer(req.valid.params.id, req.user);
    res.status(204).end();
  });
  router.put("/:id/like", authenticateUser, limiters.writes, validate({ params: v.idParams }), async (req, res) => res.json({ data: await service.likeAnswer(req.valid.params.id, req.user, ctx(req)) }));
  router.delete("/:id/like", authenticateUser, validate({ params: v.idParams }), async (req, res) => res.json({ data: await service.unlikeAnswer(req.valid.params.id, req.user) }));
  router.post("/:id/comments", ...post, limiters.writes, validate({ params: v.idParams, body: v.commentBody }), async (req, res) =>
    res.status(201).json({ data: await service.createComment(req.valid.params.id, req.valid.body, req.user, ctx(req)) }),
  );
  return router;
}

export function commentRoutes({ limiters }) {
  const router = Router();
  router.patch("/:id", ...post, limiters.writes, validate({ params: v.idParams, body: v.commentBody }), async (req, res) =>
    res.json({ data: await service.updateComment(req.valid.params.id, req.valid.body, req.user, ctx(req)) }),
  );
  router.delete("/:id", authenticateUser, validate({ params: v.idParams }), async (req, res) => {
    await service.deleteComment(req.valid.params.id, req.user);
    res.status(204).end();
  });
  return router;
}

export function communityRoutes(deps) {
  const { limiters } = deps;
  const router = Router();
  router.post("/reports", authenticateUser, limiters.writes, validate({ body: v.reportBody }), async (req, res) =>
    res.status(201).json({ data: await service.createReport(req.valid.body, req.user, ctx(req)) }),
  );
  router.get("/reports/mine", authenticateUser, validate({ query: v.pageOnlyQuery }), async (req, res) => {
    const { items, meta } = await service.myReports(req.user, req.valid.query);
    res.json({ data: items, meta });
  });
  router.get("/users/:id", optionalAuthentication, validate({ params: v.idParams }), async (req, res) => res.json({ data: await service.getProfile(req.valid.params.id, req.user) }));
  router.get("/users/:id/activity", optionalAuthentication, validate({ params: v.idParams, query: v.activityQuery }), async (req, res) => {
    const { items, meta } = await service.getActivity(req.valid.params.id, req.valid.query, req.user);
    res.json({ data: items, meta });
  });
  // Automatic screening of a draft (no AI): what would be highlighted or held.
  router.post("/screen", optionalAuthentication, limiters.writes, validate({ body: v.screenBody }), (req, res) => res.json({ data: screenText(req.valid.body.text) }));
  router.post("/ai/explain", optionalAuthentication, limiters.ai, validate({ body: v.explainBody }), async (req, res) => res.json({ data: await ai.explainTerm(req.valid.body, aiDeps(deps, req)) }));
  router.post("/ai/translate", authenticateUser, limiters.ai, validate({ body: v.translateBody }), async (req, res) => res.json({ data: await ai.translatePost(req.valid.body, aiDeps(deps, req)) }));
  router.post("/ai/review", authenticateUser, limiters.ai, validate({ body: v.reviewBody }), async (req, res) => res.json({ data: await ai.reviewClaims(req.valid.body, aiDeps(deps, req)) }));
  return router;
}

const QUESTION_COLUMNS = [
  { key: "id", label: "ID" },
  { key: "title", label: "Title" },
  { key: "status", label: "Status" },
  { key: "category", label: "Topic" },
  { key: "language", label: "Answer language" },
  { key: "answers", label: "Answers" },
  { key: "views", label: "Views" },
  { key: "locked", label: "Locked", value: (q) => (q.locked ? "yes" : "no") },
  { key: "safetyFlag", label: "Safety flag" },
  { key: "author", label: "Asked by" },
  { key: "createdAt", label: "Asked" },
  { key: "lastActivityAt", label: "Last activity" },
];

/** /admin/community: moderation queues, decisions, reports, member standing and the moderation log. */
export function communityAdminRoutes({ limiters }) {
  const router = Router();
  router.use(authenticateUser, authorizePermission("moderation:manage"));
  router.get("/summary", async (_req, res) => res.json({ data: await mod.summary() }));
  router.get("/queue", validate({ query: v.queueQuery }), async (req, res) => {
    const { items, meta } = await mod.queue(req.valid.query);
    res.json({ data: items, meta });
  });
  router.post("/bulk", limiters.writes, validate({ body: v.bulkModerateBody }), async (req, res) => res.json({ data: await mod.bulkModerate(req.valid.body, req.user, ctx(req)) }));
  router.get("/questions/export.csv", validate({ query: v.questionsExportQuery }), async (req, res) =>
    sendCsv(req, res, { dataset: "community-questions", columns: QUESTION_COLUMNS, rows: await mod.questionsForExport(req.valid.query), filters: req.valid.query }),
  );
  router.get("/posts/:type/:id", validate({ params: v.postParams }), async (req, res) => res.json({ data: await mod.getPost(req.valid.params.type, req.valid.params.id) }));
  router.post("/posts/:type/:id/moderate", limiters.writes, validate({ params: v.postParams, body: v.moderateBody }), async (req, res) =>
    res.json({ data: await mod.moderate(req.valid.params.type, req.valid.params.id, req.valid.body, req.user, ctx(req)) }),
  );
  router.patch("/posts/:type/:id", limiters.writes, validate({ params: v.postParams, body: v.moderatorEditBody }), async (req, res) =>
    res.json({ data: await mod.moderatorEdit(req.valid.params.type, req.valid.params.id, req.valid.body, req.user, ctx(req)) }),
  );
  router.post("/posts/:type/:id/safety", limiters.writes, validate({ params: v.postParams, body: v.safetyBody }), async (req, res) =>
    res.json({ data: await mod.setSafetyFlag(req.valid.params.type, req.valid.params.id, req.valid.body, req.user, ctx(req)) }),
  );
  router.get("/reports", validate({ query: v.reportsQuery }), async (req, res) => {
    const { items, meta } = await mod.listReports(req.valid.query);
    res.json({ data: items, meta });
  });
  router.patch("/reports/:id", limiters.writes, validate({ params: v.idParams, body: v.reportUpdateBody }), async (req, res) =>
    res.json({ data: await mod.updateReport(req.valid.params.id, req.valid.body, req.user, ctx(req)) }),
  );
  router.get("/members", validate({ query: v.membersQuery }), async (req, res) => {
    const { items, meta } = await mod.listMembers(req.valid.query);
    res.json({ data: items, meta });
  });
  router.get("/members/:id", validate({ params: v.idParams }), async (req, res) => res.json({ data: await mod.getMember(req.valid.params.id) }));
  router.put("/members/:id/standing", limiters.writes, validate({ params: v.idParams, body: v.standingBody }), async (req, res) =>
    res.json({ data: await mod.setStanding(req.valid.params.id, req.valid.body, req.user, ctx(req)) }),
  );
  router.get("/log", validate({ query: v.logQuery }), async (req, res) => {
    const { items, meta } = await mod.moderationLog(req.valid.query);
    res.json({ data: items, meta });
  });
  return router;
}
