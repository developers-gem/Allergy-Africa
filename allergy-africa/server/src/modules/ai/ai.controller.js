import { getSettings } from "../platform/settings.service.js";
import * as service from "./ai.service.js";

/** HTTP handlers for the AI endpoints. Validation and auth happen in ai.routes.js; logic in ai.service.js. */
export function createAiController({ gateway, config, logger }) {
  const deps = (req) => ({ gateway, config, logger: req.log ?? logger, user: req.user ?? null, requestId: req.id ?? null });
  return {
    // `configured` means "usable now": the gateway has a key and a super administrator hasn't switched AI off.
    status: async (_req, res) => {
      const { aiChecksEnabled } = await getSettings();
      const on = gateway.configured && aiChecksEnabled;
      res.json({ data: { configured: on, disabled: gateway.configured && !aiChecksEnabled, provider: on ? gateway.provider : null, model: on ? gateway.model : null, guestHistoryDays: config.ai.guestHistoryDays } });
    },
    analyze: async (req, res) => res.json({ data: await service.analyze(req.valid.body, deps(req)) }),
    feedback: async (req, res) => res.json({ data: await service.submitFeedback(req.valid.params.id, req.valid.body, req.user ?? null) }),
    history: async (req, res) => {
      const { items, meta } = await service.listHistory(req.user, req.valid.query);
      res.json({ data: items, meta });
    },
    historyItem: async (req, res) => res.json({ data: await service.getHistoryItem(req.user, req.valid.params.id) }),
    deleteHistoryItem: async (req, res) => {
      await service.deleteHistoryItem(req.user, req.valid.params.id);
      res.status(204).end();
    },
    clearHistory: async (req, res) => res.json({ data: await service.clearHistory(req.user) }),
    usage: async (req, res) => res.json({ data: await service.usageSummary(req.valid.query) }),
    feedbackList: async (req, res) => {
      const { items, meta } = await service.listFeedback(req.valid.query);
      res.json({ data: items, meta });
    },
  };
}
