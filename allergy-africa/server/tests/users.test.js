import { existsSync } from "node:fs";
import path from "node:path";
import sharp from "sharp";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { Session } from "../src/modules/auth/session.model.js";
import { User } from "../src/modules/users/user.model.js";
import { cloudinarySignature, createStorage } from "../src/services/storage/storage.js";
import { auth, buildApp, flushEmails, registerUser, testConfig, tokenFromEmail, useTestDatabase } from "./helpers.js";

useTestDatabase({ seed: true });
const app = buildApp();
const XHR = { "X-Requested-With": "XMLHttpRequest" };
const cookieHeader = (setCookie) => setCookie.map((c) => c.split(";")[0]).join("; ");
const login = (email, password) => request(app).post("/api/v1/auth/login").send({ email, password });

/** A real PNG carrying EXIF metadata (to prove it is stripped). */
const pngWithExif = () =>
  sharp({ create: { width: 640, height: 480, channels: 3, background: { r: 200, g: 80, b: 20 } } })
    .withExif({ IFD0: { Copyright: "secret-location-marker" } })
    .png()
    .toBuffer();

describe("profile", () => {
  it("requires authentication", async () => {
    await request(app).get("/api/v1/users/me").expect(401);
    await request(app).patch("/api/v1/users/me").send({ displayName: "X" }).expect(401);
  });

  it("returns and updates the profile with validated language and allergen choices", async () => {
    const u = await registerUser(app);
    const res = await request(app)
      .patch("/api/v1/users/me")
      .set(auth(u.token))
      .send({ displayName: "  Chi  ", preferredLanguage: "yo", allergenProfile: ["peanut", "fish", "peanut"] })
      .expect(200);
    expect(res.body.data.user).toMatchObject({ displayName: "Chi", preferredLanguage: "yo", allergenProfile: ["peanut", "fish"] });

    const lang = await request(app).patch("/api/v1/users/me").set(auth(u.token)).send({ preferredLanguage: "xx" }).expect(400);
    expect(lang.body.error.details[0].path).toBe("preferredLanguage");
    await request(app).patch("/api/v1/users/me").set(auth(u.token)).send({ allergenProfile: ["unicorn"] }).expect(400);
    await request(app).patch("/api/v1/users/me").set(auth(u.token)).send({}).expect(400);
    // Users cannot change protected fields through their profile.
    await request(app).patch("/api/v1/users/me").set(auth(u.token)).send({ role: "admin" }).expect(400);
    await request(app).patch("/api/v1/users/me").set(auth(u.token)).send({ email: "new@example.com" }).expect(400);

    const me = await request(app).get("/api/v1/users/me").set(auth(u.token)).expect(200);
    expect(me.body.data.user.role).toBe("user");
  });
});

describe("profile image", () => {
  it("re-encodes uploads to a 256px WebP without metadata, serves it, and replaces the old file", async () => {
    const u = await registerUser(app);
    const first = await request(app).put("/api/v1/users/me/avatar").set(auth(u.token)).attach("avatar", await pngWithExif(), { filename: "me.png", contentType: "image/png" }).expect(200);
    const url = first.body.data.user.avatarUrl;
    expect(url).toMatch(/^\/api\/v1\/media\/avatars\/[a-f0-9]{24}-[a-f0-9]{8}\.webp$/);

    const served = await request(app).get(url).buffer(true).parse((res, cb) => {
      const chunks = [];
      res.on("data", (c) => chunks.push(c));
      res.on("end", () => cb(null, Buffer.concat(chunks)));
    }).expect(200);
    expect(served.headers["content-type"]).toBe("image/webp");
    const meta = await sharp(served.body).metadata();
    expect(meta).toMatchObject({ format: "webp", width: 256, height: 256 });
    expect(meta.exif).toBeUndefined();
    expect(served.body.includes(Buffer.from("secret-location-marker"))).toBe(false);

    const second = await request(app).put("/api/v1/users/me/avatar").set(auth(u.token)).attach("avatar", await pngWithExif(), { filename: "me.png", contentType: "image/png" }).expect(200);
    expect(second.body.data.user.avatarUrl).not.toBe(url);
    await request(app).get(url).expect(404);

    const removed = await request(app).delete("/api/v1/users/me/avatar").set(auth(u.token)).expect(200);
    expect(removed.body.data.user.avatarUrl).toBeNull();
    const rootDir = app.locals.storage.rootDir;
    expect(existsSync(path.join(rootDir, second.body.data.user.avatarUrl.replace("/api/v1/media/", "")))).toBe(false);
  });

  it("rejects non-images, spoofed MIME types, unsupported formats, oversized files and missing files", async () => {
    const u = await registerUser(app);
    const put = () => request(app).put("/api/v1/users/me/avatar").set(auth(u.token));

    expect((await put().attach("avatar", Buffer.from("<?php echo 1; ?>"), { filename: "x.png", contentType: "image/png" }).expect(415)).body.error.code).toBe("UNSUPPORTED_IMAGE");
    await put().attach("avatar", Buffer.from("hello"), { filename: "x.txt", contentType: "text/plain" }).expect(415);
    const gif = await sharp({ create: { width: 10, height: 10, channels: 3, background: "red" } }).gif().toBuffer();
    await put().attach("avatar", gif, { filename: "x.png", contentType: "image/png" }).expect(415);
    expect((await put().attach("avatar", Buffer.alloc(2 * 1024 * 1024 + 1), { filename: "big.jpg", contentType: "image/jpeg" }).expect(413)).body.error.code).toBe("FILE_TOO_LARGE");
    await put().attach("other", await pngWithExif(), { filename: "x.png", contentType: "image/png" }).expect(400);
    await put().expect(400);
  });

  it("signs Cloudinary uploads correctly", async () => {
    // Example from Cloudinary's documentation for signed uploads.
    expect(cloudinarySignature({ eager: "w_400,h_300,c_pad|w_260,h_200,c_crop", public_id: "sample_image", timestamp: 1315060510 }, "abcd")).toBe(
      "bfd09f95f331f558cbd1320e67aa8d488770583e",
    );

    const calls = [];
    const fetchImpl = async (url, init) => {
      calls.push({ url, form: Object.fromEntries([...init.body.entries()].filter(([k]) => k !== "file")) });
      return new Response(JSON.stringify({ secure_url: "https://res.cloudinary.com/demo/image/upload/v1/aa/avatars/x.webp", public_id: "aa/avatars/x" }), { status: 200 });
    };
    const config = testConfig({ STORAGE_DRIVER: "cloudinary", CLOUDINARY_CLOUD_NAME: "demo", CLOUDINARY_API_KEY: "key", CLOUDINARY_API_SECRET: "secret", CLOUDINARY_FOLDER: "aa" });
    const storage = createStorage(config, { fetchImpl });
    const stored = await storage.put(Buffer.from("x"), { key: "avatars/x.webp", contentType: "image/webp" });
    expect(stored).toEqual({ url: "https://res.cloudinary.com/demo/image/upload/v1/aa/avatars/x.webp", key: "aa/avatars/x", driver: "cloudinary" });
    expect(calls[0].url).toBe("https://api.cloudinary.com/v1_1/demo/image/upload");
    const { signature, api_key, ...signed } = calls[0].form;
    expect(api_key).toBe("key");
    expect(signature).toBe(cloudinarySignature(signed, "secret"));
  });
});

describe("password and email changes", () => {
  it("changes the password with the current one, keeps this session and signs out the others", async () => {
    const u = await registerUser(app);
    const other = await login(u.email, u.password).expect(200);

    const wrong = await request(app).post("/api/v1/users/me/password").set(auth(u.token)).send({ currentPassword: "not-my-password", newPassword: "next-level-passphrase" }).expect(400);
    expect(wrong.body.error.code).toBe("INVALID_PASSWORD");
    await request(app).post("/api/v1/users/me/password").set(auth(u.token)).send({ currentPassword: u.password, newPassword: u.password }).expect(400);

    const ok = await request(app).post("/api/v1/users/me/password").set(auth(u.token)).send({ currentPassword: u.password, newPassword: "next-level-passphrase" }).expect(200);
    const fresh = ok.body.data.accessToken;
    await request(app).get("/api/v1/users/me").set(auth(u.token)).expect(401); // old token: tokenVersion bumped
    await request(app).get("/api/v1/users/me").set(auth(fresh)).expect(200);
    await request(app).post("/api/v1/auth/refresh").set("Cookie", cookieHeader(u.cookies)).set(XHR).expect(200); // this device stays signed in
    await request(app).post("/api/v1/auth/refresh").set("Cookie", cookieHeader(other.headers["set-cookie"])).set(XHR).expect(401);
    await login(u.email, "next-level-passphrase").expect(200);
    await flushEmails();
    expect(app.mailer.lastTo(u.email).subject).toBe("Your password was changed");
  });

  it("changes the email only after the new address is confirmed, and notifies the old one", async () => {
    const u = await registerUser(app);
    const taken = await registerUser(app);
    await request(app).post("/api/v1/users/me/email").set(auth(u.token)).send({ newEmail: taken.email, currentPassword: u.password }).expect(409);
    await request(app).post("/api/v1/users/me/email").set(auth(u.token)).send({ newEmail: "fresh@example.com", currentPassword: "nope-nope-nope" }).expect(400);
    await request(app).post("/api/v1/users/me/email").set(auth(u.token)).send({ newEmail: "Fresh@Example.com", currentPassword: u.password }).expect(202);
    await flushEmails();
    expect(app.mailer.lastTo(u.email).subject).toBe("Email change requested");
    expect((await request(app).get("/api/v1/users/me").set(auth(u.token))).body.data.user.email).toBe(u.email);

    const token = tokenFromEmail(app, "fresh@example.com", "/confirm-email");
    const res = await request(app).post("/api/v1/auth/confirm-email-change").send({ token }).expect(200);
    expect(res.body.data.user).toMatchObject({ email: "fresh@example.com", emailVerified: true });
    await request(app).post("/api/v1/auth/confirm-email-change").send({ token }).expect(400);
    await login("fresh@example.com", u.password).expect(200);
    await login(u.email, u.password).expect(401);
  });
});

describe("account deactivation", () => {
  it("requires the password, signs out everywhere and blocks future sign-ins", async () => {
    const u = await registerUser(app);
    await request(app).post("/api/v1/users/me/deactivate").set(auth(u.token)).send({ currentPassword: "wrong-password!!" }).expect(400);
    const res = await request(app).post("/api/v1/users/me/deactivate").set(auth(u.token)).send({ currentPassword: u.password, reason: "Taking a break" }).expect(204);
    expect(res.headers["set-cookie"].join(";")).toMatch(/aa_refresh=;/);

    await request(app).get("/api/v1/users/me").set(auth(u.token)).expect(401);
    await request(app).post("/api/v1/auth/refresh").set("Cookie", cookieHeader(u.cookies)).set(XHR).expect(401);
    expect((await login(u.email, u.password).expect(403)).body.error.code).toBe("ACCOUNT_DEACTIVATED");
    const stored = await User.findById(u.id).lean();
    expect(stored).toMatchObject({ status: "deactivated", statusReason: "Taking a break" });
    await flushEmails();
    expect(app.mailer.lastTo(u.email).subject).toBe("Your account was deactivated");
  });

  it("refuses to deactivate the last active super administrator", async () => {
    await User.updateMany({ role: "super_admin" }, { role: "user" });
    const boss = await registerUser(app, { role: "super_admin" });
    const res = await request(app).post("/api/v1/users/me/deactivate").set(auth(boss.token)).send({ currentPassword: boss.password }).expect(409);
    expect(res.body.error.code).toBe("LAST_SUPER_ADMIN");
  });
});

describe("session management", () => {
  it("lists devices, marks the current one and revokes individual or other sessions", async () => {
    const u = await registerUser(app);
    const phone = await login(u.email, u.password).set("User-Agent", "PhoneBrowser/1.0").expect(200);
    const tablet = await login(u.email, u.password).set("User-Agent", "TabletBrowser/2.0").expect(200);

    const list = await request(app).get("/api/v1/users/me/sessions").set(auth(u.token)).expect(200);
    // Registration, the helper's sign-in (after verification), phone and tablet.
    expect(list.body.data).toHaveLength(4);
    expect(list.body.data.filter((s) => s.current)).toHaveLength(1);
    const phoneSession = list.body.data.find((s) => s.userAgent === "PhoneBrowser/1.0");

    await request(app).delete(`/api/v1/users/me/sessions/${phoneSession.id}`).set(auth(u.token)).expect(204);
    await request(app).get("/api/v1/users/me").set(auth(phone.body.data.accessToken)).expect(401); // immediate, not after expiry
    await request(app).delete(`/api/v1/users/me/sessions/${phoneSession.id}`).set(auth(u.token)).expect(404);

    const res = await request(app).post("/api/v1/users/me/sessions/revoke-others").set(auth(u.token)).expect(200);
    expect(res.body.data.revoked).toBe(2);
    await request(app).get("/api/v1/users/me").set(auth(tablet.body.data.accessToken)).expect(401);
    await request(app).get("/api/v1/users/me").set(auth(u.token)).expect(200);
  });

  it("cannot see or revoke another user's sessions", async () => {
    const a = await registerUser(app);
    const b = await registerUser(app);
    const bSession = await Session.findOne({ user: b.id }).lean();
    await request(app).delete(`/api/v1/users/me/sessions/${bSession._id}`).set(auth(a.token)).expect(404);
    await request(app).get("/api/v1/users/me").set(auth(b.token)).expect(200);
    const list = await request(app).get("/api/v1/users/me/sessions").set(auth(a.token)).expect(200);
    expect(list.body.data.every((s) => s.id !== String(bSession._id))).toBe(true);
  });
});
