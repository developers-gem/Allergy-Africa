import { readFileSync } from "node:fs";
import { Router } from "express";
import mongoose from "mongoose";
import { isDatabaseReady } from "../../config/db.js";

const { version } = JSON.parse(readFileSync(new URL("../../../package.json", import.meta.url), "utf8"));

export function healthRoutes({ gateway, config }) {
  const release = config?.RELEASE || null;
  const router = Router();
  router.get("/health", (_req, res) => {
    res.set("Cache-Control", "no-store").json({ data: { status: "ok", uptime: Math.round(process.uptime()), version, release } });
  });
  router.get("/ready", async (_req, res) => {
    // A real round trip, not just the driver's connection state: catches a stalled cluster or a
    // failover in progress. Bounded so a probe never hangs.
    let db = isDatabaseReady();
    if (db) {
      db = await Promise.race([
        mongoose.connection.db.admin().ping().then(() => true, () => false),
        new Promise((resolve) => setTimeout(resolve, 2000, false)),
      ]);
    }
    res.set("Cache-Control", "no-store").status(db ? 200 : 503).json({ data: { status: db ? "ready" : "not_ready", database: db, ai: gateway.configured, release } });
  });
  return router;
}
