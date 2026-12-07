/**
 * Restores a backup made by db-backup.js into the database in MONGODB_URI.
 *
 *   npm run db:restore -w server -- <backup-file> [--to <database>] [--drop --yes]
 *
 *   --to     restore into this database name instead of the one in MONGODB_URI (e.g. a scratch
 *            database to check a backup, or "allergy-africa-restored" before switching over)
 *   --drop   drop collections that already hold data before restoring them (requires --yes)
 *
 * Without --drop the restore refuses to touch a database that already has data.
 */
import "../src/config/loadEnvFile.js";
import { connectDatabase, disconnectDatabase } from "../src/config/db.js";
import { describeUri, readManifest, restoreDatabase } from "./lib/backup.js";

const args = process.argv.slice(2);
const file = args.find((a) => !a.startsWith("--") && args[args.indexOf(a) - 1] !== "--to");
const to = args.includes("--to") ? args[args.indexOf("--to") + 1] : null;
const drop = args.includes("--drop");
if (!file) {
  console.error("Usage: npm run db:restore -w server -- <backup-file> [--to <database>] [--drop --yes]");
  process.exit(1);
}
if (drop && !args.includes("--yes")) {
  console.error("--drop deletes existing data in the target database. Add --yes to confirm.");
  process.exit(1);
}
const uri = process.env.MONGODB_URI;
if (!uri) {
  console.error("MONGODB_URI is not set.");
  process.exit(1);
}

try {
  const manifest = await readManifest(file);
  const conn = await connectDatabase(uri);
  const db = to ? conn.getClient().db(to) : conn.db;
  console.log(`Restoring backup of "${manifest.database}" taken ${manifest.createdAt} → ${describeUri(uri)} (database "${db.databaseName}")${drop ? " with --drop" : ""}`);
  const { restored } = await restoreDatabase(db, file, { drop });
  let mismatch = false;
  for (const c of manifest.collections) {
    const ok = restored[c.name] === c.count;
    if (!ok) mismatch = true;
    console.log(`  ${c.name.padEnd(28)} ${String(restored[c.name]).padStart(8)} documents${ok ? "" : ` (manifest counted ${c.count} when the backup started)`}, ${c.indexes.length} indexes`);
  }
  console.log(mismatch ? "Restored. Some counts differ from the manifest: the app was writing during the backup. Check recent records." : "Restored. All document counts match the backup.");
} catch (err) {
  console.error("Restore failed:", err.message);
  process.exitCode = 1;
} finally {
  await disconnectDatabase();
}
