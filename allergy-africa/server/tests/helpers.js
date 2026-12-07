import { randomUUID } from "node:crypto";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import mongoose from "mongoose";
import request from "supertest";
import { afterAll, beforeAll, inject } from "vitest";
import { createApp } from "../src/app.js";
import { loadConfig } from "../src/config/env.js";
import { createLogger } from "../src/lib/logger.js";
import { createAiGateway } from "../src/modules/ai/ai.gateway.js";
import { User } from "../src/modules/users/user.model.js";
import { createMemoryMailer } from "../src/services/email/mailer.js";
import { createStorage } from "../src/services/storage/storage.js";
import { seedDatabase } from "../seed/index.js";

export function testConfig(overrides = {}) {
  return loadConfig({
    NODE_ENV: "test",
    MONGODB_URI: inject("mongoUri"),
    JWT_ACCESS_SECRET: "test-secret-that-is-long-enough-for-hs256-signing",
    CORS_ORIGINS: "http://localhost:5173",
    LOG_LEVEL: "silent",
    ...overrides,
  });
}

/**
 * Connects to an isolated database for the calling test file, seeds reference data and
 * returns a function that builds an app (optionally with a custom AI gateway).
 */
export function useTestDatabase({ seed = true } = {}) {
  beforeAll(async () => {
    await mongoose.connect(inject("mongoUri"), { dbName: `test_${randomUUID().slice(0, 8)}` });
    await Promise.all(Object.values(mongoose.models).map((m) => m.init()));
    if (seed) await seedDatabase();
  });
  afterAll(async () => {
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  });
}

/**
 * Builds an app wired to an in-memory mailer (app.mailer.outbox) and a temporary upload directory.
 */
export function buildApp({ config = testConfig(), gateway, mailer = createMemoryMailer(), storage, logger = createLogger("silent"), push } = {}) {
  const store = storage ?? createStorage(config, { rootDir: mkdtempSync(path.join(tmpdir(), "aa-uploads-")) });
  const app = createApp({ config, logger, gateway: gateway ?? createAiGateway(config.ai, { logger }), mailer, storage: store, push });
  app.mailer = mailer;
  return app;
}

/** Extracts the token from the last emailed link of the given path sent to `to`. */
export function tokenFromEmail(app, to, linkPath) {
  const message = app.mailer.lastTo(to);
  if (!message) throw new Error(`No email sent to ${to}`);
  const match = new RegExp(`${linkPath}\\?token=([A-Za-z0-9_-]+)`).exec(message.text);
  if (!match) throw new Error(`No ${linkPath} link in email to ${to}: ${message.subject}`);
  return match[1];
}

/** Waits for background email sends (they are fire-and-forget). */
export const flushEmails = () => new Promise((r) => setTimeout(r, 10));


let counter = 0;
/**
 * Registers a user through the API. By default the email is marked verified directly in the
 * database so tests of other features aren't coupled to the email flow (tested in auth tests).
 * With `role`, the role is set in the database and the user signs in again to get a matching token.
 */
export async function registerUser(app, { verified = true, role, ...overrides } = {}) {
  counter += 1;
  const body = {
    email: `user${counter}-${randomUUID().slice(0, 6)}@example.com`,
    password: "correct-horse-battery",
    displayName: `Tester ${counter}`,
    ...overrides,
  };
  let res = await request(app).post("/api/v1/auth/register").send(body).expect(201);
  if (verified || role) {
    await User.updateOne({ _id: res.body.data.user.id }, { ...(verified ? { emailVerifiedAt: new Date() } : {}), ...(role ? { role } : {}) });
    res = await request(app).post("/api/v1/auth/login").send({ email: body.email, password: body.password }).expect(200);
  }
  return { ...body, id: res.body.data.user.id, token: res.body.data.accessToken, user: res.body.data.user, cookies: res.headers["set-cookie"] };
}

export const auth = (token) => ({ Authorization: `Bearer ${token}` });
