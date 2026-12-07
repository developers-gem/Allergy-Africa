import request from "supertest";
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { Dish } from "../src/modules/dishes/dish.model.js";
import { buildApp, useTestDatabase } from "./helpers.js";

useTestDatabase();
const app = buildApp();
const get = (url) => request(app).get(`/api/v1${url}`);
const legacy = JSON.parse(readFileSync(new URL("../seed/data/dishes.json", import.meta.url), "utf8"));

describe("migrated dishes keep their original information", () => {
  it("preserves all 16 prototype dishes, their original allergen classification and record verbatim", async () => {
    const dishes = await Dish.find().select("slug name declaredAllergens originalRecord hiddenIngredients originLabel").populate("declaredAllergens.allergen", "slug").lean();
    expect(dishes).toHaveLength(16);
    for (const seed of legacy) {
      const dish = dishes.find((d) => d.slug === seed.slug);
      expect(dish.declaredAllergens.map((a) => [a.allergen.slug, a.level, a.source])).toEqual(seed.declaredAllergens.map((a) => [a.allergen, "contains", "original_listing"]));
      expect(dish.originalRecord.allergens).toEqual(seed.originalRecord.allergens);
      expect(dish.hiddenIngredients.map((h) => h.name)).toEqual(seed.originalRecord.hidden);
      expect(dish.originLabel).toBe(seed.originalRecord.region);
    }
  });

  it("never drops an original allergen from the published summary", async () => {
    const res = await get("/dishes?limit=100").expect(200);
    for (const seed of legacy) {
      const dish = res.body.data.find((d) => d.slug === seed.slug);
      const published = new Map(dish.allergens.map((a) => [a.slug, a.level]));
      for (const a of seed.declaredAllergens) expect(published.get(a.allergen)).toBe("contains");
    }
  });

  it("flags differences between the original listing and the ingredient data for expert review", async () => {
    const bobotie = (await get("/dishes/bobotie").expect(200)).body.data;
    // Original card: tree nut. Ingredient data: almonds only "in some recipes". The original level is kept and flagged.
    expect(bobotie.allergens.find((a) => a.slug === "tree-nut")).toMatchObject({ level: "contains", sources: expect.arrayContaining(["declared", "ingredient"]) });
    expect(bobotie.allergenReview).toEqual([expect.objectContaining({ slug: "tree-nut", issue: "level_differs" })]);
    expect(bobotie.verification.status).toBe("needs_review");
    expect(bobotie.originalListing).toMatchObject({ allergens: ["Egg", "Milk", "Wheat", "Tree nut"] });

    const nyama = (await get("/dishes/nyama-choma-with-kachumbari").expect(200)).body.data;
    expect(nyama.declaredAllergens).toEqual([]); // the original "no major allergens" card, kept
    expect(nyama.allergenReview.map((r) => r.slug).sort()).toEqual(["milk", "soy"]);
    expect(Object.fromEntries(nyama.allergens.map((a) => [a.slug, a.level]))).toEqual({ soy: "may_contain", milk: "may_contain" });
  });

  it("marks every seeded record as not yet verified, with reasons", async () => {
    const res = await get("/dishes?limit=100").expect(200);
    expect(res.body.data.every((d) => ["unverified", "needs_review"].includes(d.verification.status))).toBe(true);
    const puff = (await get("/dishes/puff-puff").expect(200)).body.data;
    expect(puff.verification.openFlags.map((f) => f.code)).toEqual(expect.arrayContaining(["inferred_geography", "drafted_content"]));
    const sesame = (await get("/allergens/sesame").expect(200)).body.data;
    expect(sesame.verification.openFlags[0].message).toMatch(/yam/);
  });
});

describe("dish browsing", () => {
  it("filters by country and region", async () => {
    const ng = (await get("/dishes?country=NG&limit=100").expect(200)).body.data.map((d) => d.slug);
    expect(ng).toEqual(expect.arrayContaining(["egusi-soup", "suya", "meat-pie"]));
    expect(ng).not.toContain("bobotie");
    const east = (await get("/dishes?region=east&limit=100").expect(200)).body.data.map((d) => d.slug).sort();
    expect(east).toEqual(["chapati", "injera-with-wat", "nyama-choma-with-kachumbari", "puff-puff"]);
    const multi = (await get("/dishes?country=za,ke").expect(200)).body.data.map((d) => d.slug).sort();
    expect(multi).toEqual(["bobotie", "nyama-choma-with-kachumbari"]);
    await get("/dishes?country=FR").expect(400);
    await get("/dishes?region=atlantis").expect(400);
  });

  it("filters by cuisine and ingredient", async () => {
    const horn = (await get("/dishes?cuisine=ethiopian-eritrean").expect(200)).body.data.map((d) => d.slug);
    expect(horn).toEqual(["injera-with-wat"]);
    const crayfish = (await get("/dishes?ingredient=ground-crayfish&limit=50").expect(200)).body.data.map((d) => d.slug).sort();
    expect(crayfish).toEqual(["benniseed-soup", "egusi-soup", "moi-moi", "ogbono-soup"]);
    await get("/dishes?cuisine=klingon").expect(400);
  });

  it("filters by allergens both ways, and rejects unknown allergens instead of ignoring them", async () => {
    const sesame = (await get("/dishes?contains=sesame").expect(200)).body.data.map((d) => d.slug);
    expect(sesame).toEqual(["benniseed-soup"]);
    const noMilk = (await get("/dishes?exclude=milk&limit=100").expect(200)).body.data;
    for (const d of noMilk) expect(d.allergens.map((a) => a.slug)).not.toContain("milk");
    // Variation-only allergens are excluded too: chapati (milk via ghee) and mafé (fish via a variation).
    const noFish = (await get("/dishes?exclude=fish&limit=100").expect(200)).body.data.map((d) => d.slug);
    expect(noFish).not.toContain("mafe");
    const typo = await get("/dishes?exclude=peanuts").expect(400);
    expect(typo.body.error.details[0]).toMatchObject({ path: "exclude", message: 'Unknown allergen "peanuts"' });
  });

  it("finds dishes through ingredient synonyms", async () => {
    const res = await get("/dishes?q=okporoko").expect(200);
    expect(res.body.data.map((d) => d.slug).sort()).toEqual(["egusi-soup", "ogbono-soup"]);
  });

  it("returns facets for the filters", async () => {
    const res = await get("/dishes/facets").expect(200);
    expect(res.body.data.total).toBe(16);
    expect(res.body.data.regions.map((r) => r.code)).toEqual(["north", "west", "central", "east", "south"]);
    expect(res.body.data.countries.find((c) => c.code === "NG")).toMatchObject({ name: "Nigeria", count: 7 });
    expect(res.body.data.cuisines.map((c) => c.slug)).toContain("west-african");
  });
});

describe("dish detail", () => {
  it("includes variations whose allergens feed into the summary", async () => {
    const mafe = (await get("/dishes/mafe").expect(200)).body.data;
    expect(mafe.variations.map((v) => v.name)).toEqual(["Mafé with fish sauce or dried fish"]);
    const fish = mafe.allergens.find((a) => a.slug === "fish");
    expect(fish.level).toBe("may_contain");
    expect(fish.sources).toEqual(expect.arrayContaining(["ingredient", "variation"]));
  });

  it("includes preparation, cross-contact notes, geography and related dishes", async () => {
    const suya = (await get("/dishes/suya").expect(200)).body.data;
    expect(suya.preparationMethods[0]).toMatchObject({ method: "grilled", source: "editorial_draft" });
    expect(suya.crossContamination[0].allergens.map((a) => a.slug)).toEqual(["peanut"]);
    expect(suya.countries.map((c) => c.name)).toEqual(["Nigeria", "Niger"]);
    expect(suya.regions).toEqual([{ code: "west", name: "West Africa" }]);
    expect(suya.related.length).toBeGreaterThan(0);
    expect(suya.related.length).toBeLessThanOrEqual(6);
    expect(suya.related[0].reason).toBeTruthy();
    expect(suya.related.map((r) => r.slug)).not.toContain("suya");
  });

  it("hides unpublished dishes", async () => {
    await Dish.updateOne({ slug: "chapati" }, { status: "draft" });
    await get("/dishes/chapati").expect(404);
    expect((await get("/dishes?q=chapati").expect(200)).body.data).toEqual([]);
    await Dish.updateOne({ slug: "chapati" }, { status: "published" });
  });
});

describe("ingredients", () => {
  it("lists and searches by name or synonym, and filters by allergen", async () => {
    const all = await get("/ingredients?limit=100").expect(200);
    expect(all.body.meta.total).toBe(81);
    const iru = await get("/ingredients?q=iru").expect(200);
    expect(iru.body.data.map((i) => i.slug)).toContain("iru-ogiri-fermented-locust-bean-or-seeds");
    const shellfish = await get("/ingredients?allergen=shellfish").expect(200);
    expect(shellfish.body.data.map((i) => i.slug).sort()).toEqual(["ground-crayfish", "periwinkle-isam", "yeet-fermented-sea-snail"]);
  });

  it("shows synonyms, translations, allergen relations and dishes", async () => {
    const res = await get("/ingredients/seasoning-cubes").expect(200);
    const i = res.body.data;
    expect(i.allergens.map((a) => [a.slug, a.relation])).toEqual([["soy", "may_contain"], ["wheat", "may_contain"]]);
    expect(i.synonyms.trade_name.map((s) => s.term)).toEqual(["maggi"]);
    expect(i.labelWarning).toMatch(/soy or wheat/);
    expect(i.dishes.length).toBeGreaterThan(5);

    const iru = (await get("/ingredients/iru-ogiri-fermented-locust-bean-or-seeds").expect(200)).body.data;
    expect(iru.translations).toEqual(expect.arrayContaining([expect.objectContaining({ language: "yo", languageName: "Yoruba", text: "iru" })]));
    expect(iru.synonyms.local_name[0].verification.status).toBe("needs_review");

    const beans = (await get("/ingredients/peeled-black-eyed-beans").expect(200)).body.data;
    expect(beans.allergens).toEqual([expect.objectContaining({ slug: "peanut", relation: "cross_reactive" })]);
    // Cross-reactivity is shown on the ingredient but never reported as moi moi containing peanut.
    const moi = (await get("/dishes/moi-moi").expect(200)).body.data;
    expect(moi.allergens.map((a) => a.slug)).not.toContain("peanut");
  });
});

describe("allergens, cuisines, articles and reference data", () => {
  it("explains an allergen and lists its ingredients and dishes", async () => {
    const res = await get("/allergens/shellfish").expect(200);
    expect(res.body.data.description).toMatch(/crustaceans/);
    expect(res.body.data.whereItHides).toMatch(/Crayfish powder/); // the original note is kept
    expect(res.body.data.ingredients.map((i) => i.slug)).toContain("ground-crayfish");
    expect(res.body.data.dishCount).toBeGreaterThan(3);
    expect(res.body.data.articles.map((a) => a.slug)).toContain("hidden-allergens-in-west-african-soups");
  });

  it("lists cuisines and articles", async () => {
    const cuisines = await get("/cuisines").expect(200);
    expect(cuisines.body.data.map((c) => c.slug)).toEqual(["east-african", "ethiopian-eritrean", "southern-african", "west-african"]);
    const wa = await get("/cuisines/west-african").expect(200);
    expect(wa.body.data.dishes.length).toBe(12);
    const articles = await get("/articles").expect(200);
    expect(articles.body.data).toHaveLength(2);
    expect(articles.body.data[0].body).toBeUndefined();
    const article = await get("/articles/asking-about-allergens-when-eating-out").expect(200);
    expect(article.body.data.body).toMatch(/does not mean the dish is safe/);
    const byAllergen = await get("/articles?allergen=shellfish").expect(200);
    expect(byAllergen.body.data.map((a) => a.slug)).toEqual(["hidden-allergens-in-west-african-soups"]);
  });

  it("serves reference vocabularies", async () => {
    const res = await get("/reference").expect(200);
    expect(res.body.data.countries).toHaveLength(54);
    expect(res.body.data.synonymKinds).toContain("local_name");
  });
});
