import { Writable } from "node:stream";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { createLogger } from "../src/lib/logger.js";
import { REFRESH_REUSE_GRACE_MS } from "../src/modules/auth/auth.service.js";
import { RefreshToken } from "../src/modules/auth/refreshToken.model.js";
import { hashToken } from "../src/modules/auth/tokens.js";
import { Session } from "../src/modules/auth/session.model.js";
import { UserToken } from "../src/modules/auth/userToken.model.js";
import { User } from "../src/modules/users/user.model.js";
import { auth, buildApp, flushEmails, registerUser, testConfig, tokenFromEmail, useTestDatabase } from "./helpers.js";

useTestDatabase({ seed: true });
const app = buildApp();
const XHR = { "X-Requested-With": "XMLHttpRequest" };
const cookieHeader = (setCookie) => setCookie.map((c) => c.split(";")[0]).join("; ");
const refreshCookieValue = (setCookie) => /aa_refresh=([^;]+)/.exec(setCookie.join(";"))[1];
const refresh = (cookies) => request(app).post("/api/v1/auth/refresh").set("Cookie", cookieHeader(cookies)).set(XHR);
const login = (email, password) => request(app).post("/api/v1/auth/login").send({ email, password });
const PASSWORD = "correct-horse-battery";

describe("registration", () => {
  it("creates an unverified user, starts a session with a secure refresh cookie and emails a confirmation link", async () => {
    const res = await request(app).post("/api/v1/auth/register").send({ email: "  Ada@Example.com ", password: PASSWORD, displayName: "Ada" }).expect(201);
    expect(res.body.data.user).toMatchObject({ email: "ada@example.com", displayName: "Ada", role: "user", emailVerified: false, status: "active" });
    expect(res.body.data.user.permissions).toContain("profile:manage_own");
    expect(res.body.data.user.passwordHash).toBeUndefined();
    expect(res.body.data.accessToken).toMatch(/^ey/);
    expect(res.headers["cache-control"]).toBe("no-store");

    const cookie = res.headers["set-cookie"].find((c) => c.startsWith("aa_refresh="));
    expect(cookie).toMatch(/HttpOnly/);
    expect(cookie).toMatch(/SameSite=Strict/);
    expect(cookie).toMatch(/Path=\/api\/v1\/auth/);
    expect(cookie).not.toMatch(/Secure/); // tests run over http; production sets Secure (see below)

    await flushEmails();
    const mail = app.mailer.lastTo("ada@example.com");
    expect(mail.subject).toBe("Confirm your email address");
    expect(mail.text).toMatch(/http:\/\/localhost:5173\/verify-email\?token=/);
  });

  it("stores bcrypt password hashes and only hashes of refresh and email tokens", async () => {
    const u = await registerUser(app, { verified: false });
    const stored = await User.findById(u.id).select("+passwordHash").lean();
    expect(stored.passwordHash).toMatch(/^\$2[aby]\$12\$/);
    expect(stored.passwordHash).not.toContain(u.password);

    const plaintext = refreshCookieValue(u.cookies);
    expect(await RefreshToken.exists({ tokenHash: plaintext })).toBeNull();
    const tokens = await RefreshToken.find({ user: u.id }).lean();
    expect(tokens.length).toBeGreaterThan(0);
    for (const t of tokens) expect(t.tokenHash).toMatch(/^[a-f0-9]{64}$/);

    await flushEmails();
    const emailToken = tokenFromEmail(app, u.email, "/verify-email");
    expect(await UserToken.exists({ tokenHash: emailToken })).toBeNull();
  });

  it("rejects duplicate emails, invalid input, weak passwords and unknown fields", async () => {
    await registerUser(app, { email: "dup@example.com" });
    const dup = await request(app).post("/api/v1/auth/register").send({ email: "DUP@example.com", password: PASSWORD, displayName: "Dup" }).expect(409);
    expect(dup.body.error.code).toBe("EMAIL_TAKEN");

    const bad = await request(app).post("/api/v1/auth/register").send({ email: "nope", password: "short", displayName: "A" }).expect(400);
    expect(bad.body.error.code).toBe("VALIDATION_ERROR");
    expect(bad.body.error.details.map((d) => d.path).sort()).toEqual(["displayName", "email", "password"]);

    for (const password of ["password123", "aaaaaaaaaaaa", "é".repeat(40)]) {
      const weak = await request(app).post("/api/v1/auth/register").send({ email: "weak@example.com", password, displayName: "Weak" }).expect(400);
      expect(weak.body.error.details[0].path).toBe("password");
    }

    const extra = await request(app).post("/api/v1/auth/register").send({ email: "x@example.com", password: PASSWORD, displayName: "X", role: "super_admin" }).expect(400);
    expect(extra.body.error.code).toBe("VALIDATION_ERROR");
  });
});

describe("email verification", () => {
  it("verifies with the emailed token exactly once", async () => {
    const u = await registerUser(app, { verified: false });
    await flushEmails();
    const token = tokenFromEmail(app, u.email, "/verify-email");

    const ok = await request(app).post("/api/v1/auth/verify-email").send({ token }).expect(200);
    expect(ok.body.data.user.emailVerified).toBe(true);
    const again = await request(app).post("/api/v1/auth/verify-email").send({ token }).expect(400);
    expect(again.body.error.code).toBe("INVALID_OR_EXPIRED_TOKEN");
    await request(app).post("/api/v1/auth/verify-email").send({ token: "x".repeat(43) }).expect(400);
    await request(app).post("/api/v1/auth/verify-email").send({ token: { $ne: null } }).expect(400);
  });

  it("rejects expired tokens, and a new link invalidates the previous one", async () => {
    const u = await registerUser(app, { verified: false });
    await flushEmails();
    const first = tokenFromEmail(app, u.email, "/verify-email");
    await request(app).post("/api/v1/auth/resend-verification").set(auth(u.token)).expect(202);
    await flushEmails();
    const second = tokenFromEmail(app, u.email, "/verify-email");
    expect(second).not.toBe(first);
    await request(app).post("/api/v1/auth/verify-email").send({ token: first }).expect(400);

    await UserToken.updateMany({ user: u.id }, { expiresAt: new Date(Date.now() - 1000) });
    await request(app).post("/api/v1/auth/verify-email").send({ token: second }).expect(400);
  });

  it("blocks content creation until verified, and refuses to resend once verified", async () => {
    const u = await registerUser(app, { verified: false });
    const blocked = await request(app).post("/api/v1/questions").set(auth(u.token)).send({ title: "Is there crayfish in egusi?", language: "en" }).expect(403);
    expect(blocked.body.error.code).toBe("EMAIL_NOT_VERIFIED");
    const vendor = { name: "Mama Put", type: "restaurant", city: "Lagos", country: "NG" };
    await request(app).post("/api/v1/vendor-dashboard/vendors").set(auth(u.token)).send(vendor).expect(403);

    await flushEmails();
    await request(app).post("/api/v1/auth/verify-email").send({ token: tokenFromEmail(app, u.email, "/verify-email") }).expect(200);
    // The same access token works afterwards: verification is read from the database on every request.
    await request(app).post("/api/v1/questions").set(auth(u.token)).send({ title: "Is there crayfish in egusi?", language: "en" }).expect(201);
    const resend = await request(app).post("/api/v1/auth/resend-verification").set(auth(u.token)).expect(409);
    expect(resend.body.error.code).toBe("ALREADY_VERIFIED");
  });

  it("can be switched off with REQUIRE_EMAIL_VERIFICATION=false", async () => {
    const relaxed = buildApp({ config: testConfig({ REQUIRE_EMAIL_VERIFICATION: "false" }) });
    const u = await registerUser(relaxed, { verified: false });
    await request(relaxed).post("/api/v1/questions").set(auth(u.token)).send({ title: "Is there crayfish in egusi?", language: "en" }).expect(201);
  });
});

describe("login and brute-force protection", () => {
  it("signs in with correct credentials only, without revealing which part was wrong", async () => {
    const u = await registerUser(app);
    const wrong = await login(u.email, "wrong-password!!").expect(401);
    const unknown = await login("ghost@example.com", "whatever-pass").expect(401);
    expect(wrong.body.error).toMatchObject({ code: "INVALID_CREDENTIALS" });
    expect(unknown.body.error.message).toBe(wrong.body.error.message);
    const ok = await login(u.email.toUpperCase(), u.password).expect(200);
    const me = await request(app).get("/api/v1/auth/me").set(auth(ok.body.data.accessToken)).expect(200);
    expect(me.body.data.user.email).toBe(u.email);
    expect(me.body.data.user.lastLoginAt).toBeTruthy();
  });

  it("locks the account for 15 minutes after 5 failures, even for the right password", async () => {
    const u = await registerUser(app);
    for (let i = 0; i < 5; i++) await login(u.email, "wrong-password!!").expect(401);
    const locked = await login(u.email, u.password).expect(423);
    expect(locked.body.error.code).toBe("ACCOUNT_LOCKED");
    expect(Number(locked.headers["retry-after"])).toBeGreaterThan(800);

    await User.updateOne({ _id: u.id }, { lockUntil: new Date(Date.now() - 1000) });
    await login(u.email, u.password).expect(200);
  });

  it("refuses suspended and deactivated accounts, but only after the correct password", async () => {
    const s = await registerUser(app);
    await User.updateOne({ _id: s.id }, { status: "suspended" });
    await login(s.email, "wrong-password!!").expect(401);
    expect((await login(s.email, s.password).expect(403)).body.error.code).toBe("ACCOUNT_SUSPENDED");

    const d = await registerUser(app);
    await User.updateOne({ _id: d.id }, { status: "deactivated" });
    expect((await login(d.email, d.password).expect(403)).body.error.code).toBe("ACCOUNT_DEACTIVATED");
  });
});

describe("access tokens", () => {
  it("rejects missing, malformed, forged and expired tokens", async () => {
    const u = await registerUser(app);
    await request(app).get("/api/v1/auth/me").expect(401);
    expect((await request(app).get("/api/v1/auth/me").set("Authorization", "Basic abc").expect(401)).body.error.code).toBe("UNAUTHORIZED");
    expect((await request(app).get("/api/v1/auth/me").set(auth("not.a.jwt")).expect(401)).body.error.code).toBe("TOKEN_INVALID");

    const [header, payload] = u.token.split(".");
    const elevated = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(payload, "base64url")), role: "super_admin" })).toString("base64url");
    await request(app).get("/api/v1/auth/me").set(auth(`${header}.${elevated}.${u.token.split(".")[2]}`)).expect(401);

    const shortLived = buildApp({ config: testConfig({ JWT_ACCESS_TTL: "1s" }) });
    const v = await registerUser(shortLived);
    await new Promise((r) => setTimeout(r, 1100));
    expect((await request(shortLived).get("/api/v1/auth/me").set(auth(v.token)).expect(401)).body.error.code).toBe("TOKEN_EXPIRED");
  });

  it("are short-lived (15 minutes by default) and bound to a session", async () => {
    const u = await registerUser(app);
    const claims = JSON.parse(Buffer.from(u.token.split(".")[1], "base64url"));
    expect(claims.exp - claims.iat).toBe(15 * 60);
    expect(claims.sid).toMatch(/^[a-f0-9]{24}$/);
    expect(claims).not.toHaveProperty("email");
  });
});

describe("refresh token rotation and revocation", () => {
  it("rotates on every refresh and treats reuse of an old token as theft", async () => {
    const u = await registerUser(app);
    const first = await refresh(u.cookies).expect(200);
    const rotated = first.headers["set-cookie"];
    expect(refreshCookieValue(rotated)).not.toBe(refreshCookieValue(u.cookies));

    // Replayed after the grace window: theft.
    await RefreshToken.updateMany({ user: u.id, revokedAt: { $ne: null } }, { revokedAt: new Date(Date.now() - REFRESH_REUSE_GRACE_MS - 1000) });
    const reuse = await refresh(u.cookies).expect(401);
    expect(reuse.body.error.code).toBe("REFRESH_TOKEN_REUSED");
    // The whole session is revoked: the newest refresh token and its access token stop working.
    await refresh(rotated).expect(401);
    await request(app).get("/api/v1/auth/me").set(auth(first.body.data.accessToken)).expect(401);
  });

  it("tolerates a lost response (old token replayed within the grace window) without forking the session", async () => {
    const u = await registerUser(app);
    const lost = await refresh(u.cookies).expect(200); // the browser never stored this response
    const retry = await refresh(u.cookies).expect(200); // the page reloads with the old cookie
    // Only the newest token is live: the one from the lost response was rotated away.
    await RefreshToken.updateMany({ user: u.id, revokedAt: { $ne: null } }, { revokedAt: new Date(Date.now() - REFRESH_REUSE_GRACE_MS - 1000) });
    await refresh(lost.headers["set-cookie"]).expect(401);
    // …and replaying a used token is theft, so the session is gone.
    await refresh(retry.headers["set-cookie"]).expect(401);
  });

  it("handles two tabs refreshing with the same token at the same time", async () => {
    const u = await registerUser(app);
    const [a, b] = await Promise.all([refresh(u.cookies), refresh(u.cookies)]);
    expect([a.status, b.status]).toEqual([200, 200]);
    const { session } = await RefreshToken.findOne({ tokenHash: hashToken(refreshCookieValue(u.cookies)) }).lean();
    expect(await RefreshToken.countDocuments({ session, revokedAt: null })).toBe(1);
    expect(await Session.exists({ _id: session, revokedAt: null })).toBeTruthy();
  });

  it("revoking one session leaves the user's other sessions working", async () => {
    const u = await registerUser(app);
    const other = await login(u.email, u.password).expect(200);
    await refresh(u.cookies).expect(200);
    await RefreshToken.updateMany({ user: u.id, revokedAt: { $ne: null } }, { revokedAt: new Date(Date.now() - REFRESH_REUSE_GRACE_MS - 1000) });
    await refresh(u.cookies).expect(401); // reuse kills only that session
    await refresh(other.headers["set-cookie"]).expect(200);
  });

  it("rejects expired sessions and clears the cookie", async () => {
    const u = await registerUser(app);
    await RefreshToken.updateMany({ user: u.id }, { expiresAt: new Date(Date.now() - 1000) });
    const res = await refresh(u.cookies).expect(401);
    expect(res.headers["set-cookie"].join(";")).toMatch(/aa_refresh=;/);
  });

  it("protects cookie endpoints against cross-site requests", async () => {
    const u = await registerUser(app);
    await request(app).post("/api/v1/auth/refresh").set("Cookie", cookieHeader(u.cookies)).expect(400);
    await refresh(u.cookies).set("Origin", "https://evil.example").expect(403);
  });

  it("logout revokes the current session; logout-all revokes every session and access token", async () => {
    const u = await registerUser(app);
    await request(app).post("/api/v1/auth/logout").set("Cookie", cookieHeader(u.cookies)).set(XHR).expect(204);
    await refresh(u.cookies).expect(401);
    await request(app).get("/api/v1/auth/me").set(auth(u.token)).expect(401);

    const v = await registerUser(app);
    const second = await login(v.email, v.password).expect(200);
    await request(app).post("/api/v1/auth/logout-all").set(auth(v.token)).expect(204);
    await request(app).get("/api/v1/auth/me").set(auth(second.body.data.accessToken)).expect(401);
    await refresh(second.headers["set-cookie"]).expect(401);
    expect(await Session.countDocuments({ user: v.id, revokedAt: null })).toBe(0);
  });

  it("caps active sessions per user", async () => {
    const u = await registerUser(app);
    for (let i = 0; i < 11; i++) await login(u.email, u.password).expect(200);
    expect(await Session.countDocuments({ user: u.id, revokedAt: null })).toBe(10);
  });

  it("sets the Secure flag on the refresh cookie in production", async () => {
    const prod = buildApp({ config: testConfig({ COOKIE_SECURE: "true" }) });
    const res = await request(prod).post("/api/v1/auth/register").send({ email: "secure@example.com", password: PASSWORD, displayName: "Sec" }).expect(201);
    expect(res.headers["set-cookie"].find((c) => c.startsWith("aa_refresh="))).toMatch(/Secure/);
  });
});

describe("forgot and reset password", () => {
  it("answers the same way for unknown and known emails, and only emails real accounts", async () => {
    const u = await registerUser(app);
    const before = app.mailer.outbox.length;
    const unknown = await request(app).post("/api/v1/auth/forgot-password").send({ email: "nobody@example.com" }).expect(202);
    const known = await request(app).post("/api/v1/auth/forgot-password").send({ email: u.email }).expect(202);
    expect(unknown.body).toEqual(known.body);
    await flushEmails();
    expect(app.mailer.outbox.slice(before).map((m) => m.to)).toEqual([u.email]);
  });

  it("resets the password once, signs out every session and notifies the user", async () => {
    const u = await registerUser(app);
    const otherDevice = await login(u.email, u.password).expect(200);
    await request(app).post("/api/v1/auth/forgot-password").send({ email: u.email }).expect(202);
    await flushEmails();
    const token = tokenFromEmail(app, u.email, "/reset-password");

    const weak = await request(app).post("/api/v1/auth/reset-password").send({ token, password: "short" }).expect(400);
    expect(weak.body.error.details[0].path).toBe("password");

    await request(app).post("/api/v1/auth/reset-password").send({ token, password: "a-brand-new-passphrase" }).expect(200);
    await flushEmails();
    expect(app.mailer.lastTo(u.email).subject).toBe("Your password was changed");

    await request(app).post("/api/v1/auth/reset-password").send({ token, password: "another-new-passphrase" }).expect(400);
    await login(u.email, u.password).expect(401);
    await login(u.email, "a-brand-new-passphrase").expect(200);
    await refresh(u.cookies).expect(401);
    await request(app).get("/api/v1/auth/me").set(auth(otherDevice.body.data.accessToken)).expect(401);
  });

  it("expires reset links and clears an account lockout on reset", async () => {
    const u = await registerUser(app);
    await request(app).post("/api/v1/auth/forgot-password").send({ email: u.email }).expect(202);
    await flushEmails();
    const token = tokenFromEmail(app, u.email, "/reset-password");
    for (let i = 0; i < 5; i++) await login(u.email, "wrong-password!!");
    await login(u.email, u.password).expect(423);
    await request(app).post("/api/v1/auth/reset-password").send({ token, password: "fresh-start-passphrase" }).expect(200);
    await login(u.email, "fresh-start-passphrase").expect(200);

    await request(app).post("/api/v1/auth/forgot-password").send({ email: u.email }).expect(202);
    await flushEmails();
    const late = tokenFromEmail(app, u.email, "/reset-password");
    await UserToken.updateMany({ user: u.id, usedAt: null }, { expiresAt: new Date(Date.now() - 1) });
    expect((await request(app).post("/api/v1/auth/reset-password").send({ token: late, password: "too-late-passphrase" }).expect(400)).body.error.code).toBe(
      "INVALID_OR_EXPIRED_TOKEN",
    );
  });

  it("does not send reset links to deactivated accounts", async () => {
    const u = await registerUser(app);
    await User.updateOne({ _id: u.id }, { status: "deactivated" });
    const before = app.mailer.outbox.length;
    await request(app).post("/api/v1/auth/forgot-password").send({ email: u.email }).expect(202);
    await flushEmails();
    expect(app.mailer.outbox.length).toBe(before);
  });
});

describe("logging", () => {
  it("never writes passwords, refresh tokens or access tokens to the logs", async () => {
    let output = "";
    const sink = new Writable({
      write(chunk, _enc, cb) {
        output += chunk;
        cb();
      },
    });
    const logged = buildApp({ logger: createLogger("trace", sink) });
    const password = "log-hygiene-passphrase";
    const reg = await request(logged).post("/api/v1/auth/register").send({ email: "logs@example.com", password, displayName: "Logs" }).expect(201);
    await request(logged).post("/api/v1/auth/login").send({ email: "logs@example.com", password: "wrong-password-xyz" }).expect(401);
    const refreshed = await request(logged).post("/api/v1/auth/refresh").set("Cookie", cookieHeader(reg.headers["set-cookie"])).set(XHR).expect(200);
    await request(logged).get("/api/v1/auth/me").set(auth(refreshed.body.data.accessToken)).expect(200);

    expect(output.length).toBeGreaterThan(0);
    for (const secret of [password, "wrong-password-xyz", refreshCookieValue(reg.headers["set-cookie"]), refreshCookieValue(refreshed.headers["set-cookie"]), reg.body.data.accessToken, refreshed.body.data.accessToken]) {
      expect(output).not.toContain(secret);
    }
  });
});

describe("self-service user deletion", () => {
  it("deletes immediately when signed in with the matching email and rejects another email", async () => {
    const u = await registerUser(app);
    await request(app).post("/api/v1/auth/delete-user").set(auth(u.token)).send({ email: "other@example.com" }).expect(400);
    expect((await User.findById(u.id).lean()).status).toBe("active");

    const res = await request(app).post("/api/v1/auth/delete-user").set(auth(u.token)).send({ email: u.email }).expect(200);
    expect(res.body.data.deleted).toBe(true);
    expect((await User.findById(u.id).lean()).status).toBe("deleted");
    await request(app).get("/api/v1/auth/me").set(auth(u.token)).expect(401);
  });

  it("emails a single-use confirmation link when signed out and deletes on confirmation", async () => {
    const u = await registerUser(app);
    const res = await request(app).post("/api/v1/auth/delete-user").send({ email: u.email }).expect(202);
    expect(res.body.data.deleted).toBe(false);
    await flushEmails();
    const token = tokenFromEmail(app, u.email, "/delete-user");

    const confirmed = await request(app).post("/api/v1/auth/confirm-delete-user").send({ token }).expect(200);
    expect(confirmed.body.data.deleted).toBe(true);
    expect((await User.findById(u.id).lean()).status).toBe("deleted");
    await request(app).post("/api/v1/auth/confirm-delete-user").send({ token }).expect(400);
  });
});

