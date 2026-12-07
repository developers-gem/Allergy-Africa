import request from "supertest";
import { describe, expect, it } from "vitest";
import { buildApp, useTestDatabase } from "./helpers.js";

useTestDatabase();
const app = buildApp();

describe("allergens", () => {
  it("lists the 9 migrated allergens in prototype order", async () => {
    const res = await request(app).get("/api/v1/allergens").expect(200);
    expect(res.body.data.map((a) => a.slug)).toEqual(["peanut", "tree-nut", "fish", "shellfish", "egg", "milk", "wheat", "soy", "sesame"]);
    expect(res.body.data[0].whereItHides).toMatch(/Groundnut/);
  });
  it("404s unknown allergens", async () => {
    await request(app).get("/api/v1/allergens/unicorn").expect(404);
  });
});

describe("dishes", () => {
  it("lists all 16 migrated dishes with pagination meta", async () => {
    const res = await request(app).get("/api/v1/dishes?limit=100").expect(200);
    expect(res.body.data).toHaveLength(16);
    expect(res.body.meta).toMatchObject({ page: 1, limit: 100, total: 16, totalPages: 1 });
    const page2 = await request(app).get("/api/v1/dishes?limit=5&page=2").expect(200);
    expect(page2.body.data).toHaveLength(5);
    expect(page2.body.meta.totalPages).toBe(4);
  });

  it("computes allergens from ingredients (fixes the prototype's 'no major allergens' card)", async () => {
    const res = await request(app).get("/api/v1/dishes/nyama-choma-with-kachumbari").expect(200);
    const allergens = Object.fromEntries(res.body.data.allergens.map((a) => [a.slug, a.level]));
    expect(allergens).toEqual({ soy: "may_contain", milk: "may_contain" });
    const egusi = await request(app).get("/api/v1/dishes/egusi-soup").expect(200);
    const e = Object.fromEntries(egusi.body.data.allergens.map((a) => [a.slug, a.level]));
    expect(e).toMatchObject({ shellfish: "contains", fish: "contains", soy: "may_contain", wheat: "may_contain" });
    expect(egusi.body.data.ingredients.find((i) => i.name === "Ground crayfish").allergens[0].slug).toBe("shellfish");
  });

  it("searches names, local names and ingredients ignoring tone marks", async () => {
    const local = await request(app).get("/api/v1/dishes?q=obe egusi").expect(200);
    expect(local.body.data.map((d) => d.slug)).toEqual(["egusi-soup"]);
    const ingredient = await request(app).get("/api/v1/dishes?q=niter kibbeh").expect(200);
    expect(ingredient.body.data.map((d) => d.slug)).toEqual(["injera-with-wat"]);
    const regex = await request(app).get("/api/v1/dishes?q=.*").expect(200);
    expect(regex.body.data).toHaveLength(0); // user input is escaped, not executed as a regex
  });

  it("excludes dishes containing (or possibly containing) avoided allergens", async () => {
    const res = await request(app).get("/api/v1/dishes?exclude=peanut,shellfish,fish&limit=100").expect(200);
    const slugs = res.body.data.map((d) => d.slug);
    expect(slugs).toContain("chapati");
    expect(slugs).not.toContain("suya");
    expect(slugs).not.toContain("egusi-soup");
    for (const d of res.body.data) expect(d.allergens.map((a) => a.slug)).not.toContain("peanut");
  });

  it("validates sort and paging parameters", async () => {
    const res = await request(app).get("/api/v1/dishes?sort=-password&limit=1000").expect(400);
    expect(res.body.error.details.map((d) => d.path).sort()).toEqual(["limit", "sort"]);
  });
});

describe("languages and phrases", () => {
  it("lists hub languages (8) and AI answer languages (7)", async () => {
    const hub = await request(app).get("/api/v1/languages?flag=hub").expect(200);
    expect(hub.body.data.map((l) => l.code)).toEqual(["yo", "ha", "ig", "sw", "tw", "am", "wo", "zu"]);
    const ai = await request(app).get("/api/v1/languages?flag=aiAnswers").expect(200);
    expect(ai.body.data.map((l) => l.code)).toEqual(["en", "yo", "ha", "ig", "sw", "tw", "am"]);
  });

  it("returns a language with every phrase (no translations when untranslated), keeping the prototype's text", async () => {
    const yo = await request(app).get("/api/v1/languages/yo").expect(200);
    expect(yo.body.data.phrases.slice(0, 2).map((p) => p.key)).toEqual(["peanut", "shellfish"]); // declare phrases first
    const peanut = yo.body.data.phrases.find((p) => p.key === "peanut");
    expect(peanut.translations[0]).toMatchObject({ text: "Mo ní àìlera sí ẹ̀pà.", origin: "imported", reviewStatus: "unreviewed", aiGenerated: false, nativeSpeakerVerified: false });
    // New English phrases were added without inventing translations.
    expect(yo.body.data.phrases.find((p) => p.key === "shellfish").translations).toEqual([]);
    const zu = await request(app).get("/api/v1/languages/zu").expect(200);
    expect(zu.body.data.phrases.find((p) => p.key === "noCrayfish").translations).toEqual([]);
    await request(app).get("/api/v1/languages/xx").expect(404);
  });

  it("returns one phrase across languages with back-translations", async () => {
    const res = await request(app).get("/api/v1/phrases/peanut").expect(200);
    expect(res.body.data.translations).toHaveLength(8);
    const ig = res.body.data.translations.find((t) => t.language.code === "ig");
    expect(ig.backTranslation).toBe("My body does not accept groundnut.");
  });
});
