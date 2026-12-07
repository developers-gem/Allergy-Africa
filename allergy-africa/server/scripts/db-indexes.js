/**
 * Verifies that every index the application declares exists in the database.
 *
 *   npm run db:indexes -w server            check only (exit code 1 if any are missing)
 *   npm run db:indexes -w server -- --apply also build the missing ones
 *
 * The API builds missing indexes itself when it starts (Mongoose autoIndex), so this is a check
 * for deployments and after restores. On a large collection, build new indexes before deploying
 * the release that needs them (Atlas builds them without blocking reads and writes).
 * Indexes that exist in the database but not in the code are listed and never dropped.
 */
import "../src/config/loadEnvFile.js";
import "../src/app.js"; // registers every model
import { connectDatabase, disconnectDatabase } from "../src/config/db.js";
import { describeUri } from "./lib/backup.js";
import { createMissingIndexes, indexReport } from "./lib/indexes.js";

const apply = process.argv.includes("--apply");
const uri = process.env.MONGODB_URI;
if (!uri) {
  console.error("MONGODB_URI is not set.");
  process.exit(1);
}

const show = (spec) => (Array.isArray(spec) ? JSON.stringify(spec[0] ?? spec) : JSON.stringify(spec?.key ?? spec));

try {
  await connectDatabase(uri);
  console.log(`Checking indexes on ${describeUri(uri)}`);
  let report = await indexReport();
  if (apply && report.some((r) => r.missing.length)) {
    console.log("Building missing indexes…");
    await createMissingIndexes();
    report = await indexReport();
  }
  let missing = 0;
  for (const r of report) {
    missing += r.missing.length;
    const status = r.missing.length ? `MISSING ${r.missing.length}` : "ok";
    console.log(`  ${r.collection.padEnd(28)} ${status}`);
    for (const m of r.missing) console.log(`      missing: ${show(m)}`);
    for (const x of r.extra) console.log(`      not in code (left in place): ${x}`);
  }
  if (missing) {
    console.log(`\n${missing} index(es) missing.${apply ? "" : " Run with --apply to build them."}`);
    process.exitCode = 1;
  } else console.log("\nAll declared indexes exist.");
} catch (err) {
  console.error("Index check failed:", err.message);
  process.exitCode = 1;
} finally {
  await disconnectDatabase();
}
