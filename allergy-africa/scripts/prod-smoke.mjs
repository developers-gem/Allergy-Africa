#!/usr/bin/env node
/**
 * Production smoke test.
 *
 * LOCAL mode (default): `npm run test:prod-smoke`
 *   Runs the release the way production does, on this machine, and drives it with Chromium:
 *    - the API with NODE_ENV=production (all production configuration guards on), or the Docker
 *      image if SMOKE_DOCKER_IMAGE is set, behind an HTTPS proxy on its own origin (like api.example.org);
 *    - the client built with production variables, served over HTTPS by a static server that applies
 *      the generated _headers (CSP, HSTS…) and _redirects files exactly as Cloudflare Pages/Netlify do;
 *    - a real SMTP server receiving the emails (verification and password reset links are followed);
 *    - a fresh replica-set database, seeded and index-checked with the production scripts, and the
 *      preflight check, which must pass.
 *   AI is left unconfigured (no key is available to the test): the checker must say so clearly.
 *
 * REMOTE mode: read-only checks against a deployed site. Creates no accounts, sends no emails.
 *   SMOKE_SITE_URL=https://allergyafrica.org SMOKE_API_URL=https://api.allergyafrica.org/api/v1 npm run test:prod-smoke
 *   Optional SMOKE_EXPECT_RELEASE=<release> fails if the API reports a different release.
 *
 * Writes prod-smoke-report.json. Exit code 1 if any step fails.
 */
import { execFileSync, spawn } from "node:child_process";
import { createReadStream, existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import http from "node:http";
import https from "node:https";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { randomBytes } from "node:crypto";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const requireServer = createRequire(path.join(root, "server", "package.json"));
const requireRoot = createRequire(path.join(root, "package.json"));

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

const results = [];
const children = [];
const servers = [];
let browser;
let reportedRelease = null;

async function step(name, fn) {
  const started = Date.now();
  try {
    await fn();
    results.push({ name, ok: true, ms: Date.now() - started });
    console.log(`  ✓ ${name}`);
  } catch (err) {
    results.push({ name, ok: false, error: err.message });
    console.log(`  ✗ ${name}\n    ${String(err.message).split("\n").slice(0, 12).join("\n    ")}`);
  }
}

const assert = (cond, msg) => {
  if (!cond) throw new Error(msg);
};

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

function run(cmd, args, opts) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { ...opts, stdio: ["ignore", "pipe", "pipe"] });
    let out = "";
    child.stdout.on("data", (d) => (out += d));
    child.stderr.on("data", (d) => (out += d));
    child.on("error", reject);
    child.on("close", (code) => (code === 0 ? resolve(out) : reject(Object.assign(new Error(`${path.basename(args[0] ?? cmd)} exited ${code}:\n${out}`), { out, code }))));
  });
}

async function waitFor(url, child, timeoutMs = 45_000, fetchOpts = {}) {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    if (child && child.exitCode !== null) throw new Error(`${child.name} exited early:\n${child.log()}`);
    try {
      const res = await fetch(url, fetchOpts);
      if (res.ok) return;
    } catch {
      /* not up yet */
    }
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error(`Timed out waiting for ${url}${child ? `\n${child.log()}` : ""}`);
}

// ─── Remote mode ────────────────────────────────────────────────────────────
async function remote(siteUrl, apiUrl) {
  const site = siteUrl.replace(/\/+$/, "");
  const api = apiUrl.replace(/\/+$/, "");
  console.log(`Remote smoke test: ${site} (API ${api})`);
  const shared = await browserChecks({ site, api, remote: true });
  await finalBrowserChecks(shared);
}

// ─── Checks shared by both modes (read-only) ────────────────────────────────
async function browserChecks({ site, api, remote: isRemote, apiFetch = fetch, pageOpts = {} }) {
  const siteOrigin = new URL(site).origin;
  const apiOrigin = new URL(api).origin;

  await step("API health reports the running release", async () => {
    const body = await (await apiFetch(`${api}/health`)).json();
    assert(body.data?.status === "ok", `health: ${JSON.stringify(body)}`);
    reportedRelease = body.data.release;
    if (process.env.SMOKE_EXPECT_RELEASE) assert(body.data.release === process.env.SMOKE_EXPECT_RELEASE, `release is ${body.data.release}, expected ${process.env.SMOKE_EXPECT_RELEASE}`);
    console.log(`    version ${body.data.version}, release ${body.data.release ?? "(not set)"}`);
  });

  await step("API readiness: database reachable", async () => {
    const res = await apiFetch(`${api}/ready`);
    const body = await res.json();
    assert(res.status === 200 && body.data.database === true, `ready: ${res.status} ${JSON.stringify(body)}`);
    console.log(`    AI configured: ${body.data.ai}`);
  });

  await step("API sends security headers and rejects unknown origins", async () => {
    const ok = await apiFetch(`${api}/health`, { headers: { Origin: siteOrigin } });
    assert(ok.headers.get("access-control-allow-origin") === siteOrigin, `CORS allow-origin for the site is ${ok.headers.get("access-control-allow-origin")}`);
    assert(ok.headers.get("access-control-allow-credentials") === "true", "credentials not allowed for the site");
    for (const h of ["strict-transport-security", "x-content-type-options", "content-security-policy"]) assert(ok.headers.get(h), `missing ${h}`);
    assert(!ok.headers.get("x-powered-by"), "x-powered-by is exposed");
    const evil = await apiFetch(`${api}/health`, { headers: { Origin: "https://evil.example" } });
    assert(evil.status === 403, `unknown origin answered ${evil.status}`);
  });

  await step("API errors are JSON without internals", async () => {
    const res = await apiFetch(`${api}/no-such-route`);
    const body = await res.json();
    assert(res.status === 404 && body.error?.code === "ROUTE_NOT_FOUND" && body.error.requestId, JSON.stringify(body));
    assert(!/stack|node_modules|at .*\.js/.test(JSON.stringify(body)), "error body leaks internals");
  });

  await step("API documentation is served", async () => {
    const spec = await (await apiFetch(`${api}/docs/openapi.json`)).json();
    assert(spec.openapi?.startsWith("3.") && Object.keys(spec.paths).length > 100, "OpenAPI document incomplete");
    const ui = await apiFetch(`${api}/docs/`);
    assert(ui.status === 200 && (await ui.text()).includes("swagger"), `docs UI answered ${ui.status}`);
  });

  let sitemapUrls = [];
  await step("sitemap lists public pages on the site's origin", async () => {
    const res = await apiFetch(`${api}/sitemap.xml`);
    const xml = await res.text();
    assert(res.status === 200 && xml.startsWith("<?xml"), `sitemap answered ${res.status}`);
    sitemapUrls = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
    assert(sitemapUrls.length > 10, `only ${sitemapUrls.length} URLs`);
    const foreign = sitemapUrls.filter((u) => !u.startsWith(`${siteOrigin}/`));
    assert(!foreign.length, `URLs outside ${siteOrigin}: ${foreign.slice(0, 3).join(", ")} (check APP_URL)`);
    assert(!sitemapUrls.some((u) => /\/(admin|account)\b/.test(u)), "private pages in sitemap");
    console.log(`    ${sitemapUrls.length} URLs`);
  });

  await step("robots.txt blocks private pages and points to the sitemap", async () => {
    const res = await apiFetch(`${site}/robots.txt`);
    const txt = await res.text();
    assert(res.status === 200, `robots.txt answered ${res.status}`);
    assert(/^Disallow: \/admin$/m.test(txt) && /^Disallow: \/account$/m.test(txt), "private paths not disallowed");
    assert(txt.includes(`Sitemap: ${api}/sitemap.xml`), `Sitemap line doesn't point to ${api}/sitemap.xml`);
  });

  await step("site sends security and cache headers; unknown paths fall back to the app", async () => {
    const res = await apiFetch(`${site}/`);
    const csp = res.headers.get("content-security-policy") ?? "";
    assert(csp.includes("script-src 'self'") && csp.includes("frame-ancestors 'none'"), `CSP missing or weak: "${csp}"`);
    assert(csp.includes(apiOrigin), "CSP connect-src doesn't allow the API origin");
    assert(res.headers.get("strict-transport-security"), "no HSTS header");
    assert(res.headers.get("x-content-type-options") === "nosniff", "no nosniff header");
    const html = await res.text();
    assert(html.includes(`<link rel="canonical" href="${siteOrigin}/"`), "canonical link not set to the site origin (VITE_SITE_URL)");
    assert(!html.includes("%VITE_"), "unreplaced build variable in index.html");
    const asset = html.match(/\/assets\/[^"]+\.js/)?.[0];
    assert(asset, "no script asset in index.html");
    const a = await apiFetch(`${site}${asset}`);
    assert(/immutable/.test(a.headers.get("cache-control") ?? ""), `assets not cached immutably: ${a.headers.get("cache-control")}`);
    const map = await apiFetch(`${site}${asset}.map`);
    const mapBody = map.status === 200 ? await map.text() : "";
    assert(!mapBody.includes('"mappings"'), "source maps are publicly downloadable: don't upload *.map files to the host");
    const deep = await apiFetch(`${site}/dishes/some-dish`);
    assert(deep.status === 200 && (await deep.text()).includes('id="root"'), `deep link answered ${deep.status}`);
  });

  if (isRemote && siteOrigin.startsWith("https://")) {
    await step("plain HTTP redirects to HTTPS", async () => {
      const res = await new Promise((resolve, reject) => http.get(siteOrigin.replace("https://", "http://"), resolve).on("error", reject));
      assert([301, 302, 307, 308].includes(res.statusCode) && res.headers.location?.startsWith("https://"), `http:// answered ${res.statusCode} ${res.headers.location ?? ""}`);
    });
  }

  const { chromium } = loadPlaywright();
  browser ??= await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, ...pageOpts });
  const page = await context.newPage();
  const consoleErrors = [];
  const foreignRequests = new Set();
  page.on("console", (m) => m.type() === "error" && !m.text().startsWith("Failed to load resource") && consoleErrors.push(m.text()));
  page.on("pageerror", (e) => consoleErrors.push(e.message));
  page.on("request", (r) => {
    const o = new URL(r.url()).origin;
    if (o !== siteOrigin && o !== apiOrigin && !o.startsWith("data:") && o !== "null") foreignRequests.add(o);
  });

  await step("home page renders with data from the API", async () => {
    await page.goto(site);
    await page.getByRole("heading", { level: 1 }).first().waitFor();
    await page.locator('a[href^="/dishes/"]').first().waitFor();
    assert((await page.title()).includes("AllergyAfrica"), `title: ${await page.title()}`);
  });

  await step("dish page has its own title, description and canonical URL", async () => {
    const dishUrl = sitemapUrls.find((u) => /\/dishes\/[^/]+$/.test(u));
    assert(dishUrl, "no dish in the sitemap");
    const slug = dishUrl.split("/").pop();
    const dish = (await (await apiFetch(`${api}/dishes/${slug}`)).json()).data;
    await page.goto(dishUrl);
    await page.getByRole("heading", { level: 1, name: dish.name }).waitFor();
    await page.waitForFunction((name) => document.title.includes(name), dish.name, { timeout: 5000 }).catch(async () => {
      throw new Error(`title "${await page.title()}" doesn't name the dish "${dish.name}"`);
    });
    const description = await page.locator('meta[name="description"]').getAttribute("content");
    if (dish.description) assert(description === dish.description.replace(/\s+/g, " ").trim().slice(0, 300), `description "${description}"`);
    const canonical = await page.locator('link[rel="canonical"]').getAttribute("href");
    assert(canonical === dishUrl, `canonical ${canonical} ≠ ${dishUrl}`);
    assert((await page.locator('meta[name="robots"]').getAttribute("content")) === "index, follow", "dish page not indexable");
    assert((await page.locator('meta[name="description"]').count()) === 1, "duplicate description tags");
  });

  await step("privacy notice and terms are linked from every page", async () => {
    await page.getByRole("contentinfo").getByRole("link", { name: "Privacy" }).click();
    await page.getByRole("heading", { level: 1, name: "Privacy notice" }).waitFor();
    await page.getByText(/sent to our AI provider/).first().waitFor();
    await page.getByRole("contentinfo").getByRole("link", { name: "Terms" }).click();
    await page.getByRole("heading", { level: 1, name: "Terms of use" }).waitFor();
    await page.getByText("No dish is ever confirmed safe.").waitFor();
    const reviewNotice = await page.getByText(/being reviewed and may change/).count();
    console.log(`    legal texts: ${reviewNotice ? "marked as under review (VITE_LEGAL_APPROVED is not true)" : "approved"}`);
  });

  await step("private and missing pages are not indexable", async () => {
    await page.goto(`${site}/login`);
    await page.getByRole("button", { name: "Sign in" }).waitFor();
    assert((await page.locator('meta[name="robots"]').getAttribute("content")).startsWith("noindex"), "login page indexable");
    await page.goto(`${site}/no-such-page-${Date.now()}`);
    await page.getByRole("heading", { name: "Page not found" }).waitFor();
    assert((await page.locator('meta[name="robots"]').getAttribute("content")).startsWith("noindex"), "not-found page indexable");
  });

  return { context, page, consoleErrors, foreignRequests };
}

async function finalBrowserChecks({ consoleErrors, foreignRequests }) {
  await step("no console errors or CSP violations, no third-party requests", async () => {
    assert(!consoleErrors.length, `console errors:\n${consoleErrors.slice(0, 8).join("\n")}`);
    assert(!foreignRequests.size, `requests to other origins: ${[...foreignRequests].join(", ")}`);
  });
}

// ─── Local mode ─────────────────────────────────────────────────────────────
function makeCertificate(dir) {
  const key = path.join(dir, "key.pem");
  const cert = path.join(dir, "cert.pem");
  execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", key, "-out", cert, "-days", "1", "-subj", "/CN=localhost", "-addext", "subjectAltName=DNS:localhost"], { stdio: "ignore" });
  return { key: readFileSync(key), cert: readFileSync(cert) };
}

/** HTTPS in front of the API, like a platform's load balancer: adds X-Forwarded-*. */
function tlsProxy(tls, port, target) {
  const server = https.createServer(tls, (req, res) => {
    const upstream = http.request(
      { host: "127.0.0.1", port: target, path: req.url, method: req.method, headers: { ...req.headers, "x-forwarded-for": req.socket.remoteAddress, "x-forwarded-proto": "https" } },
      (up) => {
        res.writeHead(up.statusCode, up.headers);
        up.pipe(res);
      },
    );
    upstream.on("error", () => {
      res.writeHead(502).end();
    });
    req.pipe(upstream);
  });
  servers.push(server);
  return new Promise((resolve) => server.listen(port, "127.0.0.1", resolve));
}

/** A static host that applies dist/_headers and dist/_redirects (Cloudflare Pages / Netlify semantics). */
function staticHost(tls, port, dist) {
  const rules = [];
  let current = null;
  for (const line of readFileSync(path.join(dist, "_headers"), "utf8").split("\n")) {
    if (!line.trim()) continue;
    if (!/^\s/.test(line)) rules.push((current = { pattern: line.trim(), headers: [] }));
    else {
      const i = line.indexOf(":");
      current.headers.push([line.slice(0, i).trim(), line.slice(i + 1).trim()]);
    }
  }
  const fallback = readFileSync(path.join(dist, "_redirects"), "utf8").trim().split(/\s+/);
  assert(fallback[0] === "/*" && fallback[1] === "/index.html" && fallback[2] === "200", "_redirects is not the SPA fallback");
  const matches = (pattern, p) => (pattern.endsWith("/*") ? p.startsWith(pattern.slice(0, -1)) : p === pattern);
  const types = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".ico": "image/x-icon", ".woff2": "font/woff2", ".woff": "font/woff", ".txt": "text/plain", ".webmanifest": "application/manifest+json", ".svg": "image/svg+xml", ".json": "application/json" };

  const server = https.createServer(tls, (req, res) => {
    let p = decodeURIComponent(new URL(req.url, "https://x").pathname);
    let file = path.join(dist, p);
    if (!file.startsWith(dist) || p.startsWith("/_")) return res.writeHead(404).end();
    if (!existsSync(file) || statSync(file).isDirectory()) {
      if (p.startsWith("/assets/")) return res.writeHead(404).end(); // hosts 404 missing assets
      p = "/index.html";
      file = path.join(dist, "index.html");
    }
    for (const r of rules) if (matches(r.pattern, p)) for (const [k, v] of r.headers) res.setHeader(k, v);
    res.setHeader("Content-Type", types[path.extname(file)] ?? "application/octet-stream");
    createReadStream(file).pipe(res);
  });
  servers.push(server);
  return new Promise((resolve) => server.listen(port, "127.0.0.1", resolve));
}

/** Minimal SMTP server: collects messages so links can be followed. */
async function smtpSink(port) {
  const { SMTPServer } = requireRoot("smtp-server");
  const inbox = [];
  const server = new SMTPServer({
    authOptional: true,
    disabledCommands: ["STARTTLS"],
    logger: false,
    onData(stream, session, cb) {
      let raw = "";
      stream.on("data", (d) => (raw += d));
      stream.on("end", () => {
        inbox.push({ to: session.envelope.rcptTo.map((r) => r.address), raw });
        cb();
      });
    },
  });
  servers.push(server);
  await new Promise((resolve) => server.listen(port, "127.0.0.1", resolve));
  return inbox;
}

const decodeQuotedPrintable = (s) => s.replace(/=\r?\n/g, "").replace(/=([0-9A-F]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16)));
function bodyText(raw) {
  const out = [decodeQuotedPrintable(raw)];
  for (const m of raw.matchAll(/Content-Transfer-Encoding: base64\r?\n(?:[^\r\n]+\r?\n)*\r?\n([A-Za-z0-9+/=\r\n]+)/g)) out.push(Buffer.from(m[1].replace(/\s/g, ""), "base64").toString("utf8"));
  return out.join("\n");
}

async function local() {
  const { MongoMemoryReplSet } = requireServer("mongodb-memory-server");
  const API_PORT = Number(process.env.SMOKE_API_PORT ?? 4400);
  const API_TLS_PORT = Number(process.env.SMOKE_API_TLS_PORT ?? 4443);
  const WEB_PORT = Number(process.env.SMOKE_WEB_PORT ?? 4473);
  const SMTP_PORT = Number(process.env.SMOKE_SMTP_PORT ?? 4425);
  const site = `https://localhost:${WEB_PORT}`;
  const api = `https://localhost:${API_TLS_PORT}/api/v1`;
  const tmp = mkdtempSync(path.join(tmpdir(), "aa-prod-smoke-"));
  const uploadDir = path.join(tmp, "uploads");
  const release = `smoke-${Date.now().toString(36)}`;
  // Node's fetch must trust the test certificate.
  const tls = makeCertificate(tmp);
  const insecureAgent = new https.Agent({ rejectUnauthorized: false });
  const apiFetch = (url, opts = {}) =>
    new Promise((resolve, reject) => {
      const u = new URL(url);
      const req = https.request(u, { method: opts.method ?? "GET", headers: opts.headers ?? {}, agent: insecureAgent }, (res) => {
        const chunks = [];
        res.on("data", (c) => chunks.push(c));
        res.on("end", () => {
          const buf = Buffer.concat(chunks);
          resolve({ status: res.statusCode, headers: { get: (h) => res.headers[h.toLowerCase()] ?? null }, text: async () => buf.toString(), json: async () => JSON.parse(buf.toString()) });
        });
      });
      req.on("error", reject);
      if (opts.body) req.write(opts.body);
      req.end();
    });

  console.log("Starting MongoDB replica set…");
  const replSet = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: "wiredTiger" } });
  const MONGODB_URI = replSet.getUri("allergy-africa");
  const inbox = await smtpSink(SMTP_PORT);

  const apiEnv = {
    NODE_ENV: "production",
    PORT: String(API_PORT),
    MONGODB_URI,
    JWT_ACCESS_SECRET: randomBytes(48).toString("base64url"),
    APP_URL: site,
    CORS_ORIGINS: site,
    EMAIL_TRANSPORT: "smtp",
    SMTP_URL: `smtp://127.0.0.1:${SMTP_PORT}`,
    EMAIL_FROM: "AllergyAfrica <no-reply@allergyafrica.test>",
    STORAGE_DRIVER: "local",
    UPLOAD_DIR: uploadDir,
    RELEASE: release,
    AI_DAILY_COST_LIMIT: "5",
    LOG_LEVEL: "info",
  };
  const scriptEnv = { PATH: process.env.PATH, ...apiEnv };
  const serverDir = path.join(root, "server");

  try {
    await step("database is seeded with the production seed command", async () => {
      const out = await run(process.execPath, ["scripts/seed.js"], { cwd: serverDir, env: scriptEnv });
      assert(/Seeded reference content/.test(out), out);
    });

    await step("index check builds and then confirms every declared index", async () => {
      await run(process.execPath, ["scripts/db-indexes.js", "--apply"], { cwd: serverDir, env: scriptEnv });
      const out = await run(process.execPath, ["scripts/db-indexes.js"], { cwd: serverDir, env: scriptEnv });
      assert(out.includes("All declared indexes exist."), out);
    });

    await step("preflight passes with production settings (SMTP sign-in, storage, data)", async () => {
      const out = await run(process.execPath, ["scripts/preflight.js"], { cwd: serverDir, env: scriptEnv }).catch((e) => {
        throw new Error(e.out ?? e.message);
      });
      assert(/0 failed\./.test(out), out);
      assert(!out.includes(apiEnv.JWT_ACCESS_SECRET), "preflight printed the JWT secret");
      console.log(`    ${out.trim().split("\n").at(-1)}`);
    });

    await step("production configuration guards refuse an insecure setup", async () => {
      const bad = { ...scriptEnv, CORS_ORIGINS: "*", COOKIE_SECURE: "false", JWT_ACCESS_SECRET: "change-me-change-me-change-me-change-me" };
      const err = await run(process.execPath, ["src/server.js"], { cwd: serverDir, env: bad }).then(
        () => null,
        (e) => e,
      );
      assert(err && /CORS_ORIGINS must list only HTTPS origins/.test(err.out) && /COOKIE_SECURE cannot be false/.test(err.out) && /placeholder/.test(err.out), `server started or gave the wrong errors:\n${err?.out}`);
    });

    console.log("Building the client with production variables…");
    await run("npm", ["run", "build", "-w", "client"], {
      cwd: root,
      env: {
        ...process.env,
        VITE_SITE_URL: site,
        VITE_API_URL: api,
        VITE_RELEASE: release,
        VITE_LEGAL_ENTITY: "AllergyAfrica Smoke Test Ltd",
        VITE_LEGAL_CONTACT_EMAIL: "privacy@allergyafrica.test",
        VITE_LEGAL_UPDATED: "2026-12-01",
        VITE_LEGAL_APPROVED: "false",
      },
    });
    const dist = path.join(root, "client", "dist");

    let apiProcess;
    const docker = process.env.SMOKE_DOCKER_IMAGE;
    if (docker) {
      console.log(`Starting the API from Docker image ${docker}…`);
      // RELEASE is left out so the release baked into the image (docker build --build-arg RELEASE=…) is checked.
      const envArgs = Object.entries(apiEnv).filter(([k]) => k !== "RELEASE").flatMap(([k, v]) => ["-e", `${k}=${k === "UPLOAD_DIR" ? "/data/uploads" : v}`]);
      apiProcess = start("api", "docker", ["run", "--rm", "--name", "aa-prod-smoke", "--network", "host", ...envArgs, docker]);
    } else {
      console.log("Starting the API (NODE_ENV=production)…");
      apiProcess = start("api", process.execPath, ["src/server.js"], { cwd: serverDir, env: scriptEnv });
    }
    await waitFor(`http://127.0.0.1:${API_PORT}/api/v1/health`, apiProcess);
    await tlsProxy(tls, API_TLS_PORT, API_PORT);
    await staticHost(tls, WEB_PORT, dist);

    const shared = await browserChecks({ site, api, remote: false, apiFetch, pageOpts: { ignoreHTTPSErrors: true } });
    const { context, page } = shared;

    await step("AI checker says clearly that AI isn't configured", async () => {
      await page.goto(`${site}/checker`);
      await page.getByText(/AI checker isn't configured on this server yet/).waitFor();
    });

    const stamp = Date.now().toString(36);
    const email = `smoke-${stamp}@example.test`;
    const password = "smoke test passphrase";
    const emailedLink = async (to, linkPath) => {
      const end = Date.now() + 15_000;
      while (Date.now() < end) {
        for (const m of [...inbox].reverse()) {
          if (!m.to.includes(to)) continue;
          const link = bodyText(m.raw).match(new RegExp(`${site.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}${linkPath}\\?token=[A-Za-z0-9_-]+`));
          if (link) return link[0];
        }
        await new Promise((r) => setTimeout(r, 200));
      }
      throw new Error(`No ${linkPath} email for ${to} (inbox: ${inbox.length} messages)`);
    };

    await step("registration shows the terms and privacy links and signs in", async () => {
      await page.goto(`${site}/register`);
      await page.getByRole("link", { name: "terms of use" }).waitFor();
      await page.getByLabel("Display name").fill("Smoke Tester");
      await page.getByLabel("Email").fill(email);
      await page.getByLabel("Password", { exact: true }).fill(password);
      await page.getByRole("button", { name: "Create account" }).click();
      await page.getByRole("link", { name: /Smoke Tester.*your account/ }).waitFor();
    });

    await step("refresh cookie is Secure, HttpOnly, SameSite=Strict and scoped to the auth path", async () => {
      const cookie = (await context.cookies(`https://localhost:${API_TLS_PORT}/api/v1/auth/refresh`)).find((c) => c.name === "aa_refresh");
      assert(cookie, "no refresh cookie on the API origin");
      assert(cookie.secure && cookie.httpOnly && cookie.sameSite === "Strict" && cookie.path === "/api/v1/auth", JSON.stringify({ ...cookie, value: "…" }));
      const onSite = (await context.cookies(site)).find((c) => c.name === "aa_refresh");
      assert(!onSite || onSite.path === "/api/v1/auth", "refresh cookie visible to the site's pages");
    });

    await step("verification email is delivered over SMTP and its link confirms the address", async () => {
      const link = await emailedLink(email, "/verify-email");
      await page.goto(link);
      await page.getByText(/Your email address is confirmed/).waitFor();
    });

    await step("session survives a reload across origins (cross-origin refresh with credentials)", async () => {
      await page.goto(`${site}/account`);
      await page.reload();
      await page.getByText("Email confirmed").waitFor();
      assert((await page.locator('meta[name="robots"]').getAttribute("content")).startsWith("noindex"), "account page indexable");
    });

    await step("sign out, then password reset by email", async () => {
      await page.getByRole("button", { name: "Sign out", exact: true }).click();
      await page.getByRole("link", { name: "Sign in" }).first().waitFor();
      await page.goto(`${site}/forgot-password`);
      await page.getByLabel("Email").fill(email);
      await page.getByRole("button", { name: "Send reset link" }).click();
      await page.getByText(/a reset link is on its way/).waitFor();
      await page.goto(await emailedLink(email, "/reset-password"));
      await page.getByLabel("New password", { exact: true }).fill("a new smoke passphrase");
      await page.getByLabel("Confirm new password").fill("a new smoke passphrase");
      await page.getByRole("button", { name: "Set new password" }).click();
      await page.getByText(/Your password has been changed/).waitFor();
      await page.getByLabel("Email").fill(email);
      await page.getByLabel("Password", { exact: true }).fill("a new smoke passphrase");
      await page.getByRole("button", { name: "Sign in" }).click();
      await page.getByRole("link", { name: /Smoke Tester.*your account/ }).waitFor();
    });

    await step("first super admin is created with the set-role command and opens the admin dashboard", async () => {
      await page.getByRole("button", { name: "Sign out", exact: true }).click();
      await page.getByRole("link", { name: "Sign in" }).first().waitFor();
      const out = await run(process.execPath, ["scripts/set-role.js", email, "super_admin"], { cwd: serverDir, env: scriptEnv });
      assert(out.includes("is now super_admin"), out);
      await page.goto(`${site}/login`);
      await page.getByLabel("Email").fill(email);
      await page.getByLabel("Password", { exact: true }).fill("a new smoke passphrase");
      await page.getByRole("button", { name: "Sign in" }).click();
      await page.getByRole("link", { name: "Admin" }).first().click();
      await page.getByRole("heading", { name: "Dashboard" }).waitFor();
      assert((await page.locator('meta[name="robots"]').getAttribute("content")).startsWith("noindex"), "admin indexable");
    });

    await finalBrowserChecks(shared);

    await step("backup and restore of the live database round-trip", async () => {
      const file = path.join(tmp, "backup.ndjson.gz");
      await run(process.execPath, ["scripts/db-backup.js", file], { cwd: serverDir, env: scriptEnv });
      const out = await run(process.execPath, ["scripts/db-restore.js", file, "--to", "allergy-africa-restore-check"], { cwd: serverDir, env: scriptEnv });
      assert(/Restored\./.test(out), out);
    });

    await step("API shuts down gracefully on SIGTERM", async () => {
      if (docker) await run("docker", ["stop", "-t", "15", "aa-prod-smoke"]);
      else apiProcess.kill("SIGTERM");
      const code = await new Promise((resolve) => (apiProcess.exitCode !== null ? resolve(apiProcess.exitCode) : apiProcess.once("exit", (c) => resolve(c))));
      assert(code === 0, `exit code ${code}`);
      assert(/Shutting down/.test(apiProcess.log()), "no shutdown log line");
    });

    await step("API logs are structured JSON without secrets", async () => {
      const lines = apiProcess.log().trim().split("\n").filter(Boolean);
      assert(lines.every((l) => l.startsWith("{")), "non-JSON log lines");
      for (const secret of [apiEnv.JWT_ACCESS_SECRET, password, "a new smoke passphrase"]) assert(!apiProcess.log().includes(secret), "a secret or password appears in the log");
      assert(reportedRelease && lines.some((l) => l.includes(`"release":"${reportedRelease}"`)), "release not logged at startup");
    });
  } finally {
    await browser?.close();
    for (const s of servers) s.close?.();
    for (const c of children) if (c.exitCode === null) c.kill("SIGKILL");
    if (process.env.SMOKE_DOCKER_IMAGE) await run("docker", ["rm", "-f", "aa-prod-smoke"]).catch(() => {});
    await replSet.stop();
    rmSync(tmp, { recursive: true, force: true });
  }
}

// ─── Main ───────────────────────────────────────────────────────────────────
const siteUrl = process.env.SMOKE_SITE_URL;
const apiUrl = process.env.SMOKE_API_URL;
const mode = siteUrl ? "remote" : "local";
try {
  if (mode === "remote") {
    if (!apiUrl) throw new Error("SMOKE_API_URL is required with SMOKE_SITE_URL");
    await remote(siteUrl, apiUrl);
    await browser?.close();
  } else {
    await local();
  }
} catch (err) {
  results.push({ name: "setup", ok: false, error: err.message });
  console.error(err);
  await browser?.close().catch(() => {});
}
const failed = results.filter((r) => !r.ok);
writeFileSync(path.join(root, "prod-smoke-report.json"), JSON.stringify({ mode, date: new Date().toISOString(), passed: results.length - failed.length, failed: failed.length, results }, null, 2));
console.log(`\n${results.length - failed.length}/${results.length} production smoke checks passed (${mode}).`);
process.exit(failed.length ? 1 : 0);
