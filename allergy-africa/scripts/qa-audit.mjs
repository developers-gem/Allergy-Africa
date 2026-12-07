#!/usr/bin/env node
/**
 * Browser QA audit (npm run test:qa). Starts the real stack like the e2e smoke test (in-memory MongoDB,
 * seeded data, API server, production client build) and checks every page as a guest, a member and a
 * super administrator:
 *
 *   - accessibility: axe-core, WCAG 2.0/2.1 A and AA rules; any serious or critical violation fails
 *   - mobile layout: no horizontal scrolling at 360 px (Android) and 390 px (iPhone), and tablet 768 px
 *   - broken links: every internal link found on those pages is opened and must not be a not-found page
 *   - console errors and failed API requests (other than expected 401s for guests)
 *   - error and empty states: API failures show a retry; searches with no match show an empty state
 *
 * Writes a JSON report to QA_REPORT (default: qa-report.json in the working directory).
 */
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(path.join(root, "server", "package.json"));
const { MongoMemoryReplSet } = require("mongodb-memory-server");
const { chromium, devices } = createRequire(path.join(root, "noop.js"))("playwright");
const AXE = readFileSync(createRequire(path.join(root, "noop.js")).resolve("axe-core/axe.min.js"), "utf8");

const API_PORT = Number(process.env.QA_API_PORT ?? 4200);
const WEB_PORT = Number(process.env.QA_WEB_PORT ?? 4273);
const WEB = `http://localhost:${WEB_PORT}`;
const API = `http://127.0.0.1:${API_PORT}/api/v1`;
const children = [];
const uploadDir = mkdtempSync(path.join(tmpdir(), "aa-qa-uploads-"));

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
const run = (cmd, args, opts) =>
  new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { ...opts, stdio: ["ignore", "pipe", "pipe"] });
    let out = "";
    child.stdout.on("data", (d) => (out += d));
    child.stderr.on("data", (d) => (out += d));
    child.on("close", (code) => (code === 0 ? resolve(out) : reject(new Error(`${cmd} ${args.join(" ")} failed:\n${out}`))));
  });
async function waitFor(url, child) {
  for (let i = 0; i < 160; i++) {
    if (child.exitCode !== null) throw new Error(`${child.name} exited:\n${child.log()}`);
    try {
      if ((await fetch(url)).ok) return;
    } catch {
      /* not up yet */
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Timed out waiting for ${url}`);
}
const api = async (method, p, body, token) => {
  const res = await fetch(`${API}${p}`, { method, headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`${method} ${p} → ${res.status} ${JSON.stringify(json.error ?? json)}`);
  return json.data;
};

const report = { startedAt: new Date().toISOString(), pages: [], axe: {}, overflow: [], brokenLinks: [], consoleErrors: [], failedRequests: [], states: [], checks: [] };
const check = (name, ok, detail = "") => {
  report.checks.push({ name, ok, detail });
  console.log(`  ${ok ? "✓" : "✗"} ${name}${detail ? ` — ${detail}` : ""}`);
};

let mongo;
let browser;
try {
  mongo = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: "wiredTiger" } });
  const MONGODB_URI = mongo.getUri("allergy-africa-qa");
  await run(process.execPath, ["scripts/seed.js"], { cwd: path.join(root, "server"), env: { ...process.env, MONGODB_URI } });
  const server = start("server", process.execPath, ["src/server.js"], {
    cwd: path.join(root, "server"),
    env: { PATH: process.env.PATH, NODE_ENV: "development", PORT: String(API_PORT), MONGODB_URI, CORS_ORIGINS: WEB, APP_URL: WEB, JWT_ACCESS_SECRET: randomBytes(32).toString("hex"), LOG_LEVEL: "warn", EMAIL_TRANSPORT: "log", REQUIRE_EMAIL_VERIFICATION: "false", STORAGE_DRIVER: "local", UPLOAD_DIR: uploadDir, RATE_LIMIT_ENABLED: "false" },
  });
  await waitFor(`${API}/ready`, server);
  if (!process.env.QA_SKIP_BUILD) await run("npm", ["run", "build", "-w", "client"], { cwd: root, env: { ...process.env, VITE_SITE_URL: `http://localhost:${WEB_PORT}`, VITE_ALLOW_INCOMPLETE_LEGAL: "true" } });
  const web = start("client", process.execPath, [path.join(root, "node_modules", "vite", "bin", "vite.js"), "preview", "--port", String(WEB_PORT), "--strictPort"], {
    cwd: path.join(root, "client"),
    env: { ...process.env, DEV_API_PROXY_TARGET: `http://127.0.0.1:${API_PORT}` },
  });
  await waitFor(WEB, web);

  // Accounts and some community content to show.
  const stamp = Date.now();
  const member = { email: `qa-member-${stamp}@example.test`, password: "qa member passphrase", displayName: "QA Member" };
  const admin = { email: `qa-admin-${stamp}@example.test`, password: "qa admin passphrase", displayName: "QA Admin" };
  const m = await api("POST", "/auth/register", member);
  await api("POST", "/auth/register", admin);
  await run(process.execPath, ["scripts/set-role.js", admin.email, "super_admin"], { cwd: path.join(root, "server"), env: { PATH: process.env.PATH, MONGODB_URI } });
  const question = await api("POST", "/questions", { title: "Does ofe onugbu usually contain crayfish?", body: "Asking for a friend who reacts to shellfish.", language: "en", category: "dish" }, m.accessToken).catch(async () =>
    api("POST", "/questions", { title: "Does ofe onugbu usually contain crayfish?", body: "Asking for a friend who reacts to shellfish.", language: "en" }, m.accessToken),
  );
  const first = async (p) => (await api("GET", p))[0];
  const dish = await first("/dishes?limit=1");
  const ingredient = await first("/ingredients?limit=1");
  const allergen = await first("/allergens");
  const article = await first("/articles?limit=1");

  const PUBLIC = ["/", "/checker", "/dishes", `/dishes/${dish.slug}`, "/ingredients", `/ingredients/${ingredient.slug}`, "/allergens", `/allergens/${allergen.slug}`, "/learn", `/learn/${article.slug}`, "/languages", "/languages/yo", "/vendors", "/community", `/community/questions/${question.id}`, "/feedback", "/login", "/register", "/forgot-password", "/this-page-does-not-exist"];
  const MEMBER = ["/account", "/account/profile", "/account/allergies", "/account/saved", "/account/community", "/account/notifications", "/account/ai-history", "/account/security", "/account/sessions", "/account/deactivate", "/notifications", "/community/ask", "/vendor-dashboard"];
  const ADMIN = ["/admin", "/admin/users", "/admin/roles", "/admin/content/dishes", "/admin/content/ingredients", "/admin/content/allergens", "/admin/content/articles", "/admin/languages", "/admin/languages/phrases", "/admin/languages/yo", "/admin/vendors", "/admin/vendors/reports", "/admin/community", "/admin/community/reports", "/admin/community/members", "/admin/community/log", "/admin/ai", "/admin/ai/analyses", "/admin/reports", "/admin/feedback", "/admin/announcements", "/admin/audit", "/admin/settings"];

  browser = await chromium.launch();
  const VIEWPORTS = {
    desktop: { viewport: { width: 1280, height: 900 } },
    android: devices["Pixel 5"] ? { ...devices["Pixel 5"], viewport: { width: 360, height: 760 } } : { viewport: { width: 360, height: 760 }, isMobile: true, hasTouch: true },
    iphone: devices["iPhone 13"] ?? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true },
    tablet: devices["iPad Mini"] ?? { viewport: { width: 768, height: 1024 }, isMobile: true, hasTouch: true },
  };
  const links = new Map(); // path → first page it was found on

  async function signIn(page, who) {
    await page.goto(`${WEB}/login`);
    await page.getByLabel("Email").fill(who.email);
    await page.getByLabel("Password", { exact: true }).fill(who.password);
    await page.getByRole("button", { name: "Sign in" }).click();
    await page.waitForURL((u) => !u.pathname.startsWith("/login"));
  }

  async function audit(role, paths, who) {
    for (const [vp, opts] of Object.entries(VIEWPORTS)) {
      if (vp === "tablet" && role === "admin") continue;
      const context = await browser.newContext(opts);
      const page = await context.newPage();
      page.on("console", (msg) => msg.type() === "error" && !msg.text().startsWith("Failed to load resource") && report.consoleErrors.push({ role, vp, url: page.url(), text: msg.text() }));
      page.on("pageerror", (e) => report.consoleErrors.push({ role, vp, url: page.url(), text: e.message }));
      page.on("response", (r) => {
        if (r.status() >= 400 && r.url().includes("/api/") && !(r.status() === 401 && /auth\/(refresh|me)/.test(r.url()))) report.failedRequests.push({ role, vp, page: page.url(), request: `${r.request().method()} ${new URL(r.url()).pathname} → ${r.status()}` });
      });
      if (who) await signIn(page, who);
      for (const p of paths) {
        await page.goto(`${WEB}${p}`, { waitUntil: "networkidle" });
        await page.waitForTimeout(150);
        const title = await page.title();
        const notFound = (await page.getByText(/^Page not found$|There is no admin page at this address/).count()) > 0;
        if (vp === "desktop") report.pages.push({ role, path: p, title, notFound });
        // Horizontal overflow (content wider than the screen).
        const overflow = await page.evaluate(() => {
          const w = document.documentElement.clientWidth;
          const offenders = [...document.querySelectorAll("body *")]
            .filter((el) => {
              const r = el.getBoundingClientRect();
              return r.right > w + 1 && r.width > 0 && getComputedStyle(el).position !== "fixed" && !el.closest("[class*='overflow-x-auto'],[class*='overflow-auto'],[class*='overflow-hidden'],.sr-only");
            })
            .slice(0, 3)
            .map((el) => `${el.tagName.toLowerCase()}.${String(el.className).split(" ").slice(0, 3).join(".")}`);
          return { scroll: document.documentElement.scrollWidth > w + 1, offenders };
        });
        if (overflow.scroll) report.overflow.push({ role, vp, path: p, offenders: overflow.offenders });
        // Accessibility (one viewport per page is enough for rules; run on desktop and iphone).
        if (vp === "desktop" || vp === "iphone") {
          await page.addScriptTag({ content: AXE });
          const result = await page.evaluate(() => window.axe.run(document, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"] }, resultTypes: ["violations"] }));
          for (const v of result.violations) {
            const key = `${v.id}`;
            report.axe[key] ??= { impact: v.impact, help: v.help, pages: [], examples: [] };
            report.axe[key].pages.push(`${vp} ${p}`);
            if (report.axe[key].examples.length < 3) report.axe[key].examples.push(...v.nodes.slice(0, 1).map((n) => `${p}: ${n.target.join(" ")} — ${n.failureSummary?.split("\n")[1]?.trim() ?? ""}`));
          }
        }
        if (vp === "desktop") {
          for (const href of await page.$$eval("a[href]", (as) => as.map((a) => a.getAttribute("href")))) {
            if (!href || !href.startsWith("/") || href.startsWith("//") || href.startsWith("/api/")) continue;
            const clean = href.split("#")[0];
            if (!links.has(clean)) links.set(clean, { from: p, role });
          }
        }
      }
      await context.close();
    }
  }

  console.log("Auditing pages…");
  await audit("guest", PUBLIC);
  await audit("member", MEMBER, member);
  await audit("admin", ADMIN, admin);

  console.log("Checking links…");
  {
    const contexts = {};
    for (const role of ["guest", "member", "admin"]) {
      contexts[role] = await browser.newContext();
      const page = await contexts[role].newPage();
      if (role !== "guest") await signIn(page, role === "member" ? member : admin);
      contexts[role].page = page;
    }
    const visited = new Set([...PUBLIC, ...MEMBER, ...ADMIN]);
    for (const [href, { from, role }] of links) {
      if (visited.has(href) || /\/(logout|sign-?out)/.test(href)) continue;
      visited.add(href);
      const page = contexts[role].page;
      await page.goto(`${WEB}${href}`, { waitUntil: "networkidle" });
      const missing = (await page.getByText(/^Page not found$|There is no admin page at this address|couldn't find/i).count()) > 0;
      if (missing) report.brokenLinks.push({ href, from, role });
    }
    report.linksChecked = visited.size;
    for (const c of Object.values(contexts)) await c.close();
  }

  console.log("Checking error and empty states…");
  {
    const context = await browser.newContext();
    const page = await context.newPage();
    await page.route("**/api/v1/dishes?**", (r) => r.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ error: { code: "INTERNAL_ERROR", message: "Something went wrong on our side. Please try again.", requestId: "qa" } }) }));
    await page.goto(`${WEB}/dishes`);
    const retry = page.getByRole("button", { name: "Try again" });
    await retry.first().waitFor({ timeout: 10000 }).catch(() => {});
    report.states.push({ name: "dish list API failure shows an error with retry", ok: (await retry.count()) > 0 });
    await page.unroute("**/api/v1/dishes?**");
    await page.route("**/api/v1/**", (r) => r.abort("internetdisconnected"));
    await page.goto(`${WEB}/ingredients`).catch(() => {});
    await page.waitForTimeout(1500);
    const offline = await page.locator("body").innerText();
    report.states.push({ name: "offline API shows a readable message, not a blank page", ok: offline.trim().length > 50 && !/undefined|\[object/.test(offline) });
    await page.unroute("**/api/v1/**");
    await page.goto(`${WEB}/dishes?q=zzzzqqqxx`);
    const noDishes = page.getByText(/^No dishes (found|match)/);
    await noDishes.first().waitFor({ timeout: 10000 }).catch(() => {});
    report.states.push({ name: "dish search with no match shows an empty state", ok: (await noDishes.count()) > 0 });
    await page.goto(`${WEB}/community?q=zzzzqqqxx`);
    await page.waitForLoadState("networkidle");
    report.states.push({ name: "community search with no match shows an empty state", ok: (await page.getByText(/No (questions|discussions)/i).count()) > 0 });
    await context.close();
  }

  // Summary
  const seriousAxe = Object.entries(report.axe).filter(([, v]) => ["serious", "critical"].includes(v.impact));
  const unexpected404 = report.pages.filter((p) => p.notFound && p.path !== "/this-page-does-not-exist");
  check(`${report.pages.length} pages render (guest, member, admin)`, unexpected404.length === 0, unexpected404.map((p) => p.path).join(", "));
  check("no serious or critical accessibility violations (axe, WCAG 2.1 AA)", seriousAxe.length === 0, seriousAxe.map(([k, v]) => `${k} (${v.impact}, ${v.pages.length} pages)`).join("; "));
  check("no horizontal scrolling on phones, tablets or desktop", report.overflow.length === 0, report.overflow.slice(0, 6).map((o) => `${o.vp} ${o.path} [${o.offenders.join(", ")}]`).join("; "));
  check(`no broken internal links (${report.linksChecked} checked)`, report.brokenLinks.length === 0, report.brokenLinks.map((l) => `${l.href} (on ${l.from})`).join("; "));
  check("no console errors", report.consoleErrors.length === 0, [...new Set(report.consoleErrors.map((e) => e.text.slice(0, 120)))].slice(0, 5).join("; "));
  check("no failed API requests", report.failedRequests.length === 0, [...new Set(report.failedRequests.map((r) => r.request))].slice(0, 8).join("; "));
  for (const s of report.states) check(s.name, s.ok);
  const minor = Object.entries(report.axe).filter(([, v]) => !["serious", "critical"].includes(v.impact));
  if (minor.length) console.log(`  (minor/moderate axe findings: ${minor.map(([k, v]) => `${k} ${v.impact} ×${v.pages.length}`).join(", ")})`);
} catch (err) {
  console.error(err);
  report.checks.push({ name: "audit ran", ok: false, detail: err.message });
} finally {
  writeFileSync(process.env.QA_REPORT ?? "qa-report.json", JSON.stringify(report, null, 2));
  await browser?.close();
  for (const c of children) c.kill();
  await mongo?.stop();
  rmSync(uploadDir, { recursive: true, force: true });
}
const failed = report.checks.filter((c) => !c.ok).length;
console.log(`\n${report.checks.length - failed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
