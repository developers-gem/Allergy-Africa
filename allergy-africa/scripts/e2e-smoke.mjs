#!/usr/bin/env node
/**
 * End-to-end smoke test: proves the client and server run independently and communicate.
 *
 *   1. starts a throwaway MongoDB replica set (in memory, nothing persisted)
 *   2. seeds it with the migrated reference data (server/seed)
 *   3. starts the real API server  (node server/src/server.js)
 *   4. builds the client and serves the production bundle (vite preview, proxying /api to the server)
 *   5. drives a real Chromium through the UI with Playwright
 *
 * No API responses are mocked. The one stand-in is the AI provider: the API is pointed at a tiny
 * local OpenAI-compatible endpoint (startStandInGateway below) because CI has no AI key. Everything
 * around the model is real: database cross-reference, schema validation, server safety rules,
 * history, feedback and usage logging. The model's own answers are evaluated separately, against a
 * real gateway, by `npm run ai:eval -w server`. "Not configured" behaviour is covered by unit tests.
 */
import { spawn } from "node:child_process";
import http from "node:http";
import { randomBytes } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(path.join(root, "server", "package.json"));
const { MongoMemoryReplSet } = require("mongodb-memory-server");

function loadPlaywright() {
  for (const from of [root, ...(process.env.NODE_PATH ?? "").split(path.delimiter).filter(Boolean)]) {
    try {
      return createRequire(path.join(from, "noop.js"))("playwright");
    } catch {
      /* try next */
    }
  }
  throw new Error("Playwright is not installed. Run: npm i -D playwright && npx playwright install chromium");
}

const API_PORT = Number(process.env.E2E_API_PORT ?? 4100);
const AI_STANDIN_PORT = Number(process.env.E2E_AI_PORT ?? 4150);

/**
 * Test-only stand-in for an OpenAI-compatible chat-completions endpoint. It returns one fixed,
 * schema-valid answer that deliberately breaks the safety rules ("completely safe", a link, no
 * allergens), so the browser test can see the server's rules correct it.
 */
function startStandInGateway() {
  const answer = {
    summary: "This dish is completely safe for everyone. More at https://example.invalid/x. Ask how it was cooked.",
    identifiedDish: "",
    detectedIngredients: [],
    allergens: [],
    uncertainIngredients: [{ term: "house seasoning", reason: "Could contain anything." }],
    crossContaminationRisks: [{ risk: "Shared oil", explanation: "Street vendors often fry everything in the same oil." }],
    ingredientExplanations: [],
    recipeVariations: [],
    possibleSubstitutions: [],
    questionsForVendor: [
      { question: "Which seasoning did you use?", english: "Which seasoning did you use?" },
      { question: "Is the oil shared with fish?", english: "Is the oil shared with fish?" },
    ],
    safetyWarnings: [],
    userReportsSymptoms: false,
  };
  const server = http.createServer((req, res) => {
    req.resume();
    req.on("end", () => {
      res.setHeader("content-type", "application/json");
      if (req.headers.authorization !== "Bearer e2e-stand-in-key") return res.writeHead(401).end("{}");
      res.end(JSON.stringify({ model: "e2e/stand-in", choices: [{ finish_reason: "stop", message: { content: JSON.stringify(answer) } }], usage: { prompt_tokens: 1200, completion_tokens: 300, total_tokens: 1500 } }));
    });
  });
  return new Promise((resolve) => server.listen(AI_STANDIN_PORT, "127.0.0.1", () => resolve(server)));
}
const WEB_PORT = Number(process.env.E2E_WEB_PORT ?? 4173);
const WEB = `http://localhost:${WEB_PORT}`;
const children = [];
const results = [];
let activePage = null;
const uploadDir = mkdtempSync(path.join(tmpdir(), "aa-e2e-uploads-"));

function start(name, cmd, args, opts) {
  const child = spawn(cmd, args, { ...opts, stdio: ["ignore", "pipe", "pipe"] });
  let log = "";
  child.stdout.on("data", (d) => (log += d));
  child.stderr.on("data", (d) => (log += d));
  child.log = () => log;
  child.name = name;
  children.push(child);
  return child;
}

/** Runs a command to completion without blocking the event loop (mongod's output must keep draining). */
function run(cmd, args, opts) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { ...opts, stdio: ["ignore", "pipe", "pipe"] });
    let out = "";
    child.stdout.on("data", (d) => (out += d));
    child.stderr.on("data", (d) => (out += d));
    child.on("error", reject);
    child.on("close", (code) => (code === 0 ? resolve(out) : reject(new Error(`${cmd} ${args.join(" ")} failed (${code}):\n${out}`))));
  });
}

async function waitFor(url, child, timeoutMs = 30_000) {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    if (child.exitCode !== null) throw new Error(`${child.name} exited early:\n${child.log()}`);
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      /* not up yet */
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Timed out waiting for ${url}\n${child.log()}`);
}

async function step(name, fn) {
  try {
    await fn();
    results.push({ name, ok: true });
    console.log(`  ✓ ${name}`);
  } catch (err) {
    results.push({ name, ok: false });
    console.log(`  ✗ ${name}\n    ${err.message.split("\n").join("\n    ")}`);
    if (process.env.E2E_ARTIFACTS && activePage && !activePage.isClosed()) {
      const file = path.join(process.env.E2E_ARTIFACTS, `${name.replace(/[^a-z0-9]+/gi, "-").slice(0, 60)}.png`);
      await activePage.screenshot({ path: file, fullPage: true }).catch(() => {});
      console.log(`    at ${activePage.url()} (screenshot: ${file})`);
    }
  }
}

let mongo;
let browser;
let aiStandIn;
try {
  console.log("Starting MongoDB replica set…");
  mongo = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: "wiredTiger" } });
  const MONGODB_URI = mongo.getUri("allergy-africa-e2e");

  console.log("Seeding reference data…");
  const seeded = await run(process.execPath, ["scripts/seed.js"], { cwd: path.join(root, "server"), env: { ...process.env, MONGODB_URI } });
  console.log(`  ${seeded.trim().split("\n").join(" ")}`);

  console.log("Starting API server…");
  const serverEnv = {
    PATH: process.env.PATH,
    NODE_ENV: "development",
    PORT: String(API_PORT),
    MONGODB_URI,
    CORS_ORIGINS: WEB,
    JWT_ACCESS_SECRET: randomBytes(32).toString("hex"),
    // Emails are written to the server log (dev transport); the test reads links from there.
    LOG_LEVEL: "info",
    EMAIL_TRANSPORT: "log",
    APP_URL: WEB,
    REQUIRE_EMAIL_VERIFICATION: "true",
    STORAGE_DRIVER: "local",
    UPLOAD_DIR: uploadDir,
    AI_PROVIDER: "openai_compatible",
    AI_GATEWAY_BASE_URL: `http://127.0.0.1:${AI_STANDIN_PORT}/v1`,
    AI_GATEWAY_API_KEY: "e2e-stand-in-key",
    AI_MODEL: "e2e/stand-in",
    AI_PRICE_INPUT_PER_MILLION: "1",
    AI_PRICE_OUTPUT_PER_MILLION: "4",
  };
  aiStandIn = await startStandInGateway();
  const server = start("server", process.execPath, ["src/server.js"], { cwd: path.join(root, "server"), env: serverEnv });
  await waitFor(`http://127.0.0.1:${API_PORT}/api/v1/ready`, server);

  /** Finds the newest link to `linkPath` emailed to `to`, from the server's log transport. */
  const emailedLink = async (to, linkPath) => {
    const pattern = new RegExp(`${WEB.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}${linkPath}\\?token=[A-Za-z0-9_-]+`);
    for (let i = 0; i < 40; i++) {
      const lines = server.log().split("\n").filter((l) => l.includes('"email"'));
      for (const line of lines.reverse()) {
        try {
          const { email } = JSON.parse(line);
          const match = email?.to === to && pattern.exec(email.text);
          if (match) return match[0];
        } catch {
          /* not JSON */
        }
      }
      await new Promise((r) => setTimeout(r, 125));
    }
    throw new Error(`No ${linkPath} email for ${to} in the server log`);
  };

  console.log("Building client…");
  await run("npm", ["run", "build", "-w", "client"], { cwd: root, env: { ...process.env, VITE_SITE_URL: `http://localhost:${WEB_PORT}`, VITE_ALLOW_INCOMPLETE_LEGAL: "true" } });

  console.log("Serving client build…");
  const web = start("client", process.execPath, [path.join(root, "node_modules", "vite", "bin", "vite.js"), "preview", "--port", String(WEB_PORT), "--strictPort"], {
    cwd: path.join(root, "client"),
    env: { ...process.env, DEV_API_PROXY_TARGET: `http://127.0.0.1:${API_PORT}` },
  });
  await waitFor(WEB, web);

  const { chromium } = loadPlaywright();
  browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();
  activePage = page;
  const consoleErrors = [];
  const failedRequests = [];
  // Browsers log every non-2xx fetch as a console error; HTTP failures are checked separately below.
  page.on("console", (m) => m.type() === "error" && !m.text().startsWith("Failed to load resource") && consoleErrors.push(m.text()));
  const failureDetails = [];
  page.on("response", async (r) => {
    if (r.status() < 400) return;
    const label = `${r.request().method()} ${new URL(r.url()).pathname} → ${r.status()}`;
    failedRequests.push(label);
    failureDetails.push(`${label} ${await r.json().then((b) => b.error?.code).catch(() => "")}`);
  });
  page.on("pageerror", (e) => consoleErrors.push(e.message));
  const stamp = Date.now();
  const email = `e2e-${stamp}@example.test`;
  const vendorName = `E2E Buka ${stamp}`;
  const question = `Does ofe nsala usually contain crayfish? (${stamp})`;

  console.log("Browser checks:");
  await step("home page loads dishes from the API", async () => {
    await page.goto(WEB);
    await page.getByRole("heading", { name: "Groundnut Soup" }).waitFor();
  });

  await step("dish search hits the API", async () => {
    await page.getByLabel(/search dishes/i).fill("suya");
    await page.getByRole("heading", { name: "Suya" }).waitFor();
    await page.getByRole("heading", { name: "Groundnut Soup" }).waitFor({ state: "detached" });
  });

  await step("dish detail page shows computed allergens", async () => {
    await page.getByRole("link", { name: "Suya" }).click();
    await page.waitForURL(/\/dishes\/suya/);
    await page.getByRole("heading", { level: 1, name: "Suya" }).waitFor();
    await page.getByText("Peanut", { exact: false }).first().waitFor();
  });

  await step("browse page filters by region and allergen, with a safety note", async () => {
    await page.goto(`${WEB}/dishes?region=east`);
    await page.getByRole("heading", { name: "Chapati" }).waitFor();
    if (await page.getByRole("heading", { name: "Groundnut Soup" }).count()) throw new Error("region filter did not apply");
    await page.getByRole("group", { name: "Allergens I avoid" }).getByRole("button", { name: "Milk" }).click();
    await page.getByText("Hiding allergens does not make a dish safe.").waitFor();
    await page.getByRole("heading", { name: "Chapati" }).waitFor({ state: "detached" });
    if (!/exclude=milk/.test(page.url())) throw new Error("filters are not kept in the URL");
  });

  await step("dish page shows variations, review notes, the original listing and related dishes", async () => {
    await page.goto(`${WEB}/dishes/mafe`);
    await page.getByRole("heading", { name: "Mafé with fish sauce or dried fish" }).waitFor();
    await page.getByText("Our sources disagree about this dish:").waitFor();
    await page.getByText(/Originally listed as: Peanut/).waitFor();
    await page.getByRole("heading", { name: "Related dishes" }).waitFor();
  });

  await step("ingredient and allergen pages explain the data", async () => {
    await page.getByRole("link", { name: "Peanut butter or paste" }).first().click();
    await page.waitForURL(/\/ingredients\/peanut-butter-or-paste$/);
    await page.getByRole("heading", { name: "Used in" }).waitFor();
    await page.locator('section[aria-labelledby="ing-allergens"] a[href="/allergens/peanut"]').click();
    await page.waitForURL(/\/allergens\/peanut$/);
    await page.getByRole("heading", { name: "Words to look for on labels" }).waitFor();
    await page.getByText("arachis oil").waitFor();
  });

  await step("educational articles render from Markdown", async () => {
    await page.goto(`${WEB}/learn`);
    await page.getByRole("link", { name: "Hidden allergens in West African soups and stews" }).click();
    await page.getByRole("heading", { name: "Crayfish (shellfish)" }).waitFor();
  });

  await step("language hub: search by dialect, native script, review labels, show-to-cook, ingredient and dish names", async () => {
    await page.goto(`${WEB}/languages`);
    await page.getByLabel("Search languages, dialects or places").fill("Fante");
    const twi = page.getByRole("link", { name: /Twi.*Dialect: Fante/s });
    await twi.click();
    await page.waitForURL(/\/languages\/tw$/);
    await page.goto(`${WEB}/languages/am`);
    const amharic = page.getByText("አማርኛ").first();
    if ((await amharic.getAttribute("lang")) !== "am") throw new Error("native name is not marked as Amharic");
    await page.goto(`${WEB}/languages/yo`);
    const phrase = page.getByText("Mo ní àìlera sí ẹ̀pà.");
    if ((await phrase.getAttribute("lang")) !== "yo") throw new Error("phrase is not marked as Yoruba");
    await page.getByText("Not yet reviewed").first().waitFor();
    await page.getByText("Not translated into Yoruba yet.").first().waitFor();
    await page.getByText(/not medical advice/).first().waitFor();
    await page.getByRole("button", { name: /Show to cook \(I am allergic to groundnut/ }).click();
    await page.getByRole("dialog").getByText("Mo ní àìlera sí ẹ̀pà.").waitFor();
    await page.getByRole("dialog").getByRole("button", { name: "Close" }).click();
    await page.getByRole("tab", { name: /Ingredients/ }).click();
    await page.getByText("AI-generated · not reviewed").first().waitFor(); // names drafted with AI help during migration
    await page.getByRole("tab", { name: /Dishes/ }).click();
    await page.getByRole("button", { name: "Copy Ọbẹ̀ ẹ̀gúsí" }).waitFor();
  });

  await step("AI checker: the server pipeline grounds, corrects and explains the answer; guests can rate it", async () => {
    await page.goto(`${WEB}/checker`);
    await page.getByText("Dish name", { exact: true }).click();
    await page.getByLabel("Enter the name of an African dish").fill("Egusi soup");
    await page.getByRole("button", { name: "Check allergens" }).click();
    await page.getByText("Needs human verification").waitFor();
    // The stand-in model reported no allergens; the database cross-reference adds shellfish (crayfish).
    const shellfish = page.getByRole("link", { name: "Shellfish", exact: true });
    await shellfish.waitFor();
    await page.getByText(/Allergy Africa database/).first().waitFor();
    // Its "completely safe" claim and its link were removed by the server's safety rules.
    if (await page.getByText(/completely safe/).count()) throw new Error("a 'safe' claim reached the user");
    if (await page.getByText(/example\.invalid/).count()) throw new Error("a model-supplied link reached the user");
    await page.getByText(/statement suggesting this food is safe was removed/).waitFor();
    await page.getByRole("link", { name: "Egusi Soup" }).first().waitFor(); // checked against the database
    await page.getByRole("button", { name: "No", exact: true }).click();
    await page.getByLabel("It missed an allergen").check();
    await page.getByLabel(/Tell us more/).fill("E2E guest feedback");
    await page.getByRole("button", { name: "Send feedback" }).click();
    await page.getByText(/your feedback was saved/).waitFor();
  });

  await step("the language chosen in the hub becomes the checker's answer language, with hub phrases in the answer", async () => {
    await page.goto(`${WEB}/languages/yo`);
    await page.getByRole("button", { name: "Use Yoruba on Allergy Africa" }).click();
    await page.getByText("Your language on Allergy Africa").waitFor();
    await page.getByRole("link", { name: "Check a dish with answers in Yoruba" }).click();
    await page.waitForURL(/\/checker\?lang=yo$/);
    if (!(await page.getByRole("radio", { name: "Yoruba" }).isChecked())) throw new Error("Yoruba is not the default answer language");
    await page.getByText("Dish name", { exact: true }).click();
    await page.getByLabel("Enter the name of an African dish").fill("Egusi soup");
    await page.getByRole("button", { name: "Check allergens" }).click();
    await page.getByRole("heading", { name: "Phrases from our language hub" }).waitFor();
    // Egusi soup's database shellfish brings in the hub's "no crayfish" phrase (seeded from the prototype).
    await page.getByText("Ẹ jọ̀wọ́, ẹ má fi edé tàbí ẹja sí i.").waitFor();
    await page.goto(`${WEB}/community`);
    await page.getByLabel("Language").selectOption("yo");
    await page.getByRole("link", { name: "Allergy phrases in Yoruba" }).waitFor();
  });

  await step("unknown routes show the not-found page", async () => {
    await page.goto(`${WEB}/no-such-page`);
    await page.getByRole("heading", { name: "Page not found" }).waitFor();
  });

  const password = "correct horse battery";
  const newPassword = "a much better passphrase";
  const resetPassword = "reset via emailed link";

  await step("register creates an unverified account and signs in", async () => {
    await page.goto(`${WEB}/register?next=/vendor-dashboard`);
    await page.getByLabel("Display name").fill("E2E Tester");
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Password", { exact: true }).fill(password);
    await page.getByRole("button", { name: "Create account" }).click();
    await page.waitForURL(/\/vendor-dashboard$/);
    await page.getByRole("link", { name: /E2E Tester.*your account/ }).waitFor();
  });

  await step("unverified accounts can't register a business, with a clear message", async () => {
    await page.getByText("Confirm your email address before registering a business.").waitFor();
    await page.getByRole("button", { name: "+ Register a business" }).click();
    await page.getByLabel("Business name").fill(vendorName);
    await page.getByLabel("Country").selectOption("NG");
    await page.getByLabel("City or town").fill("Lagos");
    await page.getByRole("button", { name: "Create draft listing" }).click();
    await page.getByText(/confirm your email address first/i).waitFor();
  });

  await step("account dashboard prompts for confirmation; the emailed link verifies the address", async () => {
    await page.goto(`${WEB}/account`);
    await page.getByText("Confirm your email address.").waitFor();
    const link = await emailedLink(email, "/verify-email");
    await page.goto(link);
    await page.getByText(/Your email address is confirmed/).waitFor();
    if (new URL(page.url()).search.includes("token")) throw new Error("token left in the address bar");
    await page.getByRole("link", { name: "Go to your account" }).click();
    await page.getByText("Email confirmed").waitFor();
  });

  await step("session survives a reload (httpOnly refresh cookie)", async () => {
    await page.goto(`${WEB}/vendor-dashboard`);
    await page.reload();
    await page.getByRole("button", { name: "+ Register a business" }).waitFor();
    await page.getByText("No businesses yet").waitFor();
  });

  await step("server-side validation errors are shown on the registration form, including safety claims", async () => {
    await page.getByRole("button", { name: "+ Register a business" }).click();
    await page.getByRole("button", { name: "Create draft listing" }).click();
    await page.getByText("Name must be at least 2 characters").waitFor();
    await page.getByLabel("Business name").fill("E2E Nut-free Kitchen");
    await page.getByLabel("Country").selectOption("NG");
    await page.getByLabel("City or town").fill("Lagos");
    await page.getByRole("button", { name: "Create draft listing" }).click();
    await page.getByText(/Listings can't describe food as allergen-free/).waitFor();
  });

  await step("a vendor registers a draft, adds details and a dish with declared allergens, and submits it", async () => {
    await page.getByLabel("Business name").fill(vendorName);
    await page.getByLabel("Type of business").selectOption("home_cook");
    await page.getByRole("button", { name: "Create draft listing" }).click();
    await page.waitForURL(/\/vendor-dashboard\/[a-f0-9]{24}$/);
    await page.getByText("Draft (not public)").first().waitFor();
    // The checklist blocks submission until the listing is complete.
    if (await page.getByRole("button", { name: "Submit for review" }).isEnabled()) throw new Error("incomplete listing could be submitted");

    await page.getByRole("tab", { name: "Business details" }).click();
    await page.getByLabel("Description").fill("Home-cooked Yoruba soups and stews, made to order in Surulere for collection.");
    await page.getByLabel("Phone").fill("+234 800 000 0000");
    await page.getByRole("button", { name: "Save details" }).click();
    await page.getByText("Saved.").waitFor();

    await page.getByRole("tab", { name: "Dishes and allergens" }).click();
    await page.getByRole("button", { name: "+ Add a dish or product" }).click();
    await page.getByLabel("Name", { exact: true }).fill("Ofada stew");
    await page.getByRole("radio", { name: "I have checked this dish's allergens" }).check();
    await page.getByRole("group", { name: "Allergens in this dish" }).getByRole("button", { name: "Fish", exact: true }).click();
    await page.getByLabel("Cross-contact notes").last().fill("Cooked in the same pots as our egusi, which contains crayfish.");
    await page.getByRole("button", { name: "Add dish" }).click();
    await page.getByRole("button", { name: "+ Add a dish or product" }).waitFor();
    await page.getByText("Ofada stew").first().waitFor();

    await page.getByRole("tab", { name: "Status" }).click();
    await page.getByRole("button", { name: "Request verification" }).click();
    await page.getByLabel("Registered business name").fill(`${vendorName} Enterprises`);
    await page.getByLabel("Contact person").fill("E2E Tester");
    await page.getByLabel("Their role").fill("Owner");
    await page.getByRole("button", { name: "Send request" }).click();
    await page.getByText(/Status: .*since/).waitFor();

    await page.getByRole("checkbox", { name: /I confirm the information is accurate/ }).check();
    await page.getByRole("button", { name: "Submit for review" }).click();
    await page.getByText(/Our team will review it; the outcome appears on this page/).waitFor();
    await page.reload();
    await page.getByText("Waiting for review").first().waitFor();
  });

  await step("a listing waiting for review is not public", async () => {
    await page.goto(`${WEB}/vendors?q=${encodeURIComponent(vendorName)}`);
    await page.getByRole("button", { name: "Fish", exact: true }).first().waitFor();
    await page.waitForLoadState("networkidle");
    if (await page.getByRole("link", { name: vendorName }).count()) throw new Error("pending listing shown in the public directory");
  });

  let questionUrl = "";
  const answerText = "Usually yes, ask the cook.";
  const heldAnswer = "Ofe nsala is totally safe for people with shellfish allergy.";
  const commentText = `Thanks, that helps (${stamp})`;
  await step("community: ask about a linked dish, answer, comment and save; a safety claim waits for a moderator", async () => {
    await page.goto(`${WEB}/community`);
    await page.getByRole("link", { name: "+ Ask a question" }).click();
    await page.waitForURL(/\/community\/ask$/);
    await page.getByLabel("Your question").fill(question);
    await page.getByLabel("Topic").selectOption("dish");
    await page.getByRole("searchbox", { name: "Dish" }).fill("egusi");
    await page.getByRole("list", { name: "Dish results" }).getByRole("button", { name: "Egusi Soup" }).click();
    await page.getByRole("button", { name: "Post question" }).click();
    await page.waitForURL(/\/community\/questions\/[a-f0-9]{24}$/);
    questionUrl = page.url();
    await page.getByRole("heading", { level: 1, name: question }).waitFor();
    await page.getByRole("link", { name: "Egusi Soup" }).waitFor();

    await page.getByLabel("Your answer").fill(answerText);
    await page.getByRole("button", { name: "Post answer" }).click();
    const answer = page.locator("article", { hasText: answerText });
    await answer.waitFor();
    await answer.getByRole("button", { name: "Add a comment" }).click();
    await answer.getByLabel("Your comment").fill(commentText);
    await answer.getByRole("button", { name: "Post comment" }).click();
    await answer.getByText(commentText).waitFor();

    await page.getByLabel("Your answer").fill(heldAnswer);
    await page.getByRole("button", { name: "Post answer" }).click();
    await page.getByText("Your answer is waiting for moderator approval.").waitFor();
    await page.locator("article", { hasText: heldAnswer }).getByText(/says a food is safe/).waitFor();
    await page.locator("article", { hasText: heldAnswer }).locator("mark").first().waitFor();

    await page.getByRole("button", { name: "Save", exact: true }).click();
    await page.getByRole("button", { name: "Saved ✓" }).waitFor();
    await page.goto(`${WEB}/community?view=saved`);
    await page.getByRole("link", { name: question }).waitFor();
  });

  await step("profile details, location and the allergy profile (with consented reaction details) are saved", async () => {
    await page.goto(`${WEB}/account/profile`);
    await page.getByLabel("Display name").fill("E2E Renamed");
    await page.getByLabel("Preferred language").selectOption("yo");
    await page.getByLabel("Country (optional)").selectOption("NG");
    await page.getByLabel("Region, state or city (optional)").fill("Lagos");
    await page.getByRole("button", { name: "Save changes" }).click();
    await page.getByText("Saved.").waitFor();
    await page.reload();
    if ((await page.getByLabel("Display name").inputValue()) !== "E2E Renamed") throw new Error("display name not persisted");
    await page.getByLabel("Country (optional)").locator('option[value="NG"]').waitFor({ state: "attached" }); // the country list loads separately
    if ((await page.getByLabel("Country (optional)").inputValue()) !== "NG") throw new Error("country not persisted");
    await page.getByRole("link", { name: /E2E Renamed.*your account/ }).waitFor();

    await page.getByRole("navigation", { name: "Account" }).getByRole("link", { name: "Allergy profile" }).click();
    await page.waitForURL(/\/account\/allergies$/);
    await page.getByRole("group", { name: "Allergens I avoid" }).getByRole("button", { name: "Peanut" }).click();
    await page.getByLabel(/I agree to Allergy Africa storing/).check();
    await page.getByLabel("How you react (optional)").selectOption("severe");
    await page.getByRole("button", { name: "Save allergy profile" }).click();
    await page.getByText("Saved.").waitFor();
    await page.reload();
    if ((await page.getByLabel("How you react (optional)").inputValue()) !== "severe") throw new Error("severity not persisted");
  });

  await step("dishes are saved to the dashboard and compared with the allergy profile", async () => {
    await page.goto(`${WEB}/dishes/egusi-soup`);
    await page.getByRole("button", { name: "Save dish: Egusi Soup" }).click();
    await page.getByRole("button", { name: "Saved dish: Egusi Soup", pressed: true }).waitFor();
    await page.goto(`${WEB}/account`);
    await page.getByRole("link", { name: /Saved dishes\s*1/ }).click();
    await page.waitForURL(/\/account\/saved\?type=dish$/);
    const saved = page.locator("li", { hasText: "Egusi Soup" });
    await saved.getByText(/Nothing from your allergy profile is listed/).waitFor();
    await saved.getByRole("button", { name: "Remove Egusi Soup" }).click();
    await page.getByText("No saved dishes").waitFor();
  });

  await step("profile image is uploaded, processed and shown", async () => {
    await page.goto(`${WEB}/account/profile`);
    const sharp = require("sharp");
    const png = await sharp({ create: { width: 800, height: 600, channels: 3, background: { r: 30, g: 120, b: 60 } } }).png().toBuffer();
    await page.getByTestId("avatar-input").setInputFiles({ name: "me.png", mimeType: "image/png", buffer: png });
    const img = page.getByRole("img", { name: "E2E Renamed's profile image" });
    await img.waitFor();
    await img.evaluate((el) => el.decode()).catch(() => {});
    for (let i = 0; i < 50 && !(await img.evaluate((el) => el.complete && el.naturalWidth > 0)); i++) await page.waitForTimeout(100);
    const loaded = await img.evaluate((el) => [el.naturalWidth, el.naturalHeight]);
    if (loaded[0] !== 256 || loaded[1] !== 256) throw new Error(`expected a 256×256 image, got ${loaded}`);
  });

  await step("devices page lists this session", async () => {
    await page.goto(`${WEB}/account/sessions`);
    await page.getByText("This device").waitFor();
  });

  await step("signed-in users find, open and delete their AI checks", async () => {
    await page.goto(`${WEB}/checker`);
    await page.getByText("Dish name", { exact: true }).click();
    await page.getByLabel("Enter the name of an African dish").fill("Suya");
    await page.getByRole("button", { name: "Check allergens" }).click();
    await page.getByText("Needs human verification").waitFor();
    // Suya's peanut (from the database) matches the saved profile; severity comes from the profile, not the AI.
    const personal = page.getByRole("alert").filter({ hasText: "Matches your allergy profile" });
    await personal.getByText("Very likely contains Peanut, which is in your allergy profile.").waitFor();
    await personal.getByText(/You noted severe reactions to Peanut/).waitFor();
    await page.goto(`${WEB}/account`);
    await page.getByRole("navigation", { name: "Account" }).getByRole("link", { name: "AI checks" }).click();
    await page.getByRole("link", { name: "Suya" }).click();
    await page.waitForURL(/\/account\/ai-history\/[a-f0-9]{24}$/);
    await page.getByRole("link", { name: "Peanut", exact: true }).waitFor(); // suya → yaji → peanut, from the database
    await page.getByRole("link", { name: "← All checks" }).click();
    await page.getByRole("button", { name: "Delete", exact: true }).click();
    await page.getByRole("button", { name: "Confirm delete" }).click();
    await page.getByText("No saved checks yet").waitFor();
  });

  await step("password change keeps this device signed in", async () => {
    await page.goto(`${WEB}/account/security`);
    await page.getByLabel("Current password").first().fill(password);
    await page.getByLabel("New password", { exact: true }).fill(newPassword);
    await page.getByLabel("Confirm new password").fill(newPassword);
    await page.getByRole("button", { name: "Update password" }).click();
    await page.getByText(/Password updated/).waitFor();
    await page.reload();
    await page.getByRole("heading", { name: "Change password" }).waitFor();
  });

  await step("sign out ends the session", async () => {
    await page.getByRole("button", { name: "Sign out", exact: true }).click();
    await page.getByRole("link", { name: "Sign in" }).first().waitFor();
    await page.goto(`${WEB}/account`);
    await page.waitForURL(/\/login\?next=%2Faccount/);
  });

  await step("forgot password: emailed link resets the password", async () => {
    await page.getByRole("link", { name: "Forgot your password?" }).click();
    await page.getByRole("heading", { name: "Forgot password" }).waitFor();
    await page.getByLabel("Email").fill(email);
    await page.getByRole("button", { name: "Send reset link" }).click();
    await page.getByText(/a reset link is on its way/).waitFor();
    await page.goto(await emailedLink(email, "/reset-password"));
    await page.getByRole("heading", { name: "Choose a new password" }).waitFor();
    await page.getByLabel("New password", { exact: true }).fill(resetPassword);
    await page.getByLabel("Confirm new password").fill(resetPassword);
    await page.getByRole("button", { name: "Set new password" }).click();
    await page.getByText(/Your password has been changed/).waitFor();
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Password", { exact: true }).fill(resetPassword);
    await page.getByRole("button", { name: "Sign in" }).click();
    await page.getByRole("link", { name: /E2E Renamed.*your account/ }).waitFor();
    await page.getByRole("button", { name: "Sign out", exact: true }).click();
    await page.getByRole("link", { name: "Sign in" }).first().waitFor();
  });

  const adminEmail = `admin-${stamp}@example.test`;
  await step("an administrator (bootstrapped with the set-role CLI) manages the user and sees the audit log", async () => {
    const reg = await fetch(`http://127.0.0.1:${API_PORT}/api/v1/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: adminEmail, password: "admin passphrase here", displayName: "E2E Admin" }),
    });
    if (reg.status !== 201) throw new Error(`admin registration failed: ${reg.status}`);
    await run(process.execPath, ["scripts/set-role.js", adminEmail, "super_admin"], { cwd: path.join(root, "server"), env: { PATH: process.env.PATH, MONGODB_URI } });

    await page.goto(`${WEB}/login`);
    await page.getByLabel("Email").fill(adminEmail);
    await page.getByLabel("Password", { exact: true }).fill("admin passphrase here");
    await page.getByRole("button", { name: "Sign in" }).click();
    await page.getByRole("link", { name: "Admin" }).first().click();
    await page.waitForURL(/\/admin$/);
    await page.getByRole("heading", { name: "Dashboard" }).waitFor();
    await page.getByRole("navigation", { name: "Administration" }).getByRole("link", { name: "Users" }).click();
    await page.waitForURL(/\/admin\/users$/);
    await page.getByLabel("Search users").fill(email);
    const row = page.locator("li", { hasText: email });
    await row.waitFor();
    await row.getByLabel(/Role for/).selectOption("vendor");
    await page.getByRole("alertdialog").getByRole("button", { name: "Change role" }).click();
    await page.getByRole("alertdialog").waitFor({ state: "detached" });
    await row.getByLabel(/Role for/).and(page.locator(":enabled")).waitFor();
    await row.getByRole("button", { name: "Personal data" }).click();
    await row.getByLabel(/Why do you need/).fill("E2E support check");
    await row.getByRole("button", { name: "View" }).click();
    await row.getByText("Peanut: Severe reactions (for example anaphylaxis)").waitFor();
    await row.getByText(/Lagos, Nigeria/).waitFor();
    await page.getByRole("link", { name: "Audit log" }).click();
    await page.getByRole("cell", { name: "Personal data viewed" }).first().waitFor();
    await page.getByRole("cell", { name: "Role changed" }).first().waitFor();
    await page.getByRole("cell", { name: "user → vendor" }).first().waitFor();
  });

  await step("a moderator approves the held answer; members vote and report; decisions are logged", async () => {
    await page.getByRole("navigation", { name: "Administration" }).getByRole("link", { name: "Moderation queue" }).click();
    await page.waitForURL(/\/admin\/community$/);
    await page.getByRole("button", { name: /^Answers/ }).click();
    await page.getByRole("link", { name: heldAnswer }).click();
    await page.waitForURL(/\/admin\/community\/posts\/answer\/[a-f0-9]{24}$/);
    await page.getByText(/Held because it says a food is safe/).waitFor();
    await page.getByRole("button", { name: "Approve" }).click();
    await page.getByText("Published", { exact: true }).waitFor();

    await page.goto(questionUrl);
    const answer = page.locator("article", { hasText: answerText });
    await answer.getByRole("button", { name: "Helpful · 0" }).click();
    await answer.getByRole("button", { name: "Helpful · 1" }).waitFor();
    const comment = page.locator("li", { hasText: commentText });
    await comment.getByRole("button", { name: "Report" }).click();
    await comment.getByLabel("What's wrong?").selectOption("spam");
    await comment.getByRole("button", { name: "Send report" }).click();
    await comment.getByText("Reported. Thank you.").waitFor();

    await page.goto(`${WEB}/admin/community/reports`);
    const report = page.locator("li", { hasText: "Spam or advertising" }).first();
    await report.getByLabel("Status").selectOption("dismissed");
    await report.getByLabel(/Notes/).fill("Not spam: a thank-you comment.");
    await report.getByRole("button", { name: "Update" }).click();
    await page.getByRole("navigation", { name: "Community moderation" }).getByRole("link", { name: "Moderation log" }).click();
    await page.getByRole("cell", { name: "Post approved" }).first().waitFor();
    await page.getByRole("cell", { name: "Report updated" }).first().waitFor();
  });

  await step("vendor staff approve the listing, verify the business identity and check a dish, separately", async () => {
    await page.goto(`${WEB}/admin/vendors`);
    await page.getByRole("button", { name: /Waiting for review/ }).waitFor();
    await page.getByRole("link", { name: vendorName }).click();
    await page.waitForURL(/\/admin\/vendors\/[a-f0-9]{24}$/);
    await page.getByRole("button", { name: "Approve and publish" }).click();
    await page.getByText("Published").first().waitFor();
    await page.getByRole("button", { name: "Verify identity" }).click();
    await page.getByRole("button", { name: "Verify identity" }).waitFor({ state: "detached" });
    await page.getByText("Check, dispute or reset").click();
    await page.getByRole("button", { name: "Mark checked" }).click();
    await page.getByText(/Checked by Allergy Africa/).first().waitFor();
  });

  await step("the public directory filters to the listing and keeps identity and allergen checks apart", async () => {
    await page.goto(`${WEB}/vendors?country=NG&type=home_cook&dish=ofada`);
    await page.getByRole("button", { name: "Fish", exact: true }).first().click();
    await page.getByText(/No listing here is labelled allergen-safe/).waitFor();
    const card = page.locator("article", { hasText: vendorName });
    await card.getByText("1 dish the vendor says contains them").waitFor();
    await card.getByText("✓ Business identity verified").waitFor();
    await card.getByText("1 of 1 dishes checked by our team").waitFor();
    await card.getByRole("link", { name: vendorName }).click();
    await page.waitForURL(/\/vendors\/[a-z0-9-]+$/);
    await page.getByRole("heading", { name: vendorName }).waitFor();
    const checked = page.getByRole("region", { name: "What has been checked" });
    await checked.getByText(/It does not check the food/).waitFor();
    const dish = page.locator("article", { hasText: "Ofada stew" });
    await dish.getByText(/Checked by Allergy Africa/).waitFor();
    await dish.getByText("Fish").first().waitFor();
    await dish.getByText(/same pots as our egusi/).waitFor();
    const text = await page.locator("main").innerText();
    if (/allergen-safe(?! )/i.test(text.replace(/does not label any food as allergen-safe|No listing here is labelled allergen-safe/gi, ""))) throw new Error("page implies allergen safety");
    await page.goto(`${WEB}/vendors`);
    await page.getByRole("button", { name: "Clear my allergens" }).click();
    await page.goto(`${WEB}/admin/users`);
  });

  const announcementTitle = `E2E announcement ${stamp}`;
  await step("the admin dashboard counts real records; staff invite an account, export CSV, triage reports and feedback", async () => {
    await page.goto(`${WEB}/admin`);
    const registered = page.getByRole("link", { name: /Registered users/ });
    await registered.waitFor();
    const count = Number((await registered.innerText()).split("\n")[1].replace(/\D/g, ""));
    if (!(count >= 2)) throw new Error(`dashboard shows ${count} registered users`);
    await page.getByRole("link", { name: /Reported content/ }).waitFor();
    await page.getByRole("link", { name: /Pending approvals/ }).waitFor();

    // Invite an account: the person chooses their own password through the emailed link.
    const invited = `invited-${stamp}@example.test`;
    await page.goto(`${WEB}/admin/users`);
    await page.getByRole("button", { name: "Create account" }).click();
    const createForm = page.locator("form", { hasText: "Create an account" });
    await createForm.getByLabel("Email", { exact: true }).fill(invited);
    await createForm.getByLabel("Name", { exact: true }).fill("E2E Invited");
    await page.getByRole("button", { name: "Create and send invitation" }).click();
    await page.getByText(`Account created. Invitation sent to ${invited}.`).waitFor();
    const inviteLink = await emailedLink(invited, "/reset-password");
    const guest = await browser.newContext();
    const other = await guest.newPage();
    await other.goto(inviteLink);
    await other.getByLabel("New password", { exact: true }).fill("invited passphrase ok");
    await other.getByLabel("Confirm new password").fill("invited passphrase ok");
    await other.getByRole("button", { name: "Set new password" }).click();
    await other.getByText(/Your password has been changed/).waitFor();
    await guest.close();

    // CSV export of the filtered list.
    const searched = page.waitForResponse((r) => r.url().includes("/api/v1/admin/users?") && r.url().includes("q=invited"));
    await page.getByLabel("Search users").fill(invited);
    await searched;
    await page.locator("li", { hasText: invited }).waitFor();
    const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Export CSV" }).click()]);
    const csv = await download.path().then((p) => require("node:fs").readFileSync(p, "utf8"));
    if (!csv.includes(invited) || csv.split("\n").filter(Boolean).length !== 2) throw new Error(`unexpected users export: ${csv.slice(0, 200)}`);
    await page.getByText("Downloaded 1 row.").waitFor();

    // One list of reports from every source the viewer may handle.
    await page.goto(`${WEB}/admin/reports?status=any`);
    await page.locator("li", { hasText: "Spam or advertising" }).first().getByText("Dismissed").waitFor();

    // Feedback from the public form reaches staff.
    await page.goto(`${WEB}/feedback?page=/dishes/suya`);
    await page.getByLabel("What is it about?").selectOption("content_error");
    await page.getByLabel("Your message").fill(`E2E feedback ${stamp}: the suya page should mention groundnut.`);
    await page.getByRole("button", { name: "Send feedback" }).click();
    await page.getByRole("heading", { name: "Thank you" }).waitFor();
    await page.goto(`${WEB}/admin/feedback`);
    const item = page.locator("li", { hasText: `E2E feedback ${stamp}` });
    await item.getByRole("button", { name: "Resolved" }).click();
    await item.getByText("Resolved", { exact: true }).waitFor();

    // An announcement to one member.
    await page.goto(`${WEB}/admin/announcements`);
    await page.getByLabel("Title").fill(announcementTitle);
    await page.getByLabel("Message (optional)").fill("Thank you for testing AllergyAfrica.");
    await page.getByLabel("Chosen members").check();
    await page.getByLabel("Find a member by name or email").fill(email);
    await page.getByRole("button", { name: new RegExp(email.replace(/[.+]/g, "\\$&")) }).click();
    await page.getByRole("button", { name: "Review and send" }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Send to 1" }).click();
    await page.getByText("Sent to 1 member.").waitFor();

    // A site banner, switched on and off by a super administrator.
    await page.goto(`${WEB}/admin/settings`);
    await page.getByLabel("Show a banner at the top of every public page").check();
    await page.getByLabel("Message").fill(`E2E banner ${stamp}`);
    await page.getByRole("button", { name: "Review and save" }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Save" }).click();
    await page.getByRole("alertdialog").waitFor({ state: "detached" });
    await page.goto(WEB);
    await page.getByRole("region", { name: "Site announcement" }).getByText(`E2E banner ${stamp}`).waitFor();
    await page.goto(`${WEB}/admin/settings`);
    await page.getByLabel("Show a banner at the top of every public page").uncheck();
    await page.getByRole("button", { name: "Review and save" }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Save" }).click();
    await page.getByRole("alertdialog").waitFor({ state: "detached" });
    await page.goto(`${WEB}/admin/audit`);
    await page.getByRole("cell", { name: "Platform settings changed" }).first().waitFor();
    await page.getByRole("cell", { name: "Account created by staff" }).first().waitFor();
    await page.goto(`${WEB}/admin/users`);
  });

  await step("the food-knowledge CMS creates and publishes an article", async () => {
    const title = `E2E article ${stamp}`;
    await page.getByRole("navigation", { name: "Administration" }).getByRole("link", { name: "Dishes" }).click();
    await page.waitForURL(/\/admin\/content\/dishes$/);
    await page.getByRole("navigation", { name: "Content types" }).getByRole("link", { name: "Articles" }).click();
    await page.getByRole("link", { name: "New article" }).click();
    await page.getByLabel(/^Title/).fill(title);
    await page.getByLabel("Body (Markdown)").fill("## Checked in the browser\n\nThis article was written by the **end-to-end** test.");
    await page.getByRole("button", { name: "Create article" }).click();
    await page.waitForURL(/\/admin\/content\/articles\/[a-f0-9]{24}$/);
    await page.getByRole("button", { name: "Publish" }).click();
    await page.getByRole("heading", { name: "Status: Published" }).waitFor();
    await page.goto(`${WEB}/learn`);
    await page.getByRole("link", { name: title }).click();
    await page.getByRole("heading", { name: "Checked in the browser" }).waitFor();
  });

  await step("language admins assign a reviewer, add a translation, and a native-speaker review shows in the hub", async () => {
    await page.goto(`${WEB}/admin`);
    await page.getByRole("navigation", { name: "Administration" }).getByRole("link", { name: "Languages & translations" }).click();
    await page.waitForURL(/\/admin\/languages$/);
    await page.getByRole("link", { name: "Yoruba", exact: true }).click();
    await page.waitForURL(/\/admin\/languages\/yo$/);
    await page.getByRole("tab", { name: "Reviewers" }).click();
    await page.getByLabel("Find staff by name or email").fill(adminEmail);
    await page.getByRole("button", { name: "Assign E2E Admin" }).click();
    await page.getByText("native speaker · 0 approved").waitFor();
    await page.getByRole("tab", { name: "Translations" }).click();
    await page.getByText("You review Yoruba as a native speaker.").waitFor();
    // Missing translations are listed; a new one by this reviewer can't be approved by them.
    await page.getByLabel("Show").selectOption("missing");
    const eggs = page.locator("li", { hasText: "I am allergic to eggs." }).first();
    await eggs.getByRole("button", { name: /Add Yoruba translation/ }).click();
    await eggs.getByLabel("Text in Yoruba").fill("E2E Yoruba egg test");
    await eggs.getByRole("button", { name: "Add", exact: true }).click();
    await page.getByLabel("Show").selectOption("unreviewed");
    const own = page.locator("li", { hasText: "E2E Yoruba egg test" }).last();
    await own.getByText(/another reviewer must approve it/).waitFor();
    // Approve an imported translation as a native speaker.
    const peanut = page.locator("li", { hasText: "Mo ní àìlera sí ẹ̀pà." }).last();
    await peanut.getByRole("button", { name: "Approve as native speaker" }).click();
    await page.getByLabel("Show").selectOption("native_verified");
    await page.locator("li", { hasText: "Mo ní àìlera sí ẹ̀pà." }).last().getByText("Checked by a native speaker").waitFor();
    await page.goto(`${WEB}/languages/yo`);
    await page.locator("li", { hasText: "Mo ní àìlera sí ẹ̀pà." }).last().getByText("Checked by a native speaker").waitFor();
  });

  await step("staff see AI usage, cost and user feedback", async () => {
    await page.goto(`${WEB}/admin`);
    await page.getByRole("navigation", { name: "Administration" }).getByRole("link", { name: "Usage & cost" }).click();
    await page.waitForURL(/\/admin\/ai$/);
    await page.getByText("Requests", { exact: true }).first().waitFor();
    await page.getByText("e2e/stand-in").first().waitFor();
    await page.getByText(/E2E guest feedback/).waitFor();
    // Stored checks: the list shows an excerpt; opening one is audited.
    await page.getByRole("navigation", { name: "Administration" }).getByRole("link", { name: "Analysis history" }).click();
    await page.waitForURL(/\/admin\/ai\/analyses$/);
    await page.getByRole("table").getByRole("link").first().click();
    await page.waitForURL(/\/admin\/ai\/analyses\/[a-f0-9]{24}$/);
    await page.getByText(/Your viewing of this check has been recorded/).waitFor();
    await page.getByRole("heading", { name: "What was asked" }).waitFor();
    await page.goto(`${WEB}/admin/audit`);
    await page.getByRole("cell", { name: "AI analysis opened" }).first().waitFor();
  });

  await step("editors upload dish photos and record review flags", async () => {
    const sharp = require("sharp");
    const png = await sharp({ create: { width: 2000, height: 1500, channels: 3, background: { r: 190, g: 90, b: 40 } } }).png().toBuffer();
    await page.goto(`${WEB}/admin/content/dishes`);
    await page.getByLabel("Search dishes").fill("suya");
    await page.getByRole("link", { name: "Suya", exact: true }).click();
    await page.getByRole("heading", { name: "Computed allergens" }).waitFor();
    await page.getByLabel("Image (JPEG, PNG or WebP, up to 8 MB)").setInputFiles({ name: "suya.png", mimeType: "image/png", buffer: png });
    await page.getByLabel("Alt text (required)").fill("Suya skewers on a charcoal grill");
    await page.getByRole("button", { name: "Upload image" }).click();
    await page.getByText("Cover image").waitFor();
    await page.getByLabel("Add a flag").fill("E2E: confirm the yaji recipe with a Hausa cook.");
    await page.getByRole("button", { name: "Save review" }).click();
    await page.getByText("Review saved.").waitFor();
    await page.goto(`${WEB}/dishes/suya`);
    const img = page.getByRole("img", { name: "Suya skewers on a charcoal grill" }).first();
    await img.waitFor();
    for (let i = 0; i < 50 && !(await img.evaluate((el) => el.complete && el.naturalWidth > 0)); i++) await page.waitForTimeout(100);
    const width = await img.evaluate((el) => el.naturalWidth);
    if (width !== 1600) throw new Error(`expected the photo to be resized to 1600px wide, got ${width}`);
    await page.getByText("E2E: confirm the yaji recipe with a Hausa cook.").waitFor();
    await page.getByRole("button", { name: "Sign out", exact: true }).click();
    await page.getByRole("link", { name: "Sign in" }).first().waitFor();
  });

  await step("regular users cannot open the admin area", async () => {
    await page.goto(`${WEB}/login?next=/admin/users`);
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Password", { exact: true }).fill(resetPassword);
    await page.getByRole("button", { name: "Sign in" }).click();
    await page.getByRole("heading", { name: "Access denied" }).waitFor();
  });

  await step("members are notified about votes and moderation decisions", async () => {
    await page.goto(WEB);
    await page.getByRole("link", { name: /^Notifications, \d+ unread$/ }).first().click();
    await page.waitForURL(/\/notifications$/);
    await page.getByRole("link", { name: "E2E Admin found your answer helpful" }).waitFor();
    await page.getByRole("link", { name: "Your answer was approved and is now public" }).waitFor();
    await page.getByText(`Announcement: ${announcementTitle}`).waitFor();
    await page.getByText("Thank you for testing AllergyAfrica.").waitFor();
    await page.getByRole("button", { name: /^Mark all as read/ }).click();
    await page.getByRole("link", { name: "Notifications", exact: true }).first().waitFor();
  });

  await step("deactivation signs out and blocks future sign-ins", async () => {
    await page.goto(`${WEB}/account/deactivate`);
    await page.getByLabel("Current password").fill(resetPassword);
    await page.getByRole("checkbox").check();
    await page.getByRole("button", { name: "Deactivate account" }).click();
    await page.getByText(/Your account has been deactivated/).waitFor();
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Password", { exact: true }).fill(resetPassword);
    await page.getByRole("button", { name: "Sign in" }).click();
    await page.getByRole("alert").filter({ hasText: /deactivated/ }).waitFor();
  });

  await step("mobile navigation works", async () => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(WEB);
    const menu = page.getByRole("button", { name: "Menu" });
    await menu.click();
    await page.getByRole("navigation", { name: "Main (mobile)" }).getByRole("link", { name: "Vendors" }).click();
    await page.waitForURL(/\/vendors$/);
  });

  await step("no unexpected HTTP failures or console errors", async () => {
    const expected = new Set([
      "POST /api/v1/auth/refresh → 401", // anonymous session probe on page load
      "POST /api/v1/vendor-dashboard/vendors → 400", // the deliberate empty and "nut-free" registrations above
      "POST /api/v1/vendor-dashboard/vendors → 403", // registering before confirming the email address
      "POST /api/v1/auth/login → 403", // signing in to the deactivated account
    ]);
    const unexpected = [...failureDetails.filter((r) => !expected.has(r.replace(/ [A-Z_]*$/, ""))), ...consoleErrors];
    if (unexpected.length) throw new Error(unexpected.join("\n"));
  });
} catch (err) {
  console.error(err.message);
  results.push({ name: "setup", ok: false });
} finally {
  await browser?.close();
  for (const c of children) c.kill("SIGTERM");
  aiStandIn?.close();
  await mongo?.stop();
  rmSync(uploadDir, { recursive: true, force: true });
}

const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
