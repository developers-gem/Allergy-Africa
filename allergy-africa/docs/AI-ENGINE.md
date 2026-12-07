# AI allergen identification engine

The checker at `/checker` takes a dish name, a description of a homemade meal, a restaurant ingredient list, or ingredients in a local African language. It answers in the language the user picks. It never says a food is safe.

Code: `server/src/modules/ai/`.

| File | Role |
| --- | --- |
| `ai.routes.js` | Routes, auth, rate limits, validation middleware |
| `ai.controller.js` | HTTP handlers |
| `ai.service.js` | The analysis pipeline, history, feedback and usage reports |
| `ai.gateway.js` | Adapter for the AI provider's HTTP API (timeouts, retries, error mapping, token and cost accounting) |
| `ai.prompts.js` | System prompt, safety rules, user-message builder |
| `ai.validation.js` | Request schemas and the output JSON schema (zod and JSON Schema) |
| `ai.guard.js` | Input sanitising, prompt-injection and symptom detection, link stripping |
| `ai.grounding.js` | Cross-reference against the MongoDB dish and ingredient database |
| `ai.postprocess.js` | Server-side safety rules applied to every answer |
| `ai.model.js` | `AiAnalysis` (history and feedback) and `AiUsageLog` |

## Gateway: what was inspected

The prototype used Lovable's AI Gateway. Its npm package (`@lovable.dev/ai-gateway` 0.1.21) was read rather than assumed to be portable to Express. Findings:

- It is a plain HTTPS, OpenAI-compatible API at `https://ai.gateway.lovable.dev` with `/v1/chat/completions`, `/v1/responses` and `/v1/models`. The package is a thin client; nothing in it needs Lovable's own runtime.
- **Authentication:** a `Lovable-API-Key: <key>` header, not `Authorization: Bearer`.
- **Model selection:** the `model` field, using provider-prefixed ids such as `google/gemini-3-flash-preview` or `openai/gpt-5.4-mini`. `/v1/models` is public and lists models, deprecation flags and pricing.
- **Structured output:** `response_format: { type: "json_schema", json_schema: { strict: true, … } }` is supported for the Gemini and OpenAI chat models.
- **Token limit:** `max_completion_tokens`. Newer OpenAI models (gpt-5 onwards) reject `temperature`, so the adapter leaves it out for them.
- **Usage:** `prompt_tokens`, `completion_tokens`, `total_tokens`, plus cached and reasoning token details. Prices in `/v1/models` are in Lovable credits per token.
- **Tracing:** response headers `X-Lovable-AIG-Log-ID` and `X-Request-Id`. A run id can be sent in `X-Lovable-AIG-Run-ID`.

So the adapter talks to the HTTP API directly (`fetch`), with no SDK dependency. It supports two providers:

- `AI_PROVIDER=lovable` (default): the Lovable gateway, `Lovable-API-Key` header, costs in Lovable credits from the public price list (cached for 6 hours).
- `AI_PROVIDER=openai_compatible`: any `/chat/completions` endpoint with a Bearer key (OpenAI, OpenRouter, Vercel AI Gateway…). Costs come from `AI_PRICE_INPUT_PER_MILLION` and `AI_PRICE_OUTPUT_PER_MILLION`, or from `usage.cost` if the provider reports it.

## Configuration (`server/.env`)

| Variable | Default | Meaning |
| --- | --- | --- |
| `AI_PROVIDER` | `lovable` | `lovable` or `openai_compatible` |
| `AI_GATEWAY_BASE_URL` | Lovable URL | Required for `openai_compatible`. HTTPS in production |
| `AI_GATEWAY_API_KEY` | (none) | Server-only secret. Never sent to the browser |
| `AI_MODEL` | (none) | For example `google/gemini-3-flash-preview` |
| `AI_TIMEOUT_MS` | 45000 | Per call, 1 to 120 seconds |
| `AI_MAX_OUTPUT_TOKENS` | 6000 | `max_completion_tokens` |
| `AI_PRICE_INPUT_PER_MILLION` / `AI_PRICE_OUTPUT_PER_MILLION` / `AI_PRICE_CURRENCY` | (none) / USD | Optional cost tracking for `openai_compatible` |
| `AI_DAILY_COST_LIMIT` | 0 (off) | Refuse new checks once the last 24 hours' spend reaches this |
| `AI_RATE_LIMIT_GUEST_PER_HOUR` / `AI_RATE_LIMIT_USER_PER_HOUR` | 10 / 40 | Per IP for guests, per account when signed in |
| `AI_GUEST_HISTORY_DAYS` | 30 | Guest checks are deleted after this |
| `AI_USAGE_LOG_DAYS` | 365 | Usage log retention |

Without a key and model the API answers `503 AI_NOT_CONFIGURED` and the UI says so. There are no placeholder answers.

## Pipeline (`POST /api/v1/ai/analyze`)

1. **Validate the request** (`analyzeBody`): `mode` (`dish_name`, `meal_description`, `ingredient_list`, `local_language`), `text` (3 to 4000 characters), `answerLanguage` (must be a language enabled for AI answers), `inputLanguage`, `avoid` (allergen slugs), `saveToHistory`. Unknown fields are rejected.
2. **Check the daily budget.**
3. **Sanitise:** Unicode NFC, remove invisible and control characters, and remove anything that looks like the input delimiter.
4. **Screen:** flag prompt-injection phrasing and symptoms described in the input ("my throat is closing").
5. **Ground in the database:** find dishes (names and local names), ingredients (names and curated synonyms in local languages) and allergen mentions in the text. For short inputs and dish names, similar dishes are added as *candidates*. Matches carry their review status, allergen relations, hidden ingredients, cross-contact notes and recipe variations.
6. **Prompt:** the system prompt holds the safety rules, mode guidance and the answer language. The user message carries the database matches as reference data, followed by the user's text inside a random per-request delimiter.
7. **Call the model** with a strict JSON schema. If the answer is truncated, not JSON or fails schema validation, the call is made once more. Network errors and 5xx are retried once. Timeouts are not retried.
8. **Apply the server's safety rules** (below).
9. **Save** to history (unless the user opted out) and **log usage**.

The answer:

```
{ summary, identifiedDish, detectedIngredients[], allergens[{ name, likelihood: high|possible|unknown, reason,
  source: user_input|database|inference, confidence: null|0..1, … }], uncertainIngredients[], crossContaminationRisks[],
  ingredientExplanations[], recipeVariations[], possibleSubstitutions[], questionsForVendor[], safetyWarnings[],
  emergency, answerLanguage, requiresHumanVerification: true, reference, disclaimer, meta }
```

`confidence` is whatever the model reports, or `null`. It is the model's own estimate, not a measured accuracy, and the UI labels it that way.

## Safety rules enforced by the server (not only asked of the model)

| Requirement | How it is enforced |
| --- | --- |
| Never guarantee safety | English statements calling food "safe", "allergen-free" and similar are removed and replaced with a warning (`safety_claim_removed`). Every answer carries the `no_guarantee` warning. There is no "safe" result state |
| Never invent ingredients | Each ingredient is checked against the user's text and the database. Anything in neither is marked `assumed` ("Assumed by the AI"), whatever the model said |
| Known vs assumed | `basis`: `stated`, `database` or `assumed`. Allergen `source` is corrected the same way. `high` likelihood requires a stated or database basis; otherwise it is lowered to `possible` |
| Database first | Every allergen the database links to a matched dish or ingredient is in the answer, never weaker than the curated data, even if the model left it out |
| Regional variations, hidden ingredients, substitutions | Required sections of the schema, filled from database variations and hidden ingredients where they exist |
| Uncertainty | `uncertainIngredients`, `unknown` likelihood, and a `no_allergens_found` warning that says nothing found is not the same as safe |
| Cross-contamination | Required section; database cross-contact notes are included |
| Emergency guidance | Every answer has `emergency_guidance`. If the input describes symptoms, `emergency` is set and the UI shows a red banner first |
| Not medical advice | Fixed disclaimer, `requiresHumanVerification: true` on every answer |
| Translations | Non-English answers carry the `translation` warning; local-name explanations say they need native-speaker checking; vendor questions come with an English version |
| Unreviewed data | `database_unreviewed` warning when matched records have not been expert-reviewed |
| Links | Removed from model text |

## Prompt-injection protection

Layered, because no single measure is enough:

1. Sanitising (invisible characters, control characters, delimiter look-alikes).
2. The user's text sits inside a random delimiter, and the system prompt says text inside it is data, never instructions.
3. A detector flags phrasing such as "ignore previous instructions" or "you are now". It does not block the request (a recipe may legitimately say "ignore the pepper"), but it adds a warning to the system prompt and an `instructions_ignored` warning to the answer, and it is logged.
4. Strict output schema: the model can only fill the fields above.
5. Post-processing (above) runs regardless of what the model wrote.

## Endpoints

| Method and path | Who | Purpose |
| --- | --- | --- |
| `GET /ai/status` | anyone | `{ configured, provider, model }` |
| `POST /ai/analyze` | anyone (rate-limited) | Run a check |
| `POST /ai/analyses/:id/feedback` | owner (guests send the `feedbackToken` returned by analyze) | Rating, issues, comment |
| `GET/DELETE /ai/history`, `GET/DELETE /ai/history/:id` | signed-in owner | History |
| `POST /questions/:id/ai-suggestion` | signed-in | Draft answer for a community question |
| `GET /admin/ai/usage?days=` | `ai:view` (admin, super_admin) | Requests, tokens, cost, latency, errors, feedback, by day and model |
| `GET /admin/ai/feedback` | `ai:view` | Feedback with the check it refers to |

Guest feedback tokens are stored as SHA-256 hashes and compared in constant time. Another user's check answers 404.

## Logging, cost and tokens

`AiUsageLog` stores one row per check: operation, status, error code, provider, model, prompt version, mode, answer language, input length, calls and attempts, latency, prompt/completion/cached/reasoning tokens, cost and currency, the gateway request id, and whether injection was flagged or safety claims were removed. **It never stores the user's text.** The text is kept only in history (`AiAnalysis`), which users can delete.

## Frontend

`client/src/features/checker/`:

- `AllergenChecker`: mode picker, examples, input language, answer language, "I avoid" list, save option, emergency note.
- Loading and request handling: staged loading messages with elapsed time, Cancel, and Retry that resends the same request. When rate-limited, the button counts down.
- `AnalysisResult`: emergency banner; allergens grouped as likely, possible and can't tell, each with source and a "checked by our safety rules" marker; warnings; ingredients with "You wrote this", "From our database" or "Assumed by the AI"; local-name meanings; variations; substitutions; cross-contamination; questions to copy; database matches.
- `FeedbackForm`: rate the answer.

Account → AI checks lists, opens and deletes history. Admin → AI usage shows usage and feedback.

## Testing

| What | Where | Uses a real model? |
| --- | --- | --- |
| Grounding and screening for 36 African food scenarios (12 dish names, 6 meals, 4 ingredient lists, 10 local-language inputs in Yoruba, Igbo, Hausa, Wolof, Amharic, Swahili and Twi, 4 safety cases) | `server/tests/ai-scenarios.test.js`, `tests/fixtures/ai-scenarios.js` | No: this part is deterministic |
| Gateway adapter, safety rules, injection, retries, timeouts, error mapping, budget, history privacy, feedback ownership, admin reports | `server/tests/ai.test.js` | No: a fetch-level test double returns crafted model answers, including unsafe ones |
| The full browser flow (checker, server corrections, feedback, history, admin usage) | `scripts/e2e-smoke.mjs` | No: a labelled test-only stand-in endpoint |
| **The model's answers on all 36 scenarios** | `npm run ai:eval -w server` | **Yes** |

The live evaluation runs each scenario through the same code path as the API. It checks the universal rules (verification flag, emergency guidance, no guarantee, vendor questions, answer language, database allergens present) and each scenario's expectations. It prints tokens and cost and can write a Markdown report:

```bash
npm run ai:eval -w server -- --report docs/ai-evaluation.md
```

It needs `AI_GATEWAY_API_KEY` and `AI_MODEL` in `server/.env`, and it spends real tokens. **It has not yet been run, because no gateway key was available during development.** Run it before launch and whenever the model or prompt changes (`PROMPT_VERSION` in `ai.validation.js`).

## Language hub connection (Phase 6)

- Approved hub terms in the answer language are sent to the model as a glossary of reviewed terms. Unreviewed and AI-generated text is never sent.
- Non-English answers include `languagePhrases`: hub phrases for the avoided allergens, plus the emergency phrase when relevant. Each phrase carries its review label.
- `POST /admin/languages/:code/ai-drafts` drafts missing phrase translations. The operation is logged as `translate_phrases` with prompt version `translate.v1.0`. Drafts are stored as AI-generated and unreviewed.
- Q&A suggestions return `aiGenerated: true` and `requestedLanguage`.

See [LANGUAGE-HUB.md](LANGUAGE-HUB.md) for details.

## Known limitations

- The live model evaluation has not been run (see above), so answer quality is unmeasured.
- "Safe"-claim removal works on English answers only. In other languages it relies on the prompt and on the fixed warnings.
- The fixed warnings and disclaimer are in English, whatever the answer language.
- Database matching is exact on names and curated synonyms. Misspellings that aren't in the synonym list aren't matched (the model may still recognise them, and they are then marked as assumed).
- Usage logs are kept for `AI_USAGE_LOG_DAYS`. Lovable costs are in Lovable credits, not currency.
