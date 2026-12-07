import { Router } from "express";
import { z } from "zod";
import { sendCsv } from "../../lib/csv.js";
import { dateRangeQuery } from "../../lib/dateRange.js";
import { paginationQuery } from "../../lib/pagination.js";
import { context, requestMeta } from "../auth/auth.controller.js";
import * as adminAi from "./ai.admin.service.js";
import { authenticateUser, authorizePermission, optionalAuthentication } from "../../middleware/auth.js";
import { objectId, validate } from "../../middleware/validate.js";
import { createAiController } from "./ai.controller.js";
import { analyzeBody, feedbackBody, feedbackListQuery, historyQuery, idParams, INPUT_MODES, usageQuery } from "./ai.validation.js";

/**
 * /ai: the allergen checker, the signed-in user's response history, and feedback.
 * AI calls are rate limited per account (signed in) or per IP (guests), see middleware/rateLimit.js.
 */
export function aiRoutes({ limiters, gateway, config, logger }) {
  const c = createAiController({ gateway, config, logger });
  const router = Router();
  router.get("/status", c.status);
  router.post("/analyze", optionalAuthentication, limiters.ai, validate({ body: analyzeBody }), c.analyze);
  router.post("/analyses/:id/feedback", optionalAuthentication, limiters.writes, validate({ params: idParams, body: feedbackBody }), c.feedback);
  router.get("/history", authenticateUser, validate({ query: historyQuery }), c.history);
  router.delete("/history", authenticateUser, c.clearHistory);
  router.get("/history/:id", authenticateUser, validate({ params: idParams }), c.historyItem);
  router.delete("/history/:id", authenticateUser, validate({ params: idParams }), c.deleteHistoryItem);
  return router;
}

const analysesFilters = {
  ...dateRangeQuery(),
  q: z.string().trim().max(100).optional(),
  mode: z.enum(INPUT_MODES).optional(),
  who: z.enum(["members", "guests"]).optional(),
  user: objectId.optional(),
  feedback: z.enum(["any", "helpful", "not_helpful"]).optional(),
  injection: z.enum(["true"]).optional(),
  emergency: z.enum(["true"]).optional(),
};
const ANALYSIS_COLUMNS = [
  { key: "createdAt", label: "Time" },
  { key: "id", label: "ID" },
  { key: "member", label: "Member", value: (a) => a.user?.displayName ?? "Guest" },
  { key: "memberId", label: "Member ID", value: (a) => a.user?.id ?? "" },
  { key: "mode", label: "Input type" },
  { key: "answerLanguage", label: "Answer language" },
  { key: "identifiedDish", label: "Identified dish" },
  { key: "allergenCount", label: "Allergens listed" },
  { key: "highLikelihood", label: "Very likely allergens" },
  { key: "emergency", label: "Emergency wording", value: (a) => (a.emergency ? "yes" : "no") },
  { key: "injectionSuspected", label: "Prompt injection suspected", value: (a) => (a.injectionSuspected ? "yes" : "no") },
  { key: "feedback", label: "Feedback" },
  { key: "model", label: "Model" },
  { key: "promptVersion", label: "Prompt version" },
];
const USAGE_COLUMNS = [
  { key: "createdAt", label: "Time" },
  { key: "operation", label: "Operation" },
  { key: "status", label: "Status" },
  { key: "errorCode", label: "Error" },
  { key: "user", label: "Member ID", value: (u) => (u.user ? String(u.user) : "") },
  { key: "provider", label: "Provider" },
  { key: "model", label: "Model" },
  { key: "promptVersion", label: "Prompt version" },
  { key: "latencyMs", label: "Latency (ms)" },
  { key: "promptTokens", label: "Prompt tokens" },
  { key: "completionTokens", label: "Completion tokens" },
  { key: "totalTokens", label: "Total tokens" },
  { key: "cost", label: "Cost" },
  { key: "costCurrency", label: "Currency" },
  { key: "injectionSuspected", label: "Injection suspected", value: (u) => (u.injectionSuspected ? "yes" : "no") },
];

/** /admin/ai: analyses, usage, cost and feedback for staff with ai:view (deleting needs ai:manage). */
export function aiAdminRoutes({ gateway, config, logger, limiters }) {
  const c = createAiController({ gateway, config, logger });
  const router = Router();
  router.use(authenticateUser, authorizePermission("ai:view"));
  router.get("/usage", validate({ query: usageQuery }), c.usage);
  router.get("/usage/export.csv", validate({ query: usageQuery }), async (req, res) =>
    sendCsv(req, res, { dataset: "ai-usage", columns: USAGE_COLUMNS, rows: await adminAi.usageForExport(req.valid.query), filters: req.valid.query }),
  );
  router.get("/feedback", validate({ query: feedbackListQuery }), c.feedbackList);
  router.get("/analyses", validate({ query: { ...paginationQuery, ...analysesFilters } }), async (req, res) => {
    const { items, meta } = await adminAi.listAnalyses(req.valid.query);
    res.json({ data: items, meta });
  });
  router.get("/analyses/export.csv", validate({ query: analysesFilters }), async (req, res) =>
    sendCsv(req, res, { dataset: "ai-analyses", columns: ANALYSIS_COLUMNS, rows: await adminAi.analysesForExport(req.valid.query), filters: req.valid.query }),
  );
  router.get("/analyses/:id", validate({ params: idParams }), async (req, res) => {
    res.set("Cache-Control", "no-store");
    res.json({ data: await adminAi.getAnalysis(req.valid.params.id, req.user, requestMeta(req), context(req)) });
  });
  router.delete("/analyses/:id", authorizePermission("ai:manage"), limiters.writes, validate({ params: idParams, body: { reason: z.string().trim().min(5, "Give a reason (at least 5 characters)").max(300) } }), async (req, res) => {
    await adminAi.deleteAnalysis(req.valid.params.id, req.valid.body, req.user, requestMeta(req), context(req));
    res.status(204).end();
  });
  return router;
}
