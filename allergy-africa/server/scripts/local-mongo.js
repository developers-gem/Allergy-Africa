/**
 * Development convenience: runs a single-node MongoDB replica set on 127.0.0.1:27017 with data
 * persisted in server/.local-mongo. A replica set is needed because the API uses transactions
 * (MongoDB Atlas clusters are replica sets too). Production uses MongoDB Atlas via MONGODB_URI.
 */
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { MongoMemoryReplSet } from "mongodb-memory-server";

const dbPath = path.join(path.dirname(fileURLToPath(import.meta.url)), "../.local-mongo");
await mkdir(dbPath, { recursive: true });
const port = Number(process.env.LOCAL_MONGO_PORT ?? 27017);

const replSet = await MongoMemoryReplSet.create({
  replSet: { count: 1, name: "rs0", storageEngine: "wiredTiger" },
  instanceOpts: [{ port, dbPath, ip: "127.0.0.1" }],
});
console.log(`Local MongoDB replica set running: mongodb://127.0.0.1:${port}/allergy-africa?replicaSet=rs0`);
console.log(`Data directory: ${dbPath}  (Ctrl+C to stop)`);

const stop = async () => {
  await replSet.stop({ doCleanup: false });
  process.exit(0);
};
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
