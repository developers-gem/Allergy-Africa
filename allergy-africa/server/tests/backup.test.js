import { mkdtempSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import mongoose from "mongoose";
import { describe, expect, it } from "vitest";
import { backupDatabase, describeUri, readManifest, restoreDatabase } from "../scripts/lib/backup.js";
import { useTestDatabase } from "./helpers.js";

useTestDatabase({ seed: true });

describe("database backup and restore", () => {
  it("round-trips every collection, document and index, and refuses to overwrite data", async () => {
    const db = mongoose.connection.db;
    const file = path.join(mkdtempSync(path.join(tmpdir(), "aa-backup-")), "backup.ndjson.gz");
    const { manifest } = await backupDatabase(db, file);
    expect((statSync(file).mode & 0o777).toString(8)).toBe("600");
    expect((await readManifest(file)).collections.map((c) => c.name)).toEqual(manifest.collections.map((c) => c.name));

    const target = mongoose.connection.getClient().db(`${db.databaseName}_restore`);
    try {
      const { restored } = await restoreDatabase(target, file);
      for (const c of manifest.collections) {
        expect(restored[c.name]).toBe(c.count);
        expect(await target.collection(c.name).countDocuments()).toBe(c.count);
        const names = (await target.collection(c.name).indexes()).map((i) => i.name).sort();
        expect(names).toEqual(["_id_", ...c.indexes.map((i) => i.name)].sort());
      }
      // Types survive: ObjectIds and dates, not strings.
      const dish = await target.collection("dishes").findOne();
      const original = await db.collection("dishes").findOne({ _id: dish._id });
      expect(dish._id).toBeInstanceOf(mongoose.mongo.ObjectId);
      expect(dish).toEqual(original);
      // TTL options are kept.
      const ttl = (await target.collection("sessions").indexes()).find((i) => i.expireAfterSeconds !== undefined);
      expect(ttl?.expireAfterSeconds).toBe(0);

      await expect(restoreDatabase(target, file)).rejects.toThrow(/already has data/);
      const again = await restoreDatabase(target, file, { drop: true });
      expect(again.restored.dishes).toBe(manifest.collections.find((c) => c.name === "dishes").count);
    } finally {
      await target.dropDatabase();
    }
  });

  it("never prints credentials from the connection string", () => {
    expect(describeUri("mongodb+srv://admin:s3cret@cluster0.abcd.mongodb.net/allergy-africa?retryWrites=true")).toBe("cluster0.abcd.mongodb.net/allergy-africa");
  });
});
