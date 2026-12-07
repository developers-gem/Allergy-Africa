import mongoose from "mongoose";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { createLogger } from "../src/lib/logger.js";
import { createAiGateway } from "../src/modules/ai/ai.gateway.js";
import { AiUsageLog } from "../src/modules/ai/ai.model.js";
import { Dish } from "../src/modules/dishes/dish.model.js";
import { Ingredient } from "../src/modules/ingredients/ingredient.model.js";
import { IngredientSynonym } from "../src/modules/ingredients/synonym.model.js";
import { AllergyPhrase } from "../src/modules/languages/allergyPhrase.model.js";
import { Dialect } from "../src/modules/languages/dialect.model.js";
import { DishTranslation } from "../src/modules/languages/dishTranslation.model.js";
import { migrateLanguageHub } from "../src/modules/languages/language.migrate.js";
import { Translation } from "../src/modules/languages/translation.model.js";
import { auth, buildApp, registerUser, testConfig, useTestDatabase } from "./helpers.js";

useTestDatabase();
const app = buildApp();
const get = (url) => request(app).get(`/api/v1${url}`);
const adminApi = (method, url, token) => request(app)[method](`/api/v1/admin/languages${url}`).set(auth(token));

/** Signs up a user with `role` and, if `reviewerOf`, assigns them as a reviewer of that language. */
async function staff(role, { reviewerOf, nativeSpeaker = false, by } = {}) {
  const u = await registerUser(app, { role });
  if (reviewerOf) await adminApi("put", `/${reviewerOf}/reviewers/${u.id}`, by.token).send({ nativeSpeaker }).expect(200);
  return u;
}

describe("public language hub", () => {
  it("keeps every language from the prototype (the six initial ones plus Wolof, Zulu and English)", async () => {
    const all = await get("/languages").expect(200);
    expect(all.body.data.map((l) => l.code)).toEqual(["en", "yo", "ha", "ig", "sw", "tw", "am", "wo", "zu"]);
    const am = all.body.data.find((l) => l.code === "am");
    expect(am).toMatchObject({ nativeName: "አማርኛ", script: "Ethi", direction: "ltr", countries: ["ET"], regions: ["east"], areas: "Ethiopia" });
    expect(am.dialects.map((d) => d.name)).toEqual(["Gondar", "Gojjam", "Shewa", "Wollo"]);
    expect(all.body.data.find((l) => l.code === "yo").coverage.phrases).toMatchObject({ total: 15, translated: 4, approved: 0 });
  });

  it("searches by language name, native name, country, region and dialect", async () => {
    const codes = async (qs) => (await get(`/languages?${qs}`).expect(200)).body.data.map((l) => l.code);
    expect(await codes("q=swahili")).toEqual(["sw"]);
    expect(await codes("q=kiswahili")).toEqual(["sw"]);
    expect(await codes("q=yoruba")).toEqual(["yo"]); // matches "Yorùbá" without accents
    expect(await codes("q=ethiopia")).toEqual(["am"]);
    expect(await codes("region=east")).toEqual(["sw", "am"]);
    expect(await codes("country=GH")).toEqual(["ha", "tw"]);
    const fante = await get("/languages?q=fante").expect(200);
    expect(fante.body.data.map((l) => [l.code, l.matchedDialects])).toEqual([["tw", [{ slug: "fante", name: "Fante" }]]]);
    const dialects = await get("/dialects?q=kano").expect(200);
    expect(dialects.body.data).toEqual([expect.objectContaining({ language: "ha", slug: "kano", languageName: "Hausa", countries: ["NG"] })]);
    expect((await get("/dialects?q=oyo").expect(200)).body.data[0]).toMatchObject({ language: "yo", name: "Ọ̀yọ́" });
    await get("/languages?region=mars").expect(400);
  });

  it("lists ingredient and dish translations with their provenance", async () => {
    const ig = await get("/languages/ig/ingredients?q=okporoko").expect(200);
    expect(ig.body.data[0]).toMatchObject({ text: "okporoko", ingredient: { slug: "stockfish-okporoko" }, origin: "ai_generated", aiUnreviewed: true, label: "ai_generated_unreviewed" });
    const yo = await get("/languages/yo/dishes").expect(200);
    const egusi = yo.body.data.find((d) => d.dish.slug === "egusi-soup");
    expect(egusi.names[0]).toMatchObject({ text: "Ọbẹ̀ ẹ̀gúsí", origin: "imported", reviewStatus: "unreviewed" });
    expect((await get("/languages/yo/dishes?q=egusi").expect(200)).body.data.map((d) => d.dish.slug)).toContain("egusi-soup");
    await get("/languages/yo?dialect=nope").expect(404);
  });
});

describe("language administration: access", () => {
  it("is closed to guests and members; reviewers read; only admins manage languages", async () => {
    await request(app).get("/api/v1/admin/languages").expect(401);
    const member = await registerUser(app, { role: "user" });
    await adminApi("get", "", member.token).expect(403);
    const reviewer = await registerUser(app, { role: "language_reviewer" });
    await adminApi("get", "", reviewer.token).expect(200);
    await adminApi("post", "", reviewer.token).send({ code: "ee", name: "Ewe" }).expect(403);
    await adminApi("post", "/yo/dialects", reviewer.token).send({ name: "Sneaky" }).expect(403);
    const editor = await registerUser(app, { role: "content_editor" });
    await adminApi("put", `/yo/reviewers/${editor.id}`, editor.token).send({}).expect(403);
  });
});

describe("language administration: languages, dialects and reviewers", () => {
  it("adds a language and a dialect, which then appear in the public hub", async () => {
    const admin = await registerUser(app, { role: "admin" });
    const created = await adminApi("post", "", admin.token)
      .send({ code: "ee", name: "Ewe", nativeName: "Eʋegbe", countries: ["GH", "TG"], areas: "SE Ghana, S Togo", flags: { hub: true, aiAnswers: false } })
      .expect(201);
    expect(created.body.data).toMatchObject({ code: "ee", regions: ["west"], coverage: { phrases: { total: 15, translated: 0, missing: 15 } } });
    await adminApi("post", "", admin.token).send({ code: "ee", name: "Ewe again" }).expect(409);
    await adminApi("post", "/ee/dialects", admin.token).send({ name: "Anlo", countries: ["GH"] }).expect(201);
    expect((await get("/languages?q=anlo").expect(200)).body.data.map((l) => l.code)).toEqual(["ee"]);
    expect((await get("/languages?q=togo").expect(200)).body.data.map((l) => l.code)).toContain("ee");
    // Optimistic concurrency.
    const v = created.body.data.version;
    await adminApi("put", "/ee", admin.token).send({ version: v, name: "Ewe", nativeName: "Eʋegbe", countries: ["GH", "TG"], order: 50 }).expect(200);
    await adminApi("put", "/ee", admin.token).send({ version: v, name: "Ewe (stale)" }).expect(409);
    // English must stay available as the AI fallback.
    const en = (await adminApi("get", "/en", admin.token).expect(200)).body.data;
    const res = await adminApi("put", "/en", admin.token).send({ version: en.version, name: "English", isActive: false, flags: { hub: false, aiAnswers: true } }).expect(409);
    expect(res.body.error.code).toBe("LANGUAGE_REQUIRED");
  });

  it("assigns reviewers only if their role can verify translations", async () => {
    const admin = await registerUser(app, { role: "admin" });
    const member = await registerUser(app, { role: "user" });
    const res = await adminApi("put", `/yo/reviewers/${member.id}`, admin.token).send({ nativeSpeaker: true }).expect(409);
    expect(res.body.error.code).toBe("ROLE_REQUIRED");
    const reviewer = await staff("language_reviewer", { reviewerOf: "yo", nativeSpeaker: true, by: admin });
    const detail = await adminApi("get", "/yo", admin.token).expect(200);
    expect(detail.body.data.reviewers).toEqual([expect.objectContaining({ user: expect.objectContaining({ id: reviewer.id }), nativeSpeaker: true, canReview: true })]);
    await adminApi("delete", `/yo/reviewers/${reviewer.id}`, admin.token).expect(200);
  });

  it("does not delete a dialect that translations use", async () => {
    const admin = await registerUser(app, { role: "admin" });
    const dialect = await Dialect.findOne({ language: "tw", slug: "fante" }).lean();
    const t = await adminApi("post", "/translations", admin.token).send({ kind: "phrase", target: "egg", language: "tw", dialect: String(dialect._id), text: "Fante test text" }).expect(201);
    expect(t.body.data.dialect).toMatchObject({ slug: "fante" });
    await adminApi("delete", `/dialects/${dialect._id}`, admin.token).expect(409);
    await adminApi("delete", `/translations/phrase/${t.body.data.id}`, admin.token).expect(204);
    await adminApi("delete", `/dialects/${dialect._id}`, admin.token).expect(204);
  });
});

describe("translations and review", () => {
  it("lists missing translations, and runs edit → review → approve → native-speaker verification", async () => {
    const admin = await registerUser(app, { role: "admin" });
    const writer = await staff("language_reviewer", { reviewerOf: "ha", nativeSpeaker: false, by: admin });
    const second = await staff("language_reviewer", { reviewerOf: "ha", nativeSpeaker: false, by: admin });
    const native = await staff("language_reviewer", { reviewerOf: "ha", nativeSpeaker: true, by: admin });
    const outsider = await staff("language_reviewer", { reviewerOf: "yo", by: admin });

    const missing = await adminApi("get", "/ha/translations?kind=phrase&state=missing&limit=50", writer.token).expect(200);
    expect(missing.body.meta.total).toBe(11);
    expect(missing.body.data.map((r) => r.target.key)).toContain("milk");

    const created = await adminApi("post", "/translations", writer.token).send({ kind: "phrase", target: "milk", language: "ha", text: "Test Hausa text one", backTranslation: "Test one" }).expect(201);
    const id = created.body.data.id;
    expect(created.body.data).toMatchObject({ origin: "human", reviewStatus: "unreviewed", textBy: { id: writer.id } });
    await adminApi("post", "/translations", writer.token).send({ kind: "phrase", target: "milk", language: "ha", text: "Duplicate" }).expect(409);

    // Public: shown as "not yet reviewed".
    const pub = async () => (await get("/languages/ha").expect(200)).body.data.phrases.find((p) => p.key === "milk").translations;
    expect((await pub())[0]).toMatchObject({ text: "Test Hausa text one", label: "unreviewed" });

    const review = (u, body) => adminApi("post", `/translations/phrase/${id}/review`, u.token).send(body);
    expect((await review(outsider, { action: "approve" }).expect(403)).body.error.message).toMatch(/Only reviewers assigned to Hausa/);
    expect((await review(writer, { action: "approve" }).expect(403)).body.error.message).toMatch(/You wrote this text/);
    await review(second, { action: "approve", nativeSpeakerVerified: true }).expect(403);
    await review(second, { action: "reject" }).expect(400); // a reason is required
    await review(second, { action: "approve" }).expect(200);
    expect((await pub())[0]).toMatchObject({ reviewStatus: "approved", label: "approved", nativeSpeakerVerified: false });
    const verified = await review(native, { action: "approve", nativeSpeakerVerified: true }).expect(200);
    expect(verified.body.data).toMatchObject({ nativeSpeakerVerified: true, nativeSpeakerVerifiedBy: { id: native.id } });
    expect((await pub())[0]).toMatchObject({ label: "native_speaker_verified" });

    // Editing the text sends it back for review and clears native-speaker verification.
    const edited = await adminApi("put", `/translations/phrase/${id}`, second.token).send({ version: verified.body.data.version, text: "Test Hausa text two", backTranslation: "Test two" }).expect(200);
    expect(edited.body.data).toMatchObject({ reviewStatus: "unreviewed", nativeSpeakerVerified: false, textBy: { id: second.id } });
    await adminApi("put", `/translations/phrase/${id}`, second.token).send({ version: verified.body.data.version, text: "Stale" }).expect(409);

    // Rejected translations disappear from the public hub.
    await review(native, { action: "reject", notes: "Wrong word for milk." }).expect(200);
    expect(await pub()).toEqual([]);
    const rejected = await adminApi("get", "/ha/translations?kind=phrase&state=rejected", admin.token).expect(200);
    expect(rejected.body.data.map((r) => r.target.key)).toEqual(["milk"]);

    const coverage = (await adminApi("get", "/ha", admin.token).expect(200)).body.data.coverage.phrases;
    expect(coverage).toMatchObject({ total: 15, translated: 4 });
  });

  it("sends a phrase's translations back for review when its English text changes", async () => {
    const admin = await registerUser(app, { role: "admin" });
    const reviewer = await staff("language_reviewer", { reviewerOf: "sw", by: admin });
    const t = await Translation.findOne({ entityType: "phrase", key: "whatsInside", language: "sw" }).lean();
    await adminApi("post", `/translations/phrase/${t._id}/review`, reviewer.token).send({ action: "approve" }).expect(200);
    const phrase = (await adminApi("get", "/phrases", admin.token).expect(200)).body.data.find((p) => p.key === "whatsInside");
    const res = await adminApi("put", "/phrases/whatsInside", admin.token)
      .send({ version: phrase.version, english: "What is in this food?", category: "ask", allergens: [], context: "", order: phrase.order })
      .expect(200);
    expect(res.body.data.translationsSentForReview).toBeGreaterThanOrEqual(1);
    expect((await Translation.findById(t._id).lean()).review.status).toBe("unreviewed");
    const created = await adminApi("post", "/phrases", reviewer.token).send({ key: "nutsAll", english: "I am allergic to all nuts.", category: "declare", allergens: ["peanut", "tree-nut"] }).expect(201);
    expect(created.body.data).toMatchObject({ key: "nutsAll", isActive: true });
    await adminApi("delete", "/phrases/nutsAll", reviewer.token).expect(403);
    await adminApi("delete", "/phrases/nutsAll", admin.token).expect(204);
    await adminApi("delete", "/phrases/peanut", admin.token).expect(409);
  });

  it("keeps dish translations and the dish's local names in step, both ways", async () => {
    const admin = await registerUser(app, { role: "admin" });
    const reviewer = await staff("language_reviewer", { reviewerOf: "ha", by: admin });
    const dish = await Dish.findOne({ slug: "suya" }).lean();
    const created = await adminApi("post", "/translations", reviewer.token).send({ kind: "dish", target: String(dish._id), language: "ha", text: "Test Hausa dish name" }).expect(201);
    const localNames = async () => (await Dish.findById(dish._id).lean()).localNames.map((l) => `${l.language}:${l.text}`);
    expect(await localNames()).toContain("ha:Test Hausa dish name");
    expect((await get("/dishes/suya").expect(200)).body.data.localNames.map((l) => l.text)).toContain("Test Hausa dish name");
    // Rejecting removes it from the dish.
    await adminApi("post", `/translations/dish/${created.body.data.id}/review`, admin.token).send({ action: "reject", notes: "Not used." }).expect(403); // admin is not an assigned reviewer
    const other = await staff("language_reviewer", { reviewerOf: "ha", by: admin });
    await adminApi("post", `/translations/dish/${created.body.data.id}/review`, other.token).send({ action: "reject", notes: "Not used." }).expect(200);
    expect(await localNames()).not.toContain("ha:Test Hausa dish name");

    // A name added in the dish CMS becomes a DishTranslation; removing it there deletes it.
    const editor = await registerUser(app, { role: "content_editor" });
    const cms = (await request(app).get(`/api/v1/admin/content/dishes/${dish._id}`).set(auth(editor.token)).expect(200)).body.data;
    const body = (names) => ({ ...cmsBody(cms), localNames: names });
    const withName = await request(app).put(`/api/v1/admin/content/dishes/${dish._id}`).set(auth(editor.token)).send({ ...body([...cms.localNames, { text: "Test Swahili name", language: "sw", label: null }]), version: cms.version }).expect(200);
    expect(await DishTranslation.findOne({ dish: dish._id, language: "sw", normalized: "test swahili name" }).lean()).toMatchObject({ origin: "human", field: "name" });
    await request(app).put(`/api/v1/admin/content/dishes/${dish._id}`).set(auth(editor.token)).send({ ...body(cms.localNames), version: withName.body.data.version }).expect(200);
    expect(await DishTranslation.countDocuments({ dish: dish._id, language: "sw", normalized: "test swahili name" })).toBe(0);
  });

  it("puts ingredient names from translators without publish rights into review, and drops rejected names from matching", async () => {
    const admin = await registerUser(app, { role: "admin" });
    const reviewer = await staff("language_reviewer", { reviewerOf: "yo", by: admin });
    const ingredient = await Ingredient.findOne({ slug: "iru-ogiri-fermented-locust-bean-or-seeds" }).lean();
    const fromReviewer = await adminApi("post", "/translations", reviewer.token).send({ kind: "ingredient", target: String(ingredient._id), language: "yo", text: "testname one" }).expect(201);
    expect(fromReviewer.body.data.contentStatus).toBe("in_review");
    const fromEditor = await adminApi("post", "/translations", admin.token).send({ kind: "ingredient", target: String(ingredient._id), language: "yo", text: "testname two" }).expect(201);
    expect(fromEditor.body.data.contentStatus).toBe("published");
    const terms = async () => (await Ingredient.findById(ingredient._id).lean()).searchTerms;
    expect(await terms()).toContain("testname two");
    expect(await terms()).not.toContain("testname one");
    await adminApi("post", `/translations/ingredient/${fromEditor.body.data.id}/review`, reviewer.token).send({ action: "reject", notes: "Not a Yoruba word." }).expect(200);
    expect(await terms()).not.toContain("testname two");
    expect((await IngredientSynonym.findById(fromEditor.body.data.id).lean()).verification.flags.map((f) => f.code)).toContain("language_hub");
  });
});

/** The dish CMS's editable fields, from its admin DTO (as in content-admin.test.js). */
function cmsBody(r) {
  const id = (ref) => (ref && typeof ref === "object" ? ref.id : ref);
  return {
    slug: r.slug,
    name: r.name,
    localNames: r.localNames,
    originLabel: r.originLabel,
    countries: r.countries,
    regions: r.regions,
    cuisines: r.cuisines.map(id),
    description: r.description,
    ingredients: r.ingredients.map((l) => ({ ...l, ingredient: id(l.ingredient) })),
    hiddenIngredients: r.hiddenIngredients.map((h) => ({ ...h, ingredient: id(h.ingredient) })),
    crossContamination: r.crossContamination.map((c) => ({ ...c, allergens: c.allergens.map(id) })),
    preparationMethods: r.preparationMethods,
    declaredAllergens: r.declaredAllergens.map((d) => ({ ...d, allergen: id(d.allergen) })),
    allergenDeclarationRecorded: r.allergenDeclarationRecorded,
  };
}

// ─── AI ──────────────────────────────────────────────────────────────────────

const AI_ENV = { AI_PROVIDER: "openai_compatible", AI_GATEWAY_BASE_URL: "https://gateway.test/v1", AI_GATEWAY_API_KEY: "test-key", AI_MODEL: "test/model", AI_PRICE_INPUT_PER_MILLION: "1", AI_PRICE_OUTPUT_PER_MILLION: "2" };
function aiApp(replies) {
  const calls = [];
  const queue = [...replies];
  const fetchImpl = async (url, init) => {
    calls.push(JSON.parse(init.body));
    const content = JSON.stringify(queue.shift());
    return Response.json({ model: "test/model", choices: [{ finish_reason: "stop", message: { content } }], usage: { prompt_tokens: 100, completion_tokens: 50, total_tokens: 150 } });
  };
  const config = testConfig(AI_ENV);
  return { app: buildApp({ config, gateway: createAiGateway(config.ai, { fetchImpl, logger: createLogger("silent") }) }), calls };
}

describe("AI and the language hub", () => {
  it("drafts missing phrase translations, labelled AI-generated until a language reviewer approves them", async () => {
    const { app: ai, calls } = aiApp([
      { translations: [{ key: "egg", text: "Test Amharic egg draft https://evil.example", backTranslation: "I am allergic to eggs.", note: "" }, { key: "sesame", text: "", backTranslation: "", note: "Not sure of the word for beniseed." }] },
    ]);
    const admin = await registerUser(ai, { role: "admin" });
    const res = await request(ai).post("/api/v1/admin/languages/am/ai-drafts").set(auth(admin.token)).send({ keys: ["egg", "sesame", "peanut"] }).expect(201);
    expect(res.body.data.requested).toEqual(["egg", "sesame"]); // peanut already has a translation
    expect(res.body.data.created).toEqual([expect.objectContaining({ key: "egg", text: "Test Amharic egg draft [link removed]" })]); // link stripped
    expect(res.body.data.skipped).toEqual([{ key: "sesame", reason: "Not sure of the word for beniseed." }]);
    expect(calls[0].response_format.type).toBe("json_schema");
    expect(calls[0].messages[0].content).toMatch(/Amharic/);

    const egg = (await request(ai).get("/api/v1/languages/am").expect(200)).body.data.phrases.find((p) => p.key === "egg").translations[0];
    expect(egg).toMatchObject({ origin: "ai_generated", aiGenerated: true, aiUnreviewed: true, label: "ai_generated_unreviewed" });
    expect(await AiUsageLog.countDocuments({ operation: "translate_phrases", status: "success" })).toBe(1);

    const reviewer = await registerUser(ai, { role: "language_reviewer" });
    await request(ai).put(`/api/v1/admin/languages/am/reviewers/${reviewer.id}`).set(auth(admin.token)).send({ nativeSpeaker: true }).expect(200);
    await request(ai).post(`/api/v1/admin/languages/translations/phrase/${egg.id}/review`).set(auth(reviewer.token)).send({ action: "approve", nativeSpeakerVerified: true }).expect(200);
    const approved = (await request(ai).get("/api/v1/languages/am").expect(200)).body.data.phrases.find((p) => p.key === "egg").translations[0];
    expect(approved).toMatchObject({ origin: "ai_generated", aiGenerated: true, aiUnreviewed: false, label: "native_speaker_verified" });
  });

  it("refuses AI drafts when the gateway is not configured", async () => {
    const admin = await registerUser(app, { role: "admin" });
    expect((await adminApi("post", "/wo/ai-drafts", admin.token).send({}).expect(503)).body.error.code).toBe("AI_NOT_CONFIGURED");
  });

  it("gives the checker approved hub terms and returns hub phrases in the answer language", async () => {
    const reply = {
      summary: "Test summary.",
      identifiedDish: "Suya",
      detectedIngredients: [],
      allergens: [{ allergen: "peanut", name: "Peanut", likelihood: "possible", reason: "Yaji often has peanut.", source: "database", confidence: null, relatedIngredients: [] }],
      uncertainIngredients: [],
      crossContaminationRisks: [],
      ingredientExplanations: [],
      recipeVariations: [],
      possibleSubstitutions: [],
      questionsForVendor: [{ question: "Q1", english: "Q1" }],
      safetyWarnings: [],
      userReportsSymptoms: false,
    };
    const { app: ai, calls } = aiApp([reply]);
    const admin = await registerUser(ai, { role: "admin" });
    const reviewer = await registerUser(ai, { role: "language_reviewer" });
    await request(ai).put(`/api/v1/admin/languages/yo/reviewers/${reviewer.id}`).set(auth(admin.token)).send({}).expect(200);
    const peanut = await Translation.findOne({ entityType: "phrase", key: "peanut", language: "yo" }).lean();
    await request(ai).post(`/api/v1/admin/languages/translations/phrase/${peanut._id}/review`).set(auth(reviewer.token)).send({ action: "approve" }).expect(200);

    const res = await request(ai).post("/api/v1/ai/analyze").send({ mode: "dish_name", text: "Suya", answerLanguage: "yo", saveToHistory: false }).expect(200);
    expect(calls[0].messages[0].content).toMatch(/REVIEWED YORUBA TERMS[\s\S]*I am allergic to groundnut \(peanut\)\. → Mo ní àìlera sí ẹ̀pà\./);
    const keys = res.body.data.languagePhrases.map((p) => p.key);
    expect(keys).toContain("peanut");
    expect(keys).toContain("whatsInside");
    expect(keys).not.toContain("emergency");
    expect(res.body.data.languagePhrases.find((p) => p.key === "peanut")).toMatchObject({ text: "Mo ní àìlera sí ẹ̀pà.", reviewStatus: "approved" });
  });
});

describe("migration of data seeded before the language hub", () => {
  it("converts legacy languages, phrases, translations and dish names", async () => {
    const db = mongoose.connection.db;
    await db.collection("languages").insertOne({ code: "ff", name: "Fula", nativeName: "Fulfulde", regions: "Sahel", dialects: ["Pulaar", "Fulfulde"], verified: false, flags: { hub: true, aiAnswers: false }, isActive: true });
    await db.collection("phrases").insertOne({ key: "legacyPhrase", english: "Legacy phrase.", category: "ask", order: 99 });
    await db.collection("translations").insertOne({ entityType: "phrase", key: "legacyPhrase", language: "ff", text: "Legacy text", status: "verified" });
    const report = await migrateLanguageHub({ geography: { ff: { countries: ["SN"] } } });
    expect(report).toMatchObject({ languages: 1, dialects: 2, phrases: 1, translations: 1 });
    const ff = await db.collection("languages").findOne({ code: "ff" });
    expect(ff).toMatchObject({ areas: "Sahel", countries: ["SN"], regions: ["west"] });
    expect(ff.dialects).toBeUndefined();
    expect(await Dialect.countDocuments({ language: "ff" })).toBe(2);
    expect(await AllergyPhrase.exists({ key: "legacyPhrase" })).toBeTruthy();
    const t = await Translation.findOne({ key: "legacyPhrase" }).lean();
    // A legacy "verified" with no record of who checked it does not become "approved".
    expect(t).toMatchObject({ origin: "imported", review: { status: "unreviewed" } });
    expect(t.review.notes).toMatch(/verified/);
    expect(await migrateLanguageHub()).toMatchObject({ languages: 0, translations: 0 }); // idempotent
  });
});
