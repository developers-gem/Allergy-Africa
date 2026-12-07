import { generateKeyPairSync, createVerify } from "node:crypto";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import { loadConfig } from "../src/config/env.js";
import { Dish } from "../src/modules/dishes/dish.model.js";
import { PushDevice } from "../src/modules/notifications/pushDevice.model.js";
import { renderPush } from "../src/modules/notifications/push.service.js";
import { createPushSender } from "../src/services/push/fcm.js";
import { auth, buildApp, registerUser, testConfig, useTestDatabase } from "./helpers.js";

useTestDatabase({ seed: true });

/** Records what would be sent to FCM. */
function fakeSender() {
  const calls = [];
  return { calls, configured: true, async send(tokens, message) { calls.push({ tokens, message }); return { sent: tokens.length, invalidTokens: tokens.filter((t) => t.startsWith("dead")) }; } };
}
const TOKEN = (n) => `fcm-token-${n}-${"x".repeat(140)}`;
const waitFor = async (fn) => {
  for (let i = 0; i < 50; i++) {
    if (fn()) return;
    await new Promise((r) => setTimeout(r, 10));
  }
};

describe("push devices", () => {
  it("registers a phone for the signed-in session and says whether push is configured", async () => {
    const app = buildApp();
    const u = await registerUser(app);
    await request(app).put("/api/v1/notifications/push-devices").send({ token: TOKEN(1), platform: "android" }).expect(401);
    await request(app).put("/api/v1/notifications/push-devices").set(auth(u.token)).send({ token: "short", platform: "android" }).expect(400);
    const res = await request(app).put("/api/v1/notifications/push-devices").set(auth(u.token)).send({ token: TOKEN(1), platform: "android" }).expect(200);
    expect(res.body.data).toEqual({ registered: true, pushConfigured: false });
    expect(await PushDevice.countDocuments({ user: u.id })).toBe(1);
    // Registering again (token refresh, same phone) does not duplicate it; another user taking over the token moves it.
    await request(app).put("/api/v1/notifications/push-devices").set(auth(u.token)).send({ token: TOKEN(1), platform: "android" }).expect(200);
    const other = await registerUser(app);
    await request(app).put("/api/v1/notifications/push-devices").set(auth(other.token)).send({ token: TOKEN(1), platform: "android" }).expect(200);
    expect(await PushDevice.countDocuments({ user: u.id })).toBe(0);
    await request(app).delete("/api/v1/notifications/push-devices").set(auth(other.token)).send({ token: TOKEN(1) }).expect(204);
    expect(await PushDevice.countDocuments()).toBe(0);
  });

  it("an answer pushes to the asker's phone; signing out of that session stops it", async () => {
    const push = fakeSender();
    const app = buildApp({ push });
    const asker = await registerUser(app);
    const helper = await registerUser(app);
    await request(app).put("/api/v1/notifications/push-devices").set(auth(asker.token)).send({ token: TOKEN(2), platform: "ios" }).expect(200);
    const q = (await request(app).post("/api/v1/questions").set(auth(asker.token)).send({ title: "Does egusi soup usually contain crayfish?", language: "en" }).expect(201)).body.data;
    await request(app).post(`/api/v1/questions/${q.id}/answers`).set(auth(helper.token)).send({ body: "Usually yes, ground crayfish is common." }).expect(201);
    await waitFor(() => push.calls.length > 0);
    expect(push.calls).toHaveLength(1);
    expect(push.calls[0].tokens).toEqual([TOKEN(2)]);
    expect(push.calls[0].message).toMatchObject({ title: "New answer to your question", body: q.title, data: { type: "question_answered", questionId: q.id } });

    await request(app).post("/api/v1/auth/logout-all").set(auth(asker.token)).expect(204);
    await request(app).post(`/api/v1/questions/${q.id}/answers`).set(auth(helper.token)).send({ body: "Some cooks also add stockfish." }).expect(201);
    await waitFor(() => false);
    expect(push.calls).toHaveLength(1);
    expect(await PushDevice.countDocuments({ user: asker.id })).toBe(0);
  });

  it("muted notification types are not pushed, and tokens FCM rejects are deleted", async () => {
    const push = fakeSender();
    const app = buildApp({ push });
    const asker = await registerUser(app);
    const helper = await registerUser(app);
    await request(app).put("/api/v1/notifications/push-devices").set(auth(asker.token)).send({ token: `dead-${TOKEN(3)}`, platform: "android" }).expect(200);
    const q = (await request(app).post("/api/v1/questions").set(auth(asker.token)).send({ title: "Is there peanut in suya spice?", language: "en" }).expect(201)).body.data;
    await request(app).post(`/api/v1/questions/${q.id}/answers`).set(auth(helper.token)).send({ body: "Yaji usually contains groundnut." }).expect(201);
    await waitFor(() => push.calls.length > 0);
    await waitFor(() => false);
    expect(await PushDevice.countDocuments({ user: asker.id })).toBe(0);

    await request(app).put("/api/v1/notifications/push-devices").set(auth(asker.token)).send({ token: TOKEN(4), platform: "android" }).expect(200);
    await request(app).put("/api/v1/notifications/preferences").set(auth(asker.token)).send({ question_answered: false }).expect(200);
    await request(app).post(`/api/v1/questions/${q.id}/answers`).set(auth(helper.token)).send({ body: "Ask the seller to be sure." }).expect(201);
    await waitFor(() => false);
    expect(push.calls).toHaveLength(1);
  });

  it("push text carries only the post or announcement title", () => {
    expect(renderPush({ type: "announcement", text: "Site update", data: { body: "New dishes added", link: "/dishes" } })).toEqual({
      title: "Site update",
      body: "New dishes added",
      data: { type: "announcement", questionId: null, link: "/dishes" },
    });
  });
});

describe("FCM sender", () => {
  const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const pem = privateKey.export({ type: "pkcs8", format: "pem" });
  const cfg = { enabled: true, projectId: "demo-project", clientEmail: "push@demo-project.iam.gserviceaccount.com", privateKey: pem };

  it("signs a service-account JWT, caches the access token, and reports unregistered tokens", async () => {
    const requests = [];
    const fetchImpl = vi.fn(async (url, init) => {
      requests.push({ url, init });
      if (url.startsWith("https://oauth2.googleapis.com/token")) return Response.json({ access_token: "ya29.test", expires_in: 3600 });
      const { message } = JSON.parse(init.body);
      if (message.token === "gone") return Response.json({ error: { code: 404, message: "Requested entity was not found.", details: [{ errorCode: "UNREGISTERED" }] } }, { status: 404 });
      return Response.json({ name: "projects/demo-project/messages/1" });
    });
    const sender = createPushSender(cfg, null, { fetchImpl });
    const r1 = await sender.send(["ok-1", "gone"], { title: "T", body: "B", data: { type: "question_answered", questionId: null, n: 3 } });
    const r2 = await sender.send(["ok-2"], { title: "T", body: "B" });
    expect(r1).toEqual({ sent: 1, invalidTokens: ["gone"] });
    expect(r2.sent).toBe(1);
    const authCalls = requests.filter((r) => r.url.startsWith("https://oauth2"));
    expect(authCalls).toHaveLength(1);
    const assertion = new URLSearchParams(authCalls[0].init.body.toString()).get("assertion");
    const [h, p, sig] = assertion.split(".");
    expect(createVerify("RSA-SHA256").update(`${h}.${p}`).verify(publicKey, Buffer.from(sig, "base64url"))).toBe(true);
    expect(JSON.parse(Buffer.from(p, "base64url"))).toMatchObject({ iss: cfg.clientEmail, scope: "https://www.googleapis.com/auth/firebase.messaging" });
    const send = requests.find((r) => r.url.includes("/messages:send"));
    expect(send.url).toBe("https://fcm.googleapis.com/v1/projects/demo-project/messages:send");
    expect(send.init.headers.authorization).toBe("Bearer ya29.test");
    expect(JSON.parse(send.init.body).message.data).toEqual({ type: "question_answered", n: "3" });
  });

  it("is inert when not configured and never throws when FCM is down", async () => {
    expect(createPushSender({ enabled: false }).configured).toBe(false);
    const sender = createPushSender(cfg, null, { fetchImpl: async () => { throw new Error("network down"); } });
    await expect(sender.send(["a"], { title: "T", body: "B" })).resolves.toEqual({ sent: 0, invalidTokens: [] });
  });

  it("config requires all three FCM variables together", () => {
    const base = { ...process.env, ...Object.fromEntries(Object.entries(testConfig()).filter(([k, v]) => /^[A-Z_]+$/.test(k) && typeof v !== "object").map(([k, v]) => [k, String(v)])) };
    expect(() => loadConfig({ ...base, FCM_PROJECT_ID: "p" })).toThrow(/must be set together/);
    const ok = loadConfig({ ...base, FCM_PROJECT_ID: "p", FCM_CLIENT_EMAIL: "a@b.c", FCM_PRIVATE_KEY: "-----BEGIN PRIVATE KEY-----\\nabc\\n-----END PRIVATE KEY-----" });
    expect(ok.push.enabled).toBe(true);
    expect(ok.push.privateKey).toContain("\nabc\n");
  });
});

describe("offline pack", () => {
  it("returns published dishes, ingredients, allergens and the language hub in one response, with an ETag", async () => {
    const app = buildApp();
    const draft = await Dish.findOne({ status: "published" }).lean();
    await Dish.updateOne({ _id: draft._id }, { status: "draft" });
    const res = await request(app).get("/api/v1/offline/pack").expect(200);
    const pack = res.body.data;
    expect(pack.dishes.length).toBe(await Dish.countDocuments({ status: "published" }));
    expect(pack.dishes.map((d) => d.slug)).not.toContain(draft.slug);
    const detail = (await request(app).get(`/api/v1/dishes/${pack.dishes[0].slug}`).expect(200)).body.data;
    expect(pack.dishes[0]).toEqual(detail);
    expect(pack.ingredients.length).toBeGreaterThan(0);
    expect(pack.allergens.map((a) => a.slug)).toContain("peanut");
    expect(pack.languages.every((l) => l.flags.hub)).toBe(true);
    expect(pack.languageDetails[0].phrases.length).toBeGreaterThan(0);
    expect(pack.notice).toMatch(/confirm with the cook/);
    await request(app).get("/api/v1/offline/pack").set("If-None-Match", res.headers.etag).expect(304);
  });
});
