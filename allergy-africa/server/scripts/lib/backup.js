/**
 * Logical backup and restore of the whole database, using the MongoDB driver that ships with the
 * server (no extra tools needed on the host). Format: one gzip-compressed file of newline-delimited
 * Extended JSON (canonical, so ObjectIds, dates and decimals round-trip exactly):
 *
 *   line 1: {"format":"allergy-africa-backup","version":1,"createdAt":…,"database":…,"collections":[{name,count,indexes,options}]}
 *   then:   {"c":"<collection>","d":<document>}   one line per document
 *
 * Atlas cloud backups (snapshots and point-in-time restore) remain the primary protection; this is
 * the portable second copy, the way to move data between clusters, and the way to test restores.
 */
import { once } from "node:events";
import { createReadStream, createWriteStream } from "node:fs";
import { createInterface } from "node:readline";
import { createGunzip, createGzip } from "node:zlib";
import mongoose from "mongoose";

const { EJSON } = mongoose.mongo.BSON;
export const FORMAT = "allergy-africa-backup";
const BATCH = 500;

const userCollections = async (db) =>
  (await db.listCollections({ type: "collection" }).toArray()).filter((c) => !c.name.startsWith("system.")).sort((a, b) => a.name.localeCompare(b.name));

export async function backupDatabase(db, file) {
  const collections = await userCollections(db);
  const manifest = { format: FORMAT, version: 1, createdAt: new Date().toISOString(), database: db.databaseName, collections: [] };
  for (const c of collections) {
    const coll = db.collection(c.name);
    const indexes = (await coll.indexes()).filter((i) => i.name !== "_id_");
    manifest.collections.push({ name: c.name, count: await coll.countDocuments(), indexes, options: c.options ?? {} });
  }

  const gzip = createGzip();
  const out = createWriteStream(file, { mode: 0o600 }); // backups contain personal data
  gzip.pipe(out);
  const write = async (line) => {
    if (!gzip.write(`${line}\n`)) await once(gzip, "drain");
  };
  await write(JSON.stringify(manifest));
  const written = {};
  for (const { name } of manifest.collections) {
    written[name] = 0;
    // Natural order with a snapshot-free cursor: counts can differ slightly if the app is writing
    // during the backup; the manifest records the count at the start and the restore reports both.
    for await (const doc of db.collection(name).find({}, { batchSize: BATCH })) {
      await write(JSON.stringify({ c: name, d: EJSON.serialize(doc, { relaxed: false }) }));
      written[name] += 1;
    }
  }
  gzip.end();
  await once(out, "finish");
  return { manifest, written };
}

export async function readManifest(file) {
  const lines = createInterface({ input: createReadStream(file).pipe(createGunzip()), crlfDelay: Infinity });
  for await (const line of lines) {
    lines.close();
    const manifest = JSON.parse(line);
    if (manifest.format !== FORMAT) throw new Error("Not an Allergy Africa backup file");
    return manifest;
  }
  throw new Error("Backup file is empty");
}

/**
 * Restores into `db`. Refuses to write into collections that already hold documents unless `drop`
 * is set, in which case those collections are dropped first.
 */
export async function restoreDatabase(db, file, { drop = false } = {}) {
  const manifest = await readManifest(file);
  const existing = new Set((await userCollections(db)).map((c) => c.name));
  const nonEmpty = [];
  for (const { name } of manifest.collections) {
    if (existing.has(name) && (await db.collection(name).estimatedDocumentCount()) > 0) nonEmpty.push(name);
  }
  if (nonEmpty.length && !drop) {
    throw new Error(`Target database "${db.databaseName}" already has data in: ${nonEmpty.join(", ")}. Restore into an empty database, or pass --drop.`);
  }
  for (const { name, options } of manifest.collections) {
    if (existing.has(name) && drop) await db.collection(name).drop();
    await db.createCollection(name, options);
  }

  const restored = Object.fromEntries(manifest.collections.map((c) => [c.name, 0]));
  const pending = new Map();
  const flush = async (name) => {
    const docs = pending.get(name);
    if (!docs?.length) return;
    await db.collection(name).insertMany(docs, { ordered: true });
    restored[name] += docs.length;
    pending.set(name, []);
  };
  const lines = createInterface({ input: createReadStream(file).pipe(createGunzip()), crlfDelay: Infinity });
  let first = true;
  for await (const line of lines) {
    if (first) {
      first = false;
      continue;
    }
    if (!line) continue;
    const { c, d } = JSON.parse(line);
    if (!(c in restored)) throw new Error(`Backup file is corrupt: document for unknown collection "${c}"`);
    const list = pending.get(c) ?? [];
    list.push(EJSON.deserialize(d, { relaxed: false }));
    pending.set(c, list);
    if (list.length >= BATCH) await flush(c);
  }
  for (const name of pending.keys()) await flush(name);

  // Indexes last: faster inserts, and unique indexes then validate the restored data as a whole.
  for (const { name, indexes } of manifest.collections) {
    if (!indexes.length) continue;
    const specs = indexes.map(({ v: _v, ns: _ns, ...spec }) => spec);
    await db.collection(name).createIndexes(specs);
  }
  return { manifest, restored };
}

/** "mongodb+srv://user:pass@cluster0.x.mongodb.net/db?…" → "cluster0.x.mongodb.net/db" (never print credentials). */
export function describeUri(uri) {
  try {
    const u = new URL(uri);
    return `${u.host}${u.pathname}`;
  } catch {
    return "(unparseable MONGODB_URI)";
  }
}
