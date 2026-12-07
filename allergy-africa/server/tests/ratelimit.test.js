import request from "supertest";
import { describe, expect, it } from "vitest";
import { auth, buildApp, registerUser, testConfig, useTestDatabase } from "./helpers.js";

useTestDatabase({ seed: true });
// Each app has its own in-memory counters, so every test builds a fresh one with limits enabled.
const limitedApp = (overrides = {}) => buildApp({ config: testConfig({ RATE_LIMIT_ENABLED: "true", ...overrides }) });

describe("rate limiting", () => {
  it("limits failed sign-ins per account even when the IP looks different each time", async () => {
    const app = limitedApp();
    const u = await registerUser(buildApp()); // created through an unlimited app
    let last;
    for (let i = 0; i < 11; i++) {
      last = await request(app)
        .post("/api/v1/auth/login")
        .set("X-Forwarded-For", `203.0.113.${i + 1}`)
        .send({ email: u.email, password: `wrong-password-${i}` });
    }
    expect(last.status).toBe(429);
    expect(last.body.error.code).toBe("RATE_LIMITED");
    expect(last.headers["retry-after"]).toBeTruthy();
  });

  it("limits sign-in attempts per IP across accounts", async () => {
    const app = limitedApp();
    const statuses = [];
    for (let i = 0; i < 21; i++) {
      statuses.push((await request(app).post("/api/v1/auth/login").send({ email: `nobody${i}@example.com`, password: "whatever-password" })).status);
    }
    expect(statuses.slice(0, 20).every((s) => s === 401)).toBe(true);
    expect(statuses[20]).toBe(429);
  });

  it("limits password-reset emails per address", async () => {
    const app = limitedApp();
    const send = () => request(app).post("/api/v1/auth/forgot-password").send({ email: "victim@example.com" });
    for (let i = 0; i < 3; i++) await send().expect(202);
    expect((await send().expect(429)).body.error.code).toBe("RATE_LIMITED");
  });

  it("gives guests a lower AI allowance than signed-in users, counted separately", async () => {
    const app = limitedApp({ AI_RATE_LIMIT_GUEST_PER_HOUR: "2", AI_RATE_LIMIT_USER_PER_HOUR: "4" });
    const analyze = (token) => {
      const req = request(app).post("/api/v1/ai/analyze").send({ text: "egusi soup with crayfish" });
      return token ? req.set(auth(token)) : req;
    };
    // The AI gateway is not configured in tests (503), but requests still count against the limit.
    await analyze().expect(503);
    await analyze().expect(503);
    const limited = await analyze().expect(429);
    expect(limited.body.error.code).toBe("AI_RATE_LIMITED");
    expect(limited.body.error.message).toMatch(/sign in for a higher limit/);

    const u = await registerUser(app);
    for (let i = 0; i < 4; i++) await analyze(u.token).expect(503);
    await analyze(u.token).expect(429);
  });

  it("sends standard RateLimit headers", async () => {
    const app = limitedApp();
    const res = await request(app).get("/api/v1/allergens").expect(200);
    expect(res.headers.ratelimit).toMatch(/limit=600/);
  });
});
