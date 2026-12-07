import { ApiError } from "../../lib/ApiError.js";

/**
 * Server-side adapter for chat-completions AI gateways. The API key never leaves the server.
 *
 * Providers (AI_PROVIDER):
 *  - lovable            Lovable AI Gateway, https://ai.gateway.lovable.dev/v1. Authenticates with the
 *                       `Lovable-API-Key` header (as @lovable.dev/ai-gateway does). Publishes per-token
 *                       prices in its public model list (GET /v1/models), which we use for cost tracking.
 *  - openai_compatible  Any OpenAI-style /chat/completions endpoint with a Bearer key. Cost comes from
 *                       `usage.cost` when the provider reports it (OpenRouter), else AI_PRICE_*_PER_MILLION.
 *
 * Structured output uses `response_format: { type: "json_schema", strict: true }`, which both the
 * Gemini and OpenAI chat models on the Lovable gateway accept. The caller validates the result again.
 */
export class AiError extends ApiError {
  constructor(status, code, message, meta = {}) {
    super(status, code, message);
    this.meta = meta; // attempts, latencyMs, usage, gatewayRequestId … for usage logging (never sent to clients)
  }
}

const MESSAGES = {
  AI_NOT_CONFIGURED: "The AI service is not configured on this server yet.",
  AI_UNAVAILABLE: "The AI couldn't analyse this right now. Please try again.",
  AI_TIMEOUT: "The AI took too long to answer. Please try again.",
  AI_RATE_LIMITED: "Too many requests right now. Please try again in a minute.",
  AI_QUOTA_EXCEEDED: "The AI service is out of credits. Please try again later.",
  AI_REQUEST_REJECTED: "The AI service couldn't process this text. Try rephrasing it.",
  AI_CONTENT_FILTERED: "The AI provider's safety filter blocked this request. Try rephrasing it.",
  AI_BAD_OUTPUT: "The AI returned an incomplete answer. Please try again.",
};
export const aiError = (status, code, meta) => new AiError(status, code, MESSAGES[code], meta);

const RETRYABLE_STATUS = new Set([500, 502, 503, 504]);
const PRICE_TTL_MS = 6 * 60 * 60 * 1000;
const PRICE_FAILURE_TTL_MS = 10 * 60 * 1000;

/** Newer OpenAI reasoning models reject a custom temperature. */
const acceptsTemperature = (model) => !/(^|\/)(gpt-[5-9]|o\d|chat-latest)/i.test(model);

function parseUsage(usage) {
  if (!usage || typeof usage !== "object") return null;
  const n = (v) => (Number.isFinite(v) ? v : 0);
  return {
    promptTokens: n(usage.prompt_tokens),
    completionTokens: n(usage.completion_tokens),
    totalTokens: n(usage.total_tokens) || n(usage.prompt_tokens) + n(usage.completion_tokens),
    cachedTokens: n(usage.prompt_tokens_details?.cached_tokens),
    reasoningTokens: n(usage.completion_tokens_details?.reasoning_tokens),
    reportedCost: Number.isFinite(usage.cost) ? usage.cost : null,
  };
}

/** Price per token for `tokens` from a Lovable pricing tier list ({ cost, min, max? }). */
function tierPrice(tiers, tokens) {
  if (!Array.isArray(tiers) || !tiers.length) return null;
  const tier = tiers.find((t) => tokens >= (t.min ?? 0) && (t.max === undefined || tokens < t.max)) ?? tiers[tiers.length - 1];
  const price = Number(tier.cost);
  return Number.isFinite(price) ? price : null;
}

/** Cost of one call from a Lovable model pricing entry. Exported for tests. */
export function lovableCost(pricing, usage) {
  if (!pricing || !usage) return null;
  const input = tierPrice(pricing.input?.text?.tiers, usage.promptTokens);
  const cacheRead = tierPrice(pricing.input?.text?.cache_read?.tiers, usage.promptTokens) ?? input;
  const output = tierPrice(pricing.output?.text?.tiers, usage.promptTokens);
  if (input === null || output === null) return null;
  const uncached = Math.max(0, usage.promptTokens - usage.cachedTokens);
  const amount = uncached * input + usage.cachedTokens * cacheRead + usage.completionTokens * output;
  return { amount: Number(amount.toFixed(8)), currency: pricing.cost_currency ?? "credits" };
}

export function createAiGateway(ai, { fetchImpl = globalThis.fetch, logger, now = () => Date.now() } = {}) {
  const priceCache = { at: 0, ttl: 0, byModel: null, pending: null };

  function headers(extra = {}) {
    const h = { "content-type": "application/json", accept: "application/json", ...extra };
    if (ai.provider === "lovable") h["lovable-api-key"] = ai.apiKey;
    else h.authorization = `Bearer ${ai.apiKey}`;
    return h;
  }

  async function lovablePrices() {
    if (priceCache.byModel && now() - priceCache.at < priceCache.ttl) return priceCache.byModel;
    if (!priceCache.pending) {
      priceCache.pending = (async () => {
        try {
          const res = await fetchImpl(`${ai.baseUrl}/models`, { headers: { accept: "application/json" }, signal: AbortSignal.timeout(10_000) });
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          const body = await res.json();
          priceCache.byModel = new Map((body?.data ?? []).filter((m) => m?.id && m.pricing).map((m) => [m.id, m.pricing]));
          priceCache.ttl = PRICE_TTL_MS;
        } catch (err) {
          logger?.warn({ err: err.message }, "Could not load AI gateway prices; cost will not be recorded");
          priceCache.byModel = priceCache.byModel ?? new Map();
          priceCache.ttl = PRICE_FAILURE_TTL_MS;
        } finally {
          priceCache.at = now();
          priceCache.pending = null;
        }
        return priceCache.byModel;
      })();
    }
    return priceCache.pending;
  }

  async function costOf(usage, model) {
    if (!usage) return null;
    if (usage.reportedCost !== null) return { amount: usage.reportedCost, currency: ai.price?.currency ?? "USD" };
    if (ai.price) {
      const amount = (usage.promptTokens * ai.price.inputPerMillion + usage.completionTokens * ai.price.outputPerMillion) / 1e6;
      return { amount: Number(amount.toFixed(8)), currency: ai.price.currency };
    }
    if (ai.provider === "lovable") {
      const prices = await lovablePrices();
      return lovableCost(prices.get(model) ?? prices.get(ai.model), usage);
    }
    return null;
  }

  async function post(body, { runId } = {}) {
    if (!ai.configured) throw aiError(503, "AI_NOT_CONFIGURED", { attempts: 0, latencyMs: 0 });
    const started = now();
    const extra = ai.provider === "lovable" && runId ? { "x-lovable-aig-run-id": String(runId) } : {};
    let attempts = 0;
    for (;;) {
      attempts += 1;
      const meta = () => ({ attempts, latencyMs: now() - started });
      let res;
      try {
        res = await fetchImpl(`${ai.baseUrl}/chat/completions`, {
          method: "POST",
          headers: headers(extra),
          body: JSON.stringify({ model: ai.model, ...body }),
          signal: AbortSignal.timeout(ai.timeoutMs),
          redirect: "error",
        });
      } catch (err) {
        if (err.name === "TimeoutError" || err.name === "AbortError") {
          logger?.warn({ timeoutMs: ai.timeoutMs }, "AI gateway request timed out");
          throw aiError(504, "AI_TIMEOUT", meta()); // not retried: the provider may still be working (and billing)
        }
        if (attempts === 1) continue; // connection failed before the request was sent: retry once
        logger?.warn({ err: err.message }, "AI gateway request failed");
        throw aiError(503, "AI_UNAVAILABLE", meta());
      }

      const gatewayRequestId = res.headers.get("x-lovable-aig-log-id") ?? res.headers.get("x-request-id") ?? null;
      if (res.ok) {
        let payload;
        try {
          payload = await res.json();
        } catch {
          throw aiError(502, "AI_BAD_OUTPUT", { ...meta(), gatewayRequestId });
        }
        return { payload, gatewayRequestId, ...meta() };
      }

      if (RETRYABLE_STATUS.has(res.status) && attempts === 1) continue;
      let remote = {};
      try {
        const errBody = await res.json();
        const e = errBody?.error ?? errBody;
        remote = { type: typeof e?.type === "string" ? e.type.slice(0, 80) : undefined, code: typeof e?.code === "string" || typeof e?.code === "number" ? String(e.code).slice(0, 80) : undefined };
      } catch {
        /* body is not JSON */
      }
      // Never log the request body or the provider's message: either may echo the user's text.
      logger?.warn({ status: res.status, gatewayRequestId, ...remote }, "AI gateway returned an error");
      const m = { ...meta(), gatewayRequestId, httpStatus: res.status };
      if (res.status === 429) {
        const err = aiError(429, "AI_RATE_LIMITED", m);
        err.retryAfter = Math.min(Number(res.headers.get("retry-after")) || 60, 3600);
        throw err;
      }
      if (res.status === 402) throw aiError(503, "AI_QUOTA_EXCEEDED", m);
      if (res.status === 401 || res.status === 403) {
        logger?.error({ status: res.status }, "AI gateway rejected the server's credentials (check AI_GATEWAY_API_KEY and AI_PROVIDER)");
        throw aiError(503, "AI_UNAVAILABLE", m);
      }
      if (res.status === 400 || res.status === 413 || res.status === 422) throw aiError(502, "AI_REQUEST_REJECTED", m);
      throw aiError(503, "AI_UNAVAILABLE", m);
    }
  }

  /** Calls the model and returns its message plus usage, cost and timing for logging. */
  async function complete({ system, user, temperature, maxTokens, responseFormat, runId }) {
    const body = {
      messages: [
        { role: "system", content: system },
        { role: "user", content: user },
      ],
      max_completion_tokens: maxTokens ?? ai.maxOutputTokens,
    };
    if (temperature !== undefined && acceptsTemperature(ai.model)) body.temperature = temperature;
    if (responseFormat) body.response_format = responseFormat;

    const { payload, ...meta } = await post(body, { runId });
    const usage = parseUsage(payload?.usage);
    const model = typeof payload?.model === "string" ? payload.model : ai.model;
    const cost = await costOf(usage, model).catch(() => null);
    const choice = payload?.choices?.[0];
    const info = { ...meta, usage, cost, model, finishReason: choice?.finish_reason ?? null };

    if (choice?.finish_reason === "content_filter") throw aiError(422, "AI_CONTENT_FILTERED", info);
    if (typeof choice?.message?.refusal === "string" && choice.message.refusal.trim()) throw aiError(422, "AI_CONTENT_FILTERED", info);
    if (choice?.finish_reason === "length") throw aiError(502, "AI_BAD_OUTPUT", { ...info, reason: "truncated" });
    const content = choice?.message?.content;
    if (typeof content !== "string" || !content.trim()) throw aiError(502, "AI_BAD_OUTPUT", { ...info, reason: "empty" });
    return { content, ...info };
  }

  return {
    get configured() {
      return ai.configured;
    },
    get model() {
      return ai.model;
    },
    get provider() {
      return ai.provider;
    },
    /** Strict JSON-schema output. Returns { data, ...info }; data is the parsed object. */
    async generateJson({ system, user, schemaName, jsonSchema, temperature = 0.2, maxTokens, runId }) {
      const result = await complete({
        system,
        user,
        temperature,
        maxTokens,
        runId,
        responseFormat: { type: "json_schema", json_schema: { name: schemaName, schema: jsonSchema, strict: true } },
      });
      try {
        // Some models wrap JSON in a code fence despite structured output.
        const text = result.content.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
        return { ...result, data: JSON.parse(text) };
      } catch {
        const { content: _c, ...info } = result;
        throw aiError(502, "AI_BAD_OUTPUT", { ...info, reason: "invalid_json" });
      }
    },
    async generateText({ system, user, temperature = 0.4, maxTokens = 1200, runId }) {
      const result = await complete({ system, user, temperature, maxTokens, runId });
      return { ...result, text: result.content.trim() };
    },
  };
}
