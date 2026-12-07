import { MongoMemoryReplSet } from "mongodb-memory-server";

/** One real MongoDB replica set (transactions need a replica set) shared by all test files. */
export default async function setup({ provide }) {
  const replSet = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: "wiredTiger" } });
  provide("mongoUri", replSet.getUri());
  return async () => replSet.stop();
}
