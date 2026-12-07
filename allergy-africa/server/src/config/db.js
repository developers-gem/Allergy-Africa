import dns from "node:dns";
import mongoose from "mongoose";

mongoose.set("strictQuery", true);
// Operator injection defence: every client value reaching a query is first validated by zod into a
// primitive (string/number/boolean/array of primitives) and JSON bodies are stripped of "$" keys
// (middleware/sanitize.js). Mongoose's global sanitizeFilter is not enabled because it would also
// neutralise the server's own $regex/$in/$nin operators.

function ensureSrvDnsServers(uri, logger) {
  if (!uri.startsWith("mongodb+srv://")) return;
  const servers = dns.getServers();
  if (servers.length === 0 || servers.every((s) => s === "127.0.0.1" || s === "::1")) {
    // Node's c-ares resolver falls back to 127.0.0.1 when Windows adapters lack an IPv4 DNS server,
    // causing querySrv ECONNREFUSED on mongodb+srv:// URIs.
    dns.setServers(["8.8.8.8", "1.1.1.1"]);
    logger?.warn({ previousDns: servers }, "Node DNS defaulted to loopback; using 8.8.8.8/1.1.1.1 for mongodb+srv lookup");
  }
}

export async function connectDatabase(uri, logger) {
  ensureSrvDnsServers(uri, logger);
  mongoose.connection.on("disconnected", () => logger?.warn("MongoDB disconnected"));
  mongoose.connection.on("reconnected", () => logger?.info("MongoDB reconnected"));
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 10_000 });
  logger?.info({ db: mongoose.connection.name }, "MongoDB connected");
  return mongoose.connection;
}

export async function disconnectDatabase() {
  await mongoose.disconnect();
}

export function isDatabaseReady() {
  return mongoose.connection.readyState === 1;
}
