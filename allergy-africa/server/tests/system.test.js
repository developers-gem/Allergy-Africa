import request from "supertest";
import { describe, expect, it } from "vitest";
import { buildApp, useTestDatabase } from "./helpers.js";

useTestDatabase({ seed: false });

describe("system", () => {
  it("reports health and readiness", async () => {
    const app = buildApp();
    const health = await request(app).get("/api/v1/health").expect(200);
    expect(health.body.data.status).toBe("ok");
    const ready = await request(app).get("/api/v1/ready").expect(200);
    expect(ready.body.data).toMatchObject({ status: "ready", database: true, ai: false });
  });

  it("returns a JSON 404 with a request id for unknown routes", async () => {
    const res = await request(app()).get("/api/v1/nope").expect(404);
    expect(res.body.error.code).toBe("ROUTE_NOT_FOUND");
    expect(res.body.error.requestId).toBe(res.headers["x-request-id"]);
  });

  it("sets security headers and hides the framework", async () => {
    const res = await request(app()).get("/api/v1/health");
    expect(res.headers["x-powered-by"]).toBeUndefined();
    expect(res.headers["x-content-type-options"]).toBe("nosniff");
    expect(res.headers["content-security-policy"]).toBeDefined();
  });

  it("allows configured CORS origins and rejects others", async () => {
    const allowed = await request(app()).get("/api/v1/health").set("Origin", "http://localhost:5173");
    expect(allowed.headers["access-control-allow-origin"]).toBe("http://localhost:5173");
    expect(allowed.headers["access-control-allow-credentials"]).toBe("true");
    const denied = await request(app()).get("/api/v1/health").set("Origin", "https://evil.example").expect(403);
    expect(denied.body.error.code).toBe("CORS_ORIGIN_DENIED");
  });

  it("rejects malformed JSON with a 400", async () => {
    const res = await request(app())
      .post("/api/v1/auth/login")
      .set("Content-Type", "application/json")
      .send("{bad json")
      .expect(400);
    expect(res.body.error.code).toBe("BAD_REQUEST");
  });

  it("serves the OpenAPI document", async () => {
    const res = await request(app()).get("/api/v1/docs/openapi.json").expect(200);
    expect(res.body.openapi).toBe("3.1.0");
    expect(Object.keys(res.body.paths).length).toBeGreaterThan(20);
  });
});

function app() {
  return buildApp();
}
