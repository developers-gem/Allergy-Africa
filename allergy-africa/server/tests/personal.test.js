import request from "supertest";
import { describe, expect, it } from "vitest";
import { createLogger } from "../src/lib/logger.js";
import { createAiGateway } from "../src/modules/ai/ai.gateway.js";
import { AiAnalysis } from "../src/modules/ai/ai.model.js";
import { AuditLog } from "../src/modules/audit/audit.model.js";
import { Dish } from "../src/modules/dishes/dish.model.js";
import { Ingredient } from "../src/modules/ingredients/ingredient.model.js";
import { AllergyProfile } from "../src/modules/personal/allergyProfile.model.js";
import { compareAnalysis } from "../src/modules/personal/personal.match.js";
import { auth, buildApp, registerUser, testConfig, useTestDatabase } from "./helpers.js";

useTestDatabase();
const app = buildApp();
const P = "/api/v1/users/me/allergy-profile";
const S = "/api/v1/users/me/saved";

const profile = (token, body, status = 200) => request(app).put(P).set(auth(token)).send(body).expect(status);

describe("allergy profile", () => {
  it("is private to the member, keeps health details only with consent, and stays in step with the allergen list", async () => {
    const member = await registerUser(app);
    await request(app).get(P).expect(401);

    // Allergens alone need no consent.
    let res = await profile(member.token, { entries: [{ allergen: "peanut" }, { allergen: "shellfish" }] });
    expect(res.headers["cache-control"]).toBe("no-store");
    expect(res.body.data.entries.map((e) => [e.allergen, e.severity])).toEqual([["peanut", "not_specified"], ["shellfish", "not_specified"]]);
    expect(res.body.data.healthDetailsConsent).toBe(false);
    expect((await request(app).get("/api/v1/users/me").set(auth(member.token))).body.data.user.allergenProfile).toEqual(["peanut", "shellfish"]);

    // Severity is a health detail: refused without consent.
    res = await profile(member.token, { entries: [{ allergen: "peanut", severity: "severe" }] }, 422);
    expect(res.body.error.code).toBe("CONSENT_REQUIRED");
    res = await profile(member.token, {
      entries: [{ allergen: "peanut", severity: "severe", reactionNotes: "Throat swelling as a child" }, { allergen: "shellfish", severity: "mild" }],
      emergencyNotes: "Auto-injector in my bag",
      carriesAdrenaline: true,
      healthDetailsConsent: true,
    });
    expect(res.body.data).toMatchObject({ healthDetailsConsent: true, carriesAdrenaline: true, emergencyNotes: "Auto-injector in my bag" });
    expect(res.body.data.entries[0]).toMatchObject({ allergen: "peanut", name: "Peanut", severity: "severe", reactionNotes: "Throat swelling as a child" });

    // Later edits keep consent; unknown and duplicate allergens and links are rejected.
    await profile(member.token, { entries: [{ allergen: "peanut", severity: "moderate" }] });
    await profile(member.token, { entries: [{ allergen: "kryptonite" }] }, 400);
    await profile(member.token, { entries: [{ allergen: "peanut" }, { allergen: "peanut" }] }, 400);
    await profile(member.token, { entries: [], emergencyNotes: "see https://example.com" }, 400);

    // Editing the plain list through PATCH /users/me keeps details for allergens still listed.
    await profile(member.token, { entries: [{ allergen: "peanut", severity: "severe" }, { allergen: "fish", severity: "mild" }] });
    await request(app).patch("/api/v1/users/me").set(auth(member.token)).send({ allergenProfile: ["peanut", "egg"] }).expect(200);
    res = await request(app).get(P).set(auth(member.token)).expect(200);
    expect(res.body.data.entries.map((e) => [e.allergen, e.severity])).toEqual([["peanut", "severe"], ["egg", "not_specified"]]);

    // Withdrawing consent removes the health details and keeps the allergens.
    res = await profile(member.token, { entries: [{ allergen: "peanut", severity: "severe" }, { allergen: "egg" }], emergencyNotes: "x", healthDetailsConsent: false });
    expect(res.body.data).toMatchObject({ healthDetailsConsent: false, emergencyNotes: "", carriesAdrenaline: null });
    expect(res.body.data.entries.map((e) => e.severity)).toEqual(["not_specified", "not_specified"]);
    expect(await AuditLog.exists({ action: "user.health_details_withdrawn", target: member.id })).toBeTruthy();

    // Another member sees only their own (empty) profile; the community profile shows none of it.
    const other = await registerUser(app);
    expect((await request(app).get(P).set(auth(other.token))).body.data.entries).toEqual([]);
    const pub = await request(app).get(`/api/v1/community/users/${member.id}`).expect(200);
    expect(JSON.stringify(pub.body.data)).not.toMatch(/peanut|severity|allergen/i);

    // Delete everything.
    await request(app).delete(P).set(auth(member.token)).expect(204);
    expect(await AllergyProfile.exists({ user: member.id })).toBeNull();
    expect((await request(app).get(P).set(auth(member.token))).body.data.entries).toEqual([]);
    expect((await request(app).get("/api/v1/users/me").set(auth(member.token))).body.data.user.allergenProfile).toEqual([]);
  });

  it("stores country and region with the profile details", async () => {
    const member = await registerUser(app);
    const res = await request(app).patch("/api/v1/users/me").set(auth(member.token)).send({ country: "gh", region: "Greater Accra" }).expect(200);
    expect(res.body.data.user).toMatchObject({ country: "GH", region: "Greater Accra" });
    await request(app).patch("/api/v1/users/me").set(auth(member.token)).send({ country: "ZZ" }).expect(400);
    await request(app).patch("/api/v1/users/me").set(auth(member.token)).send({ country: null, region: "" }).expect(200);
  });
});

describe("profile comparison", () => {
  const entries = [
    { allergen: "shellfish", severity: "severe" },
    { allergen: "fish", severity: "not_specified" },
    { allergen: "peanut", severity: "mild" },
  ];
  it("ranks matches, flags severe reactions, and never calls an unmatched dish safe", () => {
    const result = compareAnalysis(
      [
        { allergen: "fish", name: "Fish", likelihood: "possible", source: "database", reason: "" },
        { allergen: "shellfish", name: "Shellfish", likelihood: "high", source: "user_input", reason: "Crayfish" },
        { allergen: null, name: "Locust bean", likelihood: "unknown" },
      ],
      { entries },
      new Map([["peanut", "Peanut"]]),
    );
    expect(result.level).toBe("high");
    expect(result.matches.map((m) => [m.allergen, m.likelihood, m.severity])).toEqual([["shellfish", "high", "severe"], ["fish", "possible", "not_specified"]]);
    expect(result.notFound).toEqual([{ allergen: "peanut", name: "Peanut" }]);
    expect(result.messages.map((m) => m.text).join(" ")).toMatch(/Very likely contains Shellfish.*May contain Fish.*severe reactions to Shellfish/);
    expect(result.notice).toMatch(/not a diagnosis/);

    const none = compareAnalysis([], { entries });
    expect(none.level).toBe("none_found");
    expect(none.messages[0].text).toMatch(/does not make it safe for you/);
    expect(JSON.stringify(none)).not.toMatch(/\bis safe\b|safe to eat/i);
    expect(compareAnalysis([], { entries: [] })).toBeNull();
  });
});

describe("personalised AI checks", () => {
  const MODEL = "google/gemini-3-flash-preview";
  const answer = {
    summary: "Egusi soup is usually cooked with crayfish.",
    identifiedDish: "Egusi soup",
    detectedIngredients: [{ term: "crayfish", name: "Ground crayfish", basis: "stated", note: "" }],
    allergens: [{ allergen: "shellfish", name: "Shellfish", likelihood: "high", reason: "Crayfish was listed.", source: "user_input", confidence: 0.9, relatedIngredients: ["crayfish"] }],
    uncertainIngredients: [],
    crossContaminationRisks: [],
    ingredientExplanations: [],
    recipeVariations: [],
    possibleSubstitutions: [],
    questionsForVendor: [],
    safetyWarnings: [],
    userReportsSymptoms: false,
  };
  function aiApp() {
    const calls = [];
    const fetchImpl = async (url, init = {}) => {
      if (url.endsWith("/models")) return Response.json({ data: [] });
      calls.push(JSON.parse(init.body));
      return Response.json({ model: MODEL, choices: [{ finish_reason: "stop", message: { content: JSON.stringify(answer) } }], usage: { prompt_tokens: 10, completion_tokens: 10, total_tokens: 20 } });
    };
    const config = testConfig({ AI_PROVIDER: "lovable", AI_GATEWAY_BASE_URL: "https://gateway.test/v1", AI_GATEWAY_API_KEY: "test-key", AI_MODEL: MODEL });
    return { app: buildApp({ config, gateway: createAiGateway(config.ai, { fetchImpl, logger: createLogger("silent") }) }), calls };
  }

  it("compares the result with the saved profile without sending the profile to the model or storing it", async () => {
    const { app: ai, calls } = aiApp();
    const member = await registerUser(ai);
    await request(ai).put(P).set(auth(member.token)).send({ entries: [{ allergen: "shellfish", severity: "severe", reactionNotes: "Hives" }, { allergen: "peanut" }], healthDetailsConsent: true }).expect(200);

    const res = await request(ai).post("/api/v1/ai/analyze").set(auth(member.token)).send({ mode: "dish_name", text: "Egusi soup with crayfish" }).expect(200);
    expect(res.body.data.personal).toMatchObject({ level: "high", matches: [{ allergen: "shellfish", likelihood: "high", severity: "severe" }], notFound: [{ allergen: "peanut", name: "Peanut" }] });
    expect(res.body.data.personal.notice).toMatch(/not a diagnosis/);
    // The system prompt lists every allergen key; the profile itself must not appear anywhere.
    const prompt = JSON.stringify(calls.at(-1));
    expect(prompt).not.toMatch(/Hives|The user avoids/);
    expect(calls.at(-1).messages.find((m) => m.role === "user").content).not.toMatch(/peanut|severe/i);
    const stored = await AiAnalysis.findById(res.body.data.id).lean();
    expect(stored.result.personal).toBeUndefined();
    expect(JSON.stringify(stored)).not.toMatch(/Hives/);

    // Opting out, and guests, get no comparison.
    expect((await request(ai).post("/api/v1/ai/analyze").set(auth(member.token)).send({ mode: "dish_name", text: "Egusi soup", useProfile: false }).expect(200)).body.data.personal).toBeNull();
    expect((await request(ai).post("/api/v1/ai/analyze").send({ mode: "dish_name", text: "Egusi soup" }).expect(200)).body.data.personal).toBeNull();

    // History compares with the profile as it is now, and checks never change the profile.
    await request(ai).put(P).set(auth(member.token)).send({ entries: [{ allergen: "sesame" }] }).expect(200);
    const item = await request(ai).get(`/api/v1/ai/history/${res.body.data.id}`).set(auth(member.token)).expect(200);
    expect(item.body.data.result.personal).toMatchObject({ basis: "current_profile", level: "none_found", notFound: [{ allergen: "sesame" }] });
    expect((await request(ai).get(P).set(auth(member.token))).body.data.entries.map((e) => e.allergen)).toEqual(["sesame"]);

    // History items can be deleted one at a time or all together.
    await request(ai).delete(`/api/v1/ai/history/${res.body.data.id}`).set(auth(member.token)).expect(204);
    await request(ai).delete("/api/v1/ai/history").set(auth(member.token)).expect(200);
    expect(await AiAnalysis.countDocuments({ user: member.id })).toBe(0);
  });
});

describe("saved dishes, ingredients and favourite vendors", () => {
  it("saves public items only, lists them with profile matches, and keeps unavailable ones removable", async () => {
    const member = await registerUser(app);
    await profile(member.token, { entries: [{ allergen: "shellfish" }] });
    const egusi = await Dish.findOne({ name: "Egusi Soup" }).lean();
    const crayfish = await Ingredient.findOne({ slug: "ground-crayfish" }).lean();

    await request(app).put(`${S}/dish/${egusi._id}`).expect(401);
    await request(app).put(`${S}/dish/${egusi._id}`).set(auth(member.token)).expect(200);
    await request(app).put(`${S}/dish/${egusi._id}`).set(auth(member.token)).expect(200); // idempotent
    await request(app).put(`${S}/ingredient/${crayfish._id}`).set(auth(member.token)).expect(200);
    await request(app).put(`${S}/vendor/${egusi._id}`).set(auth(member.token)).expect(404); // not a vendor
    await request(app).put(`${S}/recipe/${egusi._id}`).set(auth(member.token)).expect(400);

    let res = await request(app).get(S).query({ type: "dish" }).set(auth(member.token)).expect(200);
    expect(res.body.meta.total).toBe(1);
    expect(res.body.data[0]).toMatchObject({ id: String(egusi._id), available: true, item: { slug: egusi.slug } });
    expect(res.body.data[0].profileMatches.map((m) => m.slug)).toContain("shellfish");
    res = await request(app).get(S).query({ type: "ingredient" }).set(auth(member.token)).expect(200);
    expect(res.body.data[0].profileMatches.map((m) => m.slug)).toEqual(["shellfish"]);
    expect((await request(app).get(`${S}/ids`).query({ type: "dish" }).set(auth(member.token))).body.data).toEqual([String(egusi._id)]);

    // Another member's saves are separate.
    const other = await registerUser(app);
    expect((await request(app).get(S).query({ type: "dish" }).set(auth(other.token))).body.meta.total).toBe(0);

    // An unpublished dish stays in the list as unavailable and can be removed.
    await Dish.updateOne({ _id: egusi._id }, { status: "draft" });
    res = await request(app).get(S).query({ type: "dish" }).set(auth(member.token)).expect(200);
    expect(res.body.data[0]).toMatchObject({ available: false, item: null });
    await request(app).delete(`${S}/dish/${egusi._id}`).set(auth(member.token)).expect(200);
    await Dish.updateOne({ _id: egusi._id }, { status: "published" });
    expect((await request(app).get(S).query({ type: "dish" }).set(auth(member.token))).body.meta.total).toBe(0);
  });

  it("saves approved vendors as favourites, with the profile's allergens summarised", async () => {
    const D = "/api/v1/vendor-dashboard/vendors";
    const owner = await registerUser(app);
    const staff = await registerUser(app, { role: "moderator" });
    const { id } = (await request(app).post(D).set(auth(owner.token)).send({ name: "Favourite Buka", type: "restaurant", city: "Lagos", country: "NG" }).expect(201)).body.data;
    const member = await registerUser(app);
    await request(app).put(`${S}/vendor/${id}`).set(auth(member.token)).expect(404); // drafts can't be saved

    const current = async () => (await request(app).get(`${D}/${id}`).set(auth(owner.token)).expect(200)).body.data;
    let { version } = await current();
    await request(app)
      .patch(`${D}/${id}`)
      .set(auth(owner.token))
      .send({ version, description: "Lunchtime soups and swallows, cooked fresh every morning in Yaba.", contact: { phone: "+234 800 000 0000" } })
      .expect(200);
    await request(app).post(`${D}/${id}/dishes`).set(auth(owner.token)).send({ name: "Pepper soup", allergenDeclaration: "declared", allergens: [{ slug: "fish" }] }).expect(201);
    await request(app).post(`${D}/${id}/submit`).set(auth(owner.token)).send({ acceptTerms: true }).expect(200);
    ({ version } = await current());
    await request(app).post(`/api/v1/admin/vendors/${id}/listing`).set(auth(staff.token)).send({ action: "approve", version }).expect(200);

    await profile(member.token, { entries: [{ allergen: "fish" }] });
    await request(app).put(`${S}/vendor/${id}`).set(auth(member.token)).expect(200);
    const res = await request(app).get(S).query({ type: "vendor" }).set(auth(member.token)).expect(200);
    expect(res.body.data[0].item).toMatchObject({ name: "Favourite Buka", avoidSummary: { declared_contains: 1 } });
  });
});

describe("dashboard summary", () => {
  it("counts only the member's own data", async () => {
    const member = await registerUser(app);
    const egusi = await Dish.findOne({ name: "Egusi Soup" }).lean();
    await request(app).put(`${S}/dish/${egusi._id}`).set(auth(member.token)).expect(200);
    await request(app).post("/api/v1/questions").set(auth(member.token)).send({ title: "Is there crayfish in ofe akwu?", body: "", category: "dish", language: "en" }).expect(201);
    await request(app).patch("/api/v1/users/me").set(auth(member.token)).send({ country: "NG", region: "Lagos" }).expect(200);
    const res = await request(app).get("/api/v1/users/me/dashboard").set(auth(member.token)).expect(200);
    expect(res.body.data).toMatchObject({
      saved: { dish: 1, ingredient: 0, vendor: 0 },
      aiChecks: 0,
      community: { questions: 1, answers: 0, savedDiscussions: 0 },
      profile: { allergens: 0, country: { code: "NG" }, region: "Lagos" },
    });
    expect(res.body.data.recentQuestions[0].title).toBe("Is there crayfish in ofe akwu?");
    await request(app).get("/api/v1/users/me/dashboard").expect(401);
  });
});

describe("administrator access to personal data", () => {
  it("needs user:manage, a lower-ranked member and a reason, and every view is audited", async () => {
    const member = await registerUser(app);
    await profile(member.token, { entries: [{ allergen: "peanut", severity: "severe" }], healthDetailsConsent: true });
    const admin = await registerUser(app, { role: "admin" });
    const moderator = await registerUser(app, { role: "moderator" });
    const url = `/api/v1/admin/users/${member.id}/personal-data`;

    await request(app).post(url).set(auth(moderator.token)).send({ reason: "Support ticket 42" }).expect(403);
    await request(app).post(url).set(auth(member.token)).send({ reason: "Support ticket 42" }).expect(403);
    await request(app).post(url).set(auth(admin.token)).send({}).expect(400);
    const res = await request(app).post(url).set(auth(admin.token)).send({ reason: "Support ticket 42" }).expect(200);
    expect(res.headers["cache-control"]).toBe("no-store");
    expect(res.body.data.allergyProfile.entries[0]).toMatchObject({ allergen: "peanut", severity: "severe" });
    expect(await AuditLog.findOne({ action: "admin.personal_data_viewed", target: member.id }).lean()).toMatchObject({ details: { reason: "Support ticket 42" } });

    // Admins can't open another admin's data; the list view never includes it.
    const otherAdmin = await registerUser(app, { role: "admin" });
    await request(app).post(`/api/v1/admin/users/${otherAdmin.id}/personal-data`).set(auth(admin.token)).send({ reason: "Support ticket 42" }).expect(403);
    const list = await request(app).get("/api/v1/admin/users").query({ q: member.email }).set(auth(admin.token)).expect(200);
    expect(JSON.stringify(list.body.data)).not.toMatch(/peanut|severe/);
  });
});
