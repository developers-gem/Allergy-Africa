/**
 * Pre-launch and post-deploy check of a server environment. Run it on the production host (or with
 * the production environment variables) before opening traffic, and after every configuration change.
 *
 *   npm run preflight -w server
 *   npm run preflight -w server -- --email-to you@yourdomain.org   also sends a real test email
 *
 * Checks configuration, database connection, indexes, reference data, the first super admin, email
 * delivery (SMTP login), image storage and AI configuration. It prints hosts and settings, never
 * passwords, keys or connection-string credentials. Exit code 1 if any check FAILs.
 *
 * It does not call the AI model: run `npm run ai:eval -w server` for that (costs a little).
 */
import "../src/config/loadEnvFile.js";
import "../src/app.js"; // registers every model
import { randomUUID } from "node:crypto";
import { mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import mongoose from "mongoose";
import nodemailer from "nodemailer";
import { connectDatabase, disconnectDatabase } from "../src/config/db.js";
import { loadConfig } from "../src/config/env.js";
import { Allergen } from "../src/modules/allergens/allergen.model.js";
import { Dish } from "../src/modules/dishes/dish.model.js";
import { Language } from "../src/modules/languages/language.model.js";
import { getSettings } from "../src/modules/platform/settings.service.js";
import { User } from "../src/modules/users/user.model.js";
import { LOCAL_UPLOAD_DIR } from "../src/services/storage/storage.js";
import { describeUri } from "./lib/backup.js";
import { indexReport } from "./lib/indexes.js";

const args = process.argv.slice(2);
const emailTo = args.includes("--email-to") ? args[args.indexOf("--email-to") + 1] : null;
const results = [];
const record = (status, name, detail = "") => {
  results.push({ status, name });
  console.log(`${status.padEnd(4)}  ${name}${detail ? ` — ${detail}` : ""}`);
};
const pass = (n, d) => record("PASS", n, d);
const warn = (n, d) => record("WARN", n, d);
const fail = (n, d) => record("FAIL", n, d);
const host = (url) => {
  try {
    return new URL(url).host;
  } catch {
    return "(invalid URL)";
  }
};

let config;
try {
  config = loadConfig();
  pass("Configuration", `NODE_ENV=${config.NODE_ENV}, release ${config.RELEASE || "(not set)"}`);
} catch (err) {
  fail("Configuration", err.message.replace(/\n/g, "\n        "));
  process.exit(1);
}

// ── Settings that are legal but risky in production ──
if (!config.isProduction) warn("NODE_ENV", "not production: production-only safety checks are off");
pass("Public URLs", `site ${config.appUrl}, allowed origins ${config.corsOrigins.join(", ")}`);
pass("Cookies", `Secure=${config.cookieSecure}, HttpOnly, SameSite=Strict`);
if (!config.RELEASE) warn("RELEASE", "not set: /health and error reports can't show which version is running");
if (config.SENTRY_DSN) pass("Error monitoring", `Sentry (${host(config.SENTRY_DSN)})`);
else warn("Error monitoring", "SENTRY_DSN not set: server errors only go to the log");

// ── Database ──
try {
  const conn = await connectDatabase(config.MONGODB_URI);
  const hello = await conn.db.admin().command({ hello: 1 });
  const info = await conn.db.admin().command({ buildInfo: 1 });
  const where = describeUri(config.MONGODB_URI);
  if (!hello.setName) fail("Database", `${where} is not a replica set (Atlas clusters always are)`);
  else pass("Database", `${where}, MongoDB ${info.version}, replica set ${hello.setName}`);
  if (config.isProduction && !config.MONGODB_URI.includes("tls=true") && !config.MONGODB_URI.startsWith("mongodb+srv://")) {
    warn("Database TLS", "use the mongodb+srv:// connection string from Atlas (TLS on by default)");
  }

  const report = await indexReport();
  const missing = report.flatMap((r) => r.missing.map(() => r.collection));
  if (missing.length) fail("Indexes", `${missing.length} missing in ${[...new Set(missing)].join(", ")}: run npm run db:indexes -w server -- --apply`);
  else pass("Indexes", `all declared indexes exist (${report.length} collections)`);

  const [allergens, dishes, published, languages] = await Promise.all([
    Allergen.countDocuments({ status: "published" }),
    Dish.countDocuments(),
    Dish.countDocuments({ status: "published" }),
    Language.countDocuments({ isActive: true }),
  ]);
  if (!allergens || !dishes || !languages) fail("Reference data", `allergens ${allergens}, dishes ${dishes}, languages ${languages}: run npm run seed -w server`);
  else pass("Reference data", `${allergens} published allergens, ${published}/${dishes} dishes published, ${languages} active languages`);

  const admins = await User.countDocuments({ role: "super_admin", status: "active" });
  if (admins) pass("Super administrator", `${admins} active`);
  else warn("Super administrator", "none yet: see docs/deployment/ADMIN-SETUP.md");

  const settings = await getSettings();
  pass("Platform settings", `registration ${settings.registrationOpen ? "open" : "closed"}, AI checks ${settings.aiChecksEnabled ? "on" : "off"}, community posting ${settings.communityPostingOpen ? "open" : "closed"}`);
  if (settings.aiChecksEnabled && config.ai.configured) {
    const limit = settings.aiDailyCostLimit ?? config.ai.dailyCostLimit;
    if (!limit) warn("AI spending", "no daily cost limit: set AI_DAILY_COST_LIMIT or the limit in Platform settings");
    else pass("AI spending", `daily limit ${limit}`);
  }
} catch (err) {
  fail("Database", err.message);
}

// ── Email ──
if (config.email.transport !== "smtp") {
  warn("Email", "log transport: emails are written to the log, not sent");
} else {
  try {
    const transport = nodemailer.createTransport(config.email.smtpUrl);
    await transport.verify();
    pass("Email (SMTP)", `signed in to ${host(config.email.smtpUrl)}, sending as ${config.email.from}`);
    if (emailTo) {
      await transport.sendMail({ from: config.email.from, to: emailTo, subject: "AllergyAfrica: test email", text: `This is a test email from the AllergyAfrica preflight check (${config.appUrl}, ${new Date().toISOString()}). No action is needed.` });
      pass("Test email", `sent to ${emailTo}: check it arrived, and not in spam`);
    }
  } catch (err) {
    fail("Email (SMTP)", `${host(config.email.smtpUrl)}: ${err.message}`);
  }
}

// ── Image storage ──
if (config.storage.driver === "local") {
  const dir = config.storage.localDir ?? LOCAL_UPLOAD_DIR;
  try {
    await mkdir(dir, { recursive: true });
    const probe = path.join(dir, `.preflight-${randomUUID()}`);
    await writeFile(probe, "ok");
    await rm(probe);
    pass("Image storage (local)", `${dir} is writable`);
    warn("Image storage", "local disk: works only with a single API instance on a persistent volume; Cloudinary is recommended");
  } catch (err) {
    fail("Image storage (local)", `${dir}: ${err.message}`);
  }
} else {
  const { cloudName, apiKey, apiSecret } = config.storage.cloudinary;
  try {
    const res = await fetch(`https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/ping`, {
      headers: { Authorization: `Basic ${Buffer.from(`${apiKey}:${apiSecret}`).toString("base64")}` },
      signal: AbortSignal.timeout(10_000),
    });
    if (res.ok) pass("Image storage (Cloudinary)", `cloud "${cloudName}" accepted the credentials`);
    else fail("Image storage (Cloudinary)", `cloud "${cloudName}" answered ${res.status}: check the cloud name, key and secret`);
  } catch (err) {
    fail("Image storage (Cloudinary)", err.message);
  }
}

// ── AI ──
if (!config.ai.configured) {
  warn("AI", "not configured: the checker shows that AI is unavailable (AI endpoints answer 503)");
} else {
  pass("AI", `${config.ai.provider} at ${host(config.ai.baseUrl)}, model ${config.ai.model}, max ${config.ai.maxOutputTokens} output tokens, ${config.ai.guestPerHour}/h guests, ${config.ai.userPerHour}/h members`);
  if (config.ai.provider === "openai_compatible" && !config.ai.price) warn("AI cost tracking", "AI_PRICE_INPUT_PER_MILLION / AI_PRICE_OUTPUT_PER_MILLION not set: costs are recorded as unknown and the daily limit can't apply");
  warn("AI quality", "not tested by this check: run npm run ai:eval -w server and review the report before enabling AI for the public");
}

await disconnectDatabase().catch(() => {});
await mongoose.disconnect().catch(() => {});
const count = (s) => results.filter((r) => r.status === s).length;
console.log(`\n${count("PASS")} passed, ${count("WARN")} warnings, ${count("FAIL")} failed.`);
process.exitCode = count("FAIL") ? 1 : 0;
