/**
 * Loads server/.env into process.env when the file exists. Variables already set in the real
 * environment take precedence. This replaces `node --env-file-if-exists`, which crashes under
 * `node --watch` when the file is missing (Node 22).
 */
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

const envPath = fileURLToPath(new URL("../../.env", import.meta.url));
if (existsSync(envPath)) process.loadEnvFile(envPath);
