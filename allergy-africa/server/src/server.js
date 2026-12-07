import "./config/loadEnvFile.js";
import { loadConfig } from "./config/env.js";
import { connectDatabase, disconnectDatabase } from "./config/db.js";
import { createLogger } from "./lib/logger.js";
import { createApp } from "./app.js";
import { captureError, flushMonitoring, initMonitoring } from "./lib/monitoring.js";

async function main() {
  let config;
  try {
    config = loadConfig();
  } catch (err) {
    console.error(err.message);
    process.exit(1);
  }
  const logger = createLogger(config.LOG_LEVEL);
  await initMonitoring(config, logger);
  logger.info({ release: config.RELEASE || null, env: config.NODE_ENV }, "Starting Allergy Africa API");

  try {
    await connectDatabase(config.MONGODB_URI, logger);
  } catch (err) {
    logger.fatal({ err: err.message }, "Could not connect to MongoDB. Check MONGODB_URI.");
    process.exit(1);
  }

  if (config.email.transport === "log") logger.warn("EMAIL_TRANSPORT=log: emails are written to this log instead of being sent (development only)");
  if (config.storage.driver === "local") logger.info({ dir: config.storage.localDir ?? "server/uploads" }, "STORAGE_DRIVER=local: uploads are stored on this server's disk");
  if (!config.ai.configured) logger.warn("AI gateway not configured: AI endpoints will return 503 AI_NOT_CONFIGURED");
  if (config.isProduction && config.ai.configured && !config.ai.dailyCostLimit) {
    logger.warn("AI_DAILY_COST_LIMIT is not set: AI spending is limited only by rate limits. Set it here or in Administration → Platform settings.");
  }

  const app = createApp({ config, logger });
  const server = app.listen(config.PORT, () => logger.info(`API listening on http://localhost:${config.PORT}/api/v1`));

  const shutdown = (signal) => {
    logger.info({ signal }, "Shutting down");
    server.close(async () => {
      await disconnectDatabase();
      await flushMonitoring();
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 10_000).unref();
  };
  process.on("SIGTERM", shutdown);
  process.on("SIGINT", shutdown);
  process.on("unhandledRejection", (reason) => {
    logger.error({ err: reason }, "Unhandled promise rejection");
    captureError(reason instanceof Error ? reason : new Error(String(reason)), { kind: "unhandledRejection" });
  });
  process.on("uncaughtException", async (err) => {
    // State is unknown after an uncaught exception: report it, then exit so the platform restarts us.
    logger.fatal({ err }, "Uncaught exception");
    captureError(err, { kind: "uncaughtException" });
    await flushMonitoring();
    process.exit(1);
  });
}

main();
