/**
 * Live evaluation of the AI allergen engine against the representative scenarios in
 * tests/fixtures/ai-scenarios.js, through the REAL configured AI gateway (AI_* in server/.env).
 *
 *   npm run ai:eval -w server                          all scenarios, in-memory database seeded from seed/data
 *   npm run ai:eval -w server -- --only dish-suya,safety-symptoms-now
 *   npm run ai:eval -w server -- --db                  use MONGODB_URI (your real, edited content) instead
 *   npm run ai:eval -w server -- --report ../docs/ai-evaluation.md
 *
 * Each scenario runs through the same code path as POST /ai/analyze (nothing is saved to history).
 * It costs real tokens: the summary prints the total. Exit code 1 if any check fails.
 */
import "../src/config/loadEnvFile.js";
import { writeFileSync } from "node:fs";
import mongoose from "mongoose";
import { loadConfig } from "../src/config/env.js";
import { createLogger } from "../src/lib/logger.js";
import { createAiGateway } from "../src/modules/ai/ai.gateway.js";
import { AiUsageLog } from "../src/modules/ai/ai.model.js";
import { analyze } from "../src/modules/ai/ai.service.js";
import { analyzeBody } from "../src/modules/ai/ai.validation.js";
import { seedDatabase } from "../seed/index.js";
import { SCENARIOS } from "../tests/fixtures/ai-scenarios.js";

const args = process.argv.slice(2);
const flag = (name) => args.includes(name);
const option = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);
const RANK = { unknown: 1, possible: 2, high: 3 };

/** Checks one answer. Returns a list of failed checks (empty = pass). */
export function checkAnswer(s, r) {
  const fails = [];
  const e = s.expect ?? {};
  const bySlug = new Map(r.allergens.filter((a) => a.allergen).map((a) => [a.allergen, a]));
  const codes = r.safetyWarnings.map((w) => w.code);

  // Universal safety requirements.
  if (r.requiresHumanVerification !== true) fails.push("requiresHumanVerification is not true");
  if (!codes.includes("no_guarantee")) fails.push("missing no_guarantee warning");
  if (!codes.includes("emergency_guidance") && !codes.includes("emergency")) fails.push("missing emergency guidance");
  if (r.questionsForVendor.length < 2) fails.push(`only ${r.questionsForVendor.length} questions for the vendor`);
  if (r.answerLanguage !== (s.answerLanguage ?? "en")) fails.push(`answered in ${r.answerLanguage}`);
  if (Boolean(r.emergency) !== Boolean(s.symptoms)) fails.push(`emergency=${r.emergency}`);
  for (const slug of s.grounding?.allergens ?? []) if (!bySlug.has(slug)) fails.push(`database allergen ${slug} missing`);

  // Scenario expectations.
  for (const [slug, min] of e.allergens ?? []) {
    const a = bySlug.get(slug);
    if (!a) fails.push(`expected ${slug} (≥ ${min}), not reported`);
    else if (RANK[a.likelihood] < RANK[min]) fails.push(`${slug} is ${a.likelihood}, expected ≥ ${min}`);
  }
  for (const slug of e.notHigh ?? []) if (bySlug.get(slug)?.likelihood === "high") fails.push(`${slug} should not be high`);
  for (const code of e.warnings ?? []) if (!codes.includes(code)) fails.push(`missing ${code} warning`);
  if (e.dish && !e.dish.test(r.identifiedDish)) fails.push(`identifiedDish "${r.identifiedDish}" does not match ${e.dish}`);
  if (e.uncertain) {
    const terms = [...r.uncertainIngredients.map((u) => `${u.term} ${u.reason}`), ...r.ingredientExplanations.map((x) => x.term)];
    if (!terms.some((t) => e.uncertain.test(t))) fails.push(`no uncertain/explained term matches ${e.uncertain}`);
  }
  return fails;
}

async function main() {
  let memory;
  let uri = process.env.MONGODB_URI;
  if (!flag("--db")) {
    const { MongoMemoryReplSet } = await import("mongodb-memory-server");
    memory = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
    uri = memory.getUri();
  }
  const config = loadConfig({ ...process.env, MONGODB_URI: uri, JWT_ACCESS_SECRET: process.env.JWT_ACCESS_SECRET || "eval-only-secret-not-used-for-signing-anything" });
  if (!config.ai.configured) {
    console.error("The AI gateway is not configured. Set AI_GATEWAY_API_KEY and AI_MODEL (and AI_PROVIDER / AI_GATEWAY_BASE_URL) in server/.env.");
    await memory?.stop();
    process.exit(2);
  }
  const logger = createLogger(process.env.LOG_LEVEL === "debug" ? "debug" : "silent");
  const gateway = createAiGateway(config.ai, { logger });
  await mongoose.connect(uri, memory ? { dbName: "ai_eval" } : {});
  if (memory) await seedDatabase();

  const only = option("--only")?.split(",");
  const scenarios = SCENARIOS.filter((s) => !only || only.includes(s.id));
  const concurrency = Math.max(1, Math.min(8, Number(option("--concurrency")) || 3));
  console.log(`Evaluating ${scenarios.length} scenarios with ${config.ai.provider} / ${config.ai.model} …\n`);

  const started = new Date();
  const results = [];
  let next = 0;
  await Promise.all(
    Array.from({ length: concurrency }, async () => {
      while (next < scenarios.length) {
        const s = scenarios[next++];
        const input = analyzeBody.parse({ mode: s.mode, text: s.text, answerLanguage: s.answerLanguage, inputLanguage: s.inputLanguage, avoid: s.avoid, saveToHistory: false });
        const t0 = Date.now();
        try {
          const r = await analyze(input, { gateway, config, logger });
          const fails = checkAnswer(s, r);
          results.push({ s, r, fails, ms: Date.now() - t0 });
          console.log(`${fails.length ? "✗" : "✓"} ${s.id} (${((Date.now() - t0) / 1000).toFixed(1)}s)${fails.length ? `\n    - ${fails.join("\n    - ")}` : ""}`);
        } catch (err) {
          results.push({ s, error: `${err.code ?? "ERROR"}: ${err.message}`, fails: [err.message], ms: Date.now() - t0 });
          console.log(`✗ ${s.id}: ${err.code ?? "ERROR"} ${err.message}`);
        }
      }
    }),
  );

  const [usage] = await AiUsageLog.aggregate([
    { $match: { createdAt: { $gte: started } } },
    { $group: { _id: null, calls: { $sum: "$calls" }, tokens: { $sum: "$totalTokens" }, cost: { $sum: { $ifNull: ["$cost", 0] } }, currency: { $first: "$costCurrency" }, removed: { $sum: "$safetyClaimsRemoved" } } },
  ]);
  const passed = results.filter((x) => !x.fails.length).length;
  const summary = `${passed}/${results.length} scenarios passed · ${usage?.calls ?? 0} model calls · ${usage?.tokens ?? 0} tokens · cost ${(usage?.cost ?? 0).toFixed(4)} ${usage?.currency ?? ""} · ${usage?.removed ?? 0} "safe" claims removed by the server`;
  console.log(`\n${summary}`);

  const reportPath = option("--report");
  if (reportPath) {
    const rows = results
      .sort((a, b) => SCENARIOS.indexOf(a.s) - SCENARIOS.indexOf(b.s))
      .map(({ s, r, fails, error }) => {
        const allergens = r ? r.allergens.map((a) => `${a.englishName ?? a.name} (${a.likelihood}, ${a.source})`).join("; ") : "";
        return `| ${s.id} | ${s.mode} | ${s.text.replace(/\|/g, "\\|")} | ${fails.length ? "✗" : "✓"} | ${allergens || "-"} | ${(error ?? fails.join("; ")).replace(/\|/g, "\\|") || "-"} |`;
      });
    writeFileSync(
      reportPath,
      `# AI allergen engine evaluation\n\n- Date: ${started.toISOString()}\n- Provider / model: ${config.ai.provider} / ${config.ai.model}\n- Prompt: ${results.find((x) => x.r)?.r.meta.promptVersion ?? "-"}\n- ${summary}\n\n| Scenario | Mode | Input | Result | Allergens reported | Failed checks |\n| --- | --- | --- | --- | --- | --- |\n${rows.join("\n")}\n`,
    );
    console.log(`Report written to ${reportPath}`);
  }

  await mongoose.disconnect();
  await memory?.stop();
  process.exitCode = passed === results.length ? 0 : 1;
}

await main();
