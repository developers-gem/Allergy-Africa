import { Router } from "express";
import { z } from "zod";
import { ApiError } from "../../lib/ApiError.js";
import { authenticateUser, authorizePermission } from "../../middleware/auth.js";
import { objectId, validate } from "../../middleware/validate.js";
import { draftPhraseTranslations } from "../ai/ai.service.js";
import { context, requestMeta } from "../auth/auth.controller.js";
import * as admin from "./language.admin.service.js";
import { getActiveLanguage, getLanguageDetail, getPhraseAcrossLanguages, listLanguageDishes, listLanguageIngredients, listLanguages, searchDialects } from "./language.service.js";
import * as v from "./language.validation.js";

/** Public language hub: /api/v1/languages, /api/v1/dialects, /api/v1/phrases. */
export function languageRoutes() {
  const router = Router();
  router.get("/", validate({ query: v.listLanguagesQuery }), async (req, res) => res.json({ data: await listLanguages(req.valid.query) }));
  router.get("/:code", validate({ params: v.codeParams, query: v.dialectQuery }), async (req, res) =>
    res.json({ data: await getLanguageDetail(req.valid.params.code, req.valid.query) }),
  );
  router.get("/:code/ingredients", validate({ params: v.codeParams, query: v.languageListQuery }), async (req, res) => {
    const { items, meta } = await listLanguageIngredients(req.valid.params.code, req.valid.query);
    res.json({ data: items, meta });
  });
  router.get("/:code/dishes", validate({ params: v.codeParams, query: v.languageListQuery }), async (req, res) => {
    const { items, meta } = await listLanguageDishes(req.valid.params.code, req.valid.query);
    res.json({ data: items, meta });
  });
  return router;
}

export function dialectRoutes() {
  const router = Router();
  router.get("/", validate({ query: v.dialectSearchQuery }), async (req, res) => res.json({ data: await searchDialects(req.valid.query) }));
  return router;
}

export function phraseRoutes() {
  const router = Router();
  router.get("/:key", validate({ params: v.phraseKeyParams }), async (req, res) => res.json({ data: await getPhraseAcrossLanguages(req.valid.params.key) }));
  return router;
}

/**
 * /api/v1/admin/languages. Reading needs translation:write (editors, language reviewers, admins).
 * Languages, dialects, reviewer assignments and deletions need language:manage; adding and editing
 * phrases and translations needs translation:write; reviewing needs translation:verify plus an
 * assignment as reviewer of that language (checked in the service).
 */
export function languageAdminRoutes({ limiters, gateway, config, logger }) {
  const router = Router();
  router.use(authenticateUser, authorizePermission("translation:write"));
  const write = limiters.writes;
  const manage = authorizePermission("language:manage");
  const run = (fn, status = 200) => async (req, res) => {
    const data = await fn(req);
    if (data === undefined) return res.status(204).end();
    res.status(status).json({ data });
  };
  const by = (req) => [req.user, requestMeta(req), context(req)];

  router.get("/", run(() => admin.adminListLanguages()));
  router.post("/", write, manage, validate({ body: v.createLanguageBody }), run((req) => admin.createLanguage(req.valid.body, ...by(req)), 201));

  // Phrases and reviewer candidates come before /:code so their paths are not read as language codes.
  router.get("/phrases", run(() => admin.adminListPhrases()));
  router.post("/phrases", write, validate({ body: v.createPhraseBody }), run((req) => admin.createPhrase(req.valid.body, ...by(req)), 201));
  router.put("/phrases/:key", write, validate({ params: v.phraseKeyParams, body: v.updatePhraseBody }), run((req) => admin.updatePhrase(req.valid.params.key, req.valid.body, ...by(req))));
  router.delete("/phrases/:key", write, manage, validate({ params: v.phraseKeyParams }), run((req) => admin.deletePhrase(req.valid.params.key, ...by(req))));
  router.get("/reviewer-candidates", manage, validate({ query: { q: z.string().trim().max(100).optional() } }), run((req) => admin.reviewerCandidates(req.valid.query.q)));

  router.post("/translations", write, validate({ body: v.createTranslationBody }), run((req) => admin.createTranslation(req.valid.body, ...by(req)), 201));
  router.put("/translations/:kind/:id", write, validate({ params: v.translationParams, body: v.updateTranslationBody }), run((req) => admin.updateTranslation(req.valid.params.kind, req.valid.params.id, req.valid.body, ...by(req))));
  router.post(
    "/translations/:kind/:id/review",
    write,
    authorizePermission("translation:verify"),
    validate({ params: v.translationParams, body: v.reviewBody }),
    run((req) => admin.reviewTranslation(req.valid.params.kind, req.valid.params.id, req.valid.body, ...by(req))),
  );
  router.delete("/translations/:kind/:id", write, manage, validate({ params: v.translationParams }), run((req) => admin.deleteTranslation(req.valid.params.kind, req.valid.params.id, ...by(req))));

  router.put("/dialects/:id", write, manage, validate({ params: { id: objectId }, body: v.updateDialectBody }), run((req) => admin.updateDialect(req.valid.params.id, req.valid.body, ...by(req))));
  router.delete("/dialects/:id", write, manage, validate({ params: { id: objectId } }), run((req) => admin.deleteDialect(req.valid.params.id, ...by(req))));

  router.get("/:code", validate({ params: v.codeParams }), run((req) => admin.adminGetLanguage(req.valid.params.code)));
  router.put("/:code", write, manage, validate({ params: v.codeParams, body: v.updateLanguageBody }), run((req) => admin.updateLanguage(req.valid.params.code, req.valid.body, ...by(req))));
  router.get("/:code/translations", validate({ params: v.codeParams, query: v.translationRowsQuery }), async (req, res) => {
    const { items, meta } = await admin.listTranslationRows(req.valid.params.code, req.valid.query);
    res.json({ data: items, meta });
  });
  router.post("/:code/dialects", write, manage, validate({ params: v.codeParams, body: v.createDialectBody }), run((req) => admin.createDialect(req.valid.params.code, req.valid.body, ...by(req)), 201));
  router.put("/:code/reviewers/:userId", write, manage, validate({ params: v.reviewerParams, body: v.reviewerBody }), run((req) => admin.setReviewer(req.valid.params.code, req.valid.params.userId, req.valid.body, ...by(req))));
  router.delete("/:code/reviewers/:userId", write, manage, validate({ params: v.reviewerParams }), run((req) => admin.removeReviewer(req.valid.params.code, req.valid.params.userId, ...by(req))));

  // AI drafts of missing phrase translations. Stored as AI-generated and unreviewed.
  router.post("/:code/ai-drafts", limiters.ai, write, validate({ params: v.codeParams, body: v.aiDraftBody }), async (req, res) => {
    const language = await getActiveLanguage(req.valid.params.code);
    if (!language) throw ApiError.notFound("Language");
    if (language.code === "en") throw ApiError.badRequest("Phrases are written in English; there is nothing to translate.");
    const missing = (await admin.missingPhraseKeys(language.code, req.valid.body.keys)).slice(0, 20);
    const result = await draftPhraseTranslations(language, missing, { gateway, config, logger: req.log ?? logger, user: req.user, requestId: req.id });
    res.status(201).json({ data: { ...result, requested: missing.map((p) => p.key) } });
  });
  return router;
}
