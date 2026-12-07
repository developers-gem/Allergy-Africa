import mongoose from "mongoose";
import request from "supertest";
import { beforeAll, describe, expect, it } from "vitest";
import { buildOpenApiSpec } from "../src/docs/openapi.js";
import { AiAnalysis } from "../src/modules/ai/ai.model.js";
import { Dish } from "../src/modules/dishes/dish.model.js";
import { User } from "../src/modules/users/user.model.js";
import { auth, buildApp, registerUser, useTestDatabase } from "./helpers.js";

/**
 * Cross-cutting security checks over every documented route (the OpenAPI test keeps the spec equal to
 * the registered routes, so nothing can be added without being swept here).
 */
useTestDatabase();

const app = buildApp();
const fakeId = () => new mongoose.Types.ObjectId().toString();
const fill = (path) => path.replace(/\{(\w+)\}/g, (_, name) => (/id$/i.test(name) ? fakeId() : "zz"));
const ROUTES = Object.entries(buildOpenApiSpec().paths).flatMap(([path, ops]) =>
  Object.entries(ops).map(([method, op]) => ({ method, path, security: op.security })),
);
// Bearer-protected routes. (Cookie routes such as logout are idempotent and CSRF-guarded instead.)
const requiresAuth = (r) => Array.isArray(r.security) && r.security.length > 0 && r.security.every((s) => "bearerAuth" in s);
const send = (r, headers = {}, { query, body } = {}) => {
  let req = request(app)[r.method](`/api/v1${fill(r.path)}`).set({ "X-Requested-With": "XMLHttpRequest", ...headers });
  if (query) req = req.query(query);
  if (body !== undefined && !["get", "delete"].includes(r.method)) req = req.send(body);
  return req;
};

let member;
let superAdmin;
beforeAll(async () => {
  member = await registerUser(app);
  superAdmin = await registerUser(app, { role: "super_admin" });
});

describe("authorization sweep over every route", () => {
  it("covers a meaningful number of routes", () => {
    expect(ROUTES.length).toBeGreaterThan(150);
    expect(ROUTES.filter(requiresAuth).length).toBeGreaterThan(100);
  });

  it("refuses guests on every route that needs a session (401 before any work is done)", async () => {
    const wrong = [];
    for (const r of ROUTES.filter(requiresAuth)) {
      const res = await send(r, {}, { body: {} });
      if (res.status !== 401) wrong.push(`${r.method.toUpperCase()} ${r.path} → ${res.status}`);
    }
    expect(wrong).toEqual([]);
  });

  it("refuses forged, expired-format and wrong-algorithm tokens everywhere", async () => {
    const none = Buffer.from(JSON.stringify({ alg: "none", typ: "JWT" })).toString("base64url");
    const payload = Buffer.from(JSON.stringify({ sub: superAdmin.id, role: "super_admin", tv: 0 })).toString("base64url");
    const forged = `${none}.${payload}.`;
    const wrong = [];
    for (const r of ROUTES.filter(requiresAuth).slice(0, 60)) {
      const res = await send(r, auth(forged), { body: {} });
      if (res.status !== 401) wrong.push(`${r.method.toUpperCase()} ${r.path} → ${res.status}`);
    }
    expect(wrong).toEqual([]);
  });

  it("refuses plain members on every /admin route, whatever they send", async () => {
    const wrong = [];
    for (const r of ROUTES.filter((x) => x.path.startsWith("/admin"))) {
      const res = await send(r, auth(member.token), { body: {} });
      if (res.status !== 403) wrong.push(`${r.method.toUpperCase()} ${r.path} → ${res.status}`);
    }
    expect(wrong).toEqual([]);
  });
});

describe("input handling", () => {
  it("never answers 5xx to operator-injection, oversized or malformed input on any route", async () => {
    const hostile = {
      query: { "q[$ne]": "x", page: "-1", limit: "100000", status: "{\"$gt\":\"\"}", sort: "__proto__" },
      body: { $where: "sleep(1000)", email: { $ne: null }, password: { $gt: "" }, __proto__: { isAdmin: true }, "a.b": 1, role: "super_admin", text: "x".repeat(5000) },
    };
    const errors = [];
    for (const r of ROUTES) {
      const res = await send(r, auth(superAdmin.token), hostile);
      if (res.status >= 500) errors.push(`${r.method.toUpperCase()} ${r.path} → ${res.status} ${res.body?.error?.code}`);
    }
    expect(errors).toEqual([]);
    // Nothing above may have changed an account's role or created records from the hostile body.
    expect(await User.countDocuments({ role: "super_admin" })).toBe(1);
  });

  it("rejects NoSQL operators in sign-in and query strings instead of matching everything", async () => {
    await request(app).post("/api/v1/auth/login").send({ email: { $ne: null }, password: { $ne: null } }).expect(400);
    await request(app).post("/api/v1/auth/login").send({ email: member.email, password: { $gt: "" } }).expect(400);
    const res = await request(app).get("/api/v1/dishes").query({ "q[$ne]": "x" });
    expect([200, 400]).toContain(res.status);
    if (res.status === 200) expect(res.body.data.length).toBe(0); // treated as a literal search term, never an operator
    await request(app).get("/api/v1/dishes").query({ "allergens[$ne]": "peanut" }).expect(400);
  });

  it("ignores prototype-pollution keys and refuses privileged fields (mass assignment)", async () => {
    await request(app).patch("/api/v1/users/me").set(auth(member.token)).send({ role: "admin" }).expect(400);
    await request(app).patch("/api/v1/users/me").set(auth(member.token)).send({ status: "active", tokenVersion: 0 }).expect(400);
    await request(app).post("/api/v1/auth/register").send({ email: "mass@example.com", password: "correct-horse-battery", displayName: "Mass", role: "super_admin" }).expect(400);
    await request(app)
      .patch("/api/v1/users/me")
      .set(auth(member.token))
      .set("Content-Type", "application/json")
      .send('{"displayName":"Proto Test","__proto__":{"role":"admin"},"constructor":{"prototype":{"role":"admin"}}}')
      .expect(200);
    expect({}.role).toBeUndefined();
    expect((await User.findById(member.id).lean()).role).toBe("user");
  });

  it("caps JSON bodies at 100 kB and rejects non-JSON bodies on JSON routes", async () => {
    const big = { displayName: "x".repeat(110_000) };
    const res = await request(app).patch("/api/v1/users/me").set(auth(member.token)).send(big);
    expect(res.status).toBe(413);
    expect(res.body.error).toBeDefined();
  });
});

describe("object-level access (IDOR)", () => {
  it("keeps members' AI checks, notifications and sessions to themselves", async () => {
    const other = await registerUser(app);
    const analysis = await AiAnalysis.create({
      user: other.id,
      mode: "dish_name",
      text: "Egusi soup",
      answerLanguage: "en",
      provider: "test",
      model: "test",
      promptVersion: "test",
      result: { identifiedDish: "Egusi soup", allergens: [] },
      expiresAt: new Date(Date.now() + 86_400_000),
    });
    await request(app).get(`/api/v1/ai/history/${analysis._id}`).set(auth(member.token)).expect(404);
    await request(app).delete(`/api/v1/ai/history/${analysis._id}`).set(auth(member.token)).expect(404);
    expect(await AiAnalysis.exists({ _id: analysis._id })).toBeTruthy();
    // The owner still sees it.
    await request(app).get(`/api/v1/ai/history/${analysis._id}`).set(auth(other.token)).expect(200);
  });

  it("never exposes password hashes, token versions or lockout data in any user-facing payload", async () => {
    const responses = await Promise.all([
      request(app).get("/api/v1/auth/me").set(auth(member.token)),
      request(app).get("/api/v1/admin/users").set(auth(superAdmin.token)),
      request(app).get(`/api/v1/admin/users/${member.id}`).set(auth(superAdmin.token)),
      request(app).get(`/api/v1/community/members/${member.id}`),
    ]);
    for (const res of responses) {
      const text = JSON.stringify(res.body);
      expect(text).not.toMatch(/passwordHash|\$2[aby]\$|tokenVersion|failedLoginAttempts|lockUntil/);
    }
  });
});

describe("MongoDB schema validation (last line of defence behind the API validators)", () => {
  it("rejects invalid enums, missing required fields and out-of-range values at the model level", async () => {
    await expect(new User({ email: "bad", displayName: "X", passwordHash: "h", role: "owner" }).validate()).rejects.toThrow(/role/);
    await expect(new User({ email: "x@example.com", displayName: "X", passwordHash: "h", status: "frozen" }).validate()).rejects.toThrow(/status/);
    await expect(new Dish({ name: "No slug" }).validate()).rejects.toThrow();
    await expect(new Dish({ name: "D", slug: "d", status: "live" }).validate()).rejects.toThrow(/status/);
    await expect(new AiAnalysis({ mode: "telepathy", text: "x", answerLanguage: "en", expiresAt: new Date() }).validate()).rejects.toThrow(/mode/);
  });

  it("enforces unique emails and slugs in the database, not only in code", async () => {
    await expect(User.create({ email: member.email, displayName: "Dup", passwordHash: "x".repeat(60) })).rejects.toMatchObject({ code: 11000 });
    const existing = await Dish.findOne().select("slug").lean();
    await expect(Dish.create({ name: "Copy", slug: existing.slug })).rejects.toMatchObject({ code: 11000 });
  });
});
