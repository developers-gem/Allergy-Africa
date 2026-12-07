import request from "supertest";
import { describe, expect, it } from "vitest";
import { REFRESH_REUSE_GRACE_MS } from "../src/modules/auth/auth.service.js";
import { RefreshToken } from "../src/modules/auth/refreshToken.model.js";
import { Session } from "../src/modules/auth/session.model.js";
import { hashToken } from "../src/modules/auth/tokens.js";
import { auth, buildApp, useTestDatabase } from "./helpers.js";

/*
 * The mobile app uses the same API, accounts and sessions as the web client. Only the refresh-token
 * transport differs: it travels in the JSON body (kept in the phone's secure storage), not in a cookie.
 */
useTestDatabase({ seed: true });
const app = buildApp();
const PASSWORD = "correct-horse-battery";
const api = (path) => `/api/v1/auth/mobile/${path}`;

async function signUp(email = "phone@example.com") {
  const res = await request(app).post(api("register")).send({ email, password: PASSWORD, displayName: "Phone User" }).expect(201);
  return res.body.data;
}

describe("mobile sessions", () => {
  it("register returns both tokens in the body and sets no cookie", async () => {
    const res = await request(app).post(api("register")).send({ email: "m1@example.com", password: PASSWORD, displayName: "Mobile One" }).expect(201);
    expect(res.headers["set-cookie"]).toBeUndefined();
    expect(res.headers["cache-control"]).toBe("no-store");
    expect(res.body.data.accessToken).toMatch(/^ey/);
    expect(res.body.data.refreshToken).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(res.body.data.user).toMatchObject({ email: "m1@example.com", role: "user" });
    expect(res.body.data.user.passwordHash).toBeUndefined();
    // The access token works on the same endpoints the web uses.
    await request(app).get("/api/v1/users/me").set(auth(res.body.data.accessToken)).expect(200);
  });

  it("login works for an account created on the web, without a cookie or CSRF header", async () => {
    await request(app).post("/api/v1/auth/register").send({ email: "web@example.com", password: PASSWORD, displayName: "Web User" }).expect(201);
    const res = await request(app).post(api("login")).send({ email: "web@example.com", password: PASSWORD }).expect(200);
    expect(res.headers["set-cookie"]).toBeUndefined();
    expect(res.body.data.refreshToken).toBeTruthy();
    await request(app).post(api("login")).send({ email: "web@example.com", password: "wrong password!" }).expect(401);
  });

  it("refresh rotates the token; the old one stops working after the grace window and replay revokes the session", async () => {
    const first = await signUp("rotate@example.com");
    const r1 = await request(app).post(api("refresh")).send({ refreshToken: first.refreshToken }).expect(200);
    expect(r1.body.data.refreshToken).not.toBe(first.refreshToken);
    expect(r1.body.data.accessToken).toMatch(/^ey/);

    // Move the rotation outside the grace window, then replay the old token: treated as theft.
    await RefreshToken.updateOne({ tokenHash: hashToken(first.refreshToken) }, { revokedAt: new Date(Date.now() - REFRESH_REUSE_GRACE_MS - 1000) });
    const replay = await request(app).post(api("refresh")).send({ refreshToken: first.refreshToken }).expect(401);
    expect(replay.body.error.code).toBe("REFRESH_TOKEN_REUSED");
    // The whole session is gone, including the newest token.
    await request(app).post(api("refresh")).send({ refreshToken: r1.body.data.refreshToken }).expect(401);
  });

  it("logout ends the session server-side", async () => {
    const s = await signUp("logout@example.com");
    await request(app).post(api("logout")).send({ refreshToken: s.refreshToken }).expect(204);
    await request(app).post(api("refresh")).send({ refreshToken: s.refreshToken }).expect(401);
    expect(await Session.countDocuments({ revokedAt: null, user: s.user.id })).toBe(0);
    await request(app).get("/api/v1/auth/me").set(auth(s.accessToken)).expect(401);
  });

  it("validates input and refuses unknown or malformed tokens", async () => {
    await request(app).post(api("refresh")).send({}).expect(400);
    await request(app).post(api("refresh")).send({ refreshToken: { $ne: null } }).expect(400);
    await request(app).post(api("refresh")).send({ refreshToken: "x".repeat(43) }).expect(401);
    await request(app).post(api("register")).send({ email: "bad@example.com", password: PASSWORD, displayName: "Bad", role: "super_admin" }).expect(400);
  });

  it("mobile sessions appear in the device list and are ended by 'sign out everywhere'", async () => {
    const s = await signUp("devices@example.com");
    const devices = await request(app).get("/api/v1/users/me/sessions").set(auth(s.accessToken)).expect(200);
    expect(devices.body.data.length).toBe(1);
    await request(app).post("/api/v1/auth/logout-all").set(auth(s.accessToken)).expect(204);
    await request(app).post(api("refresh")).send({ refreshToken: s.refreshToken }).expect(401);
  });
});
