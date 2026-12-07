/**
 * Writes a full logical backup of the database in MONGODB_URI to a gzip file.
 *
 *   npm run db:backup -w server -- [output-file]
 *   default output: backups/allergy-africa-<database>-<UTC timestamp>.ndjson.gz
 *
 * The file contains personal data (accounts, allergy profiles, saved AI checks). It is created
 * readable by the owner only; store it encrypted and delete it when no longer needed.
 */
import "../src/config/loadEnvFile.js";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { connectDatabase, disconnectDatabase } from "../src/config/db.js";
import { backupDatabase, describeUri } from "./lib/backup.js";

const uri = process.env.MONGODB_URI;
if (!uri) {
  console.error("MONGODB_URI is not set.");
  process.exit(1);
}

try {
  const conn = await connectDatabase(uri);
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const file = path.resolve(process.argv[2] ?? `backups/allergy-africa-${conn.db.databaseName}-${stamp}.ndjson.gz`);
  await mkdir(path.dirname(file), { recursive: true });
  console.log(`Backing up ${describeUri(uri)} → ${file}`);
  const started = Date.now();
  const { manifest, written } = await backupDatabase(conn.db, file);
  for (const c of manifest.collections) console.log(`  ${c.name.padEnd(28)} ${String(written[c.name]).padStart(8)} documents, ${c.indexes.length} indexes`);
  console.log(`Done in ${((Date.now() - started) / 1000).toFixed(1)} s: ${manifest.collections.length} collections, ${Object.values(written).reduce((a, b) => a + b, 0)} documents.`);
} catch (err) {
  console.error("Backup failed:", err.message);
  process.exitCode = 1;
} finally {
  await disconnectDatabase();
}
