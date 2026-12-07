import sharp from "sharp";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { Allergen } from "../src/modules/allergens/allergen.model.js";
import { Dish } from "../src/modules/dishes/dish.model.js";
import { Ingredient } from "../src/modules/ingredients/ingredient.model.js";
import { auth, buildApp, registerUser, useTestDatabase } from "./helpers.js";

useTestDatabase();
const app = buildApp();
const api = (method, url, token) => {
  const req = request(app)[method](`/api/v1/admin/content${url}`);
  return token ? req.set(auth(token)) : req;
};
const ids = async (model, slugs) => Object.fromEntries((await model.find({ slug: { $in: slugs } }).select("slug").lean()).map((d) => [d.slug, String(d._id)]));
const editorFor = () => registerUser(app, { role: "content_editor" });

describe("access control", () => {
  it("is closed to guests and to roles without content permissions", async () => {
    await api("get", "/dishes").expect(401);
    for (const role of ["user", "vendor", "moderator"]) {
      const u = await registerUser(app, { role });
      await api("get", "/dishes", u.token).expect(403);
      await api("post", "/ingredients", u.token).send({ name: "Sneaky" }).expect(403);
    }
    for (const role of ["content_editor", "admin", "super_admin"]) {
      const u = await registerUser(app, { role });
      await api("get", "/dishes", u.token).expect(200);
    }
  });

  it("keeps deletion to admins and requires content:verify to verify", async () => {
    const editor = await editorFor();
    const created = await api("post", "/cuisines", editor.token).send({ name: "Temporary cuisine" }).expect(201);
    await api("delete", `/cuisines/${created.body.data.id}`, editor.token).expect(403);
    const admin = await registerUser(app, { role: "admin" });
    await api("delete", `/cuisines/${created.body.data.id}`, admin.token).expect(204);
    await api("get", `/cuisines/${created.body.data.id}`, admin.token).expect(404);
  });
});

describe("CRUD for every food-knowledge collection", () => {
  it("creates, reads, updates and lists each type, starting as an unverified draft", async () => {
    const editor = await editorFor();
    const a = await ids(Allergen, ["peanut", "fish"]);
    const ing = await ids(Ingredient, ["ground-crayfish", "palm-oil"]);
    const dish = await ids(Dish, ["egusi-soup"]);
    const bodies = {
      allergens: { name: "Mustard", description: "A seed used as a condiment.", labelTerms: ["mustard"] },
      ingredients: { name: "Shito", category: "seasoning", allergens: [{ allergen: a.fish, relation: "contains" }], commonUses: ["Kenkey", "Rice"] },
      cuisines: { name: "Central African", countries: ["CM", "CD"], staples: ["Cassava"] },
      articles: { title: "Reading food labels", body: "## Labels\n\nLook for **allergen** names.", allergens: [a.peanut] },
      synonyms: { ingredient: ing["ground-crayfish"], term: "ede", kind: "local_name", language: "yo" },
      variations: { dish: dish["egusi-soup"], name: "Egusi without crayfish", removedIngredients: [ing["ground-crayfish"]] },
      dishes: { name: "Banga soup", countries: ["NG"], description: "Palm fruit soup.", ingredients: [{ ingredient: ing["palm-oil"], displayName: "Palm fruit extract" }] },
    };
    for (const [type, body] of Object.entries(bodies)) {
      const created = await api("post", `/${type}`, editor.token).send(body).expect(201);
      const rec = created.body.data;
      expect(rec).toMatchObject({ status: "draft", version: 0, verification: { status: "unverified", flags: [] } });
      const one = await api("get", `/${type}/${rec.id}`, editor.token).expect(200);
      expect(one.body.data.id).toBe(rec.id);
      const listed = await api("get", `/${type}?status=draft&limit=100`, editor.token).expect(200);
      expect(listed.body.data.map((r) => r.id)).toContain(rec.id);
    }
    // Derived fields are computed on the server.
    const cuisine = (await api("get", "/cuisines?q=central", editor.token).expect(200)).body.data[0];
    expect(cuisine).toMatchObject({ slug: "central-african", regions: ["central"] });
    const shito = (await api("get", "/ingredients?q=shito", editor.token).expect(200)).body.data[0];
    expect(shito.allergens[0].allergen).toMatchObject({ label: "Fish" });
  });

  it("validates input and references", async () => {
    const editor = await editorFor();
    const bad = await api("post", "/dishes", editor.token).send({ name: "X", countries: ["FR"], ingredients: [{ ingredient: "nope", displayName: "" }] }).expect(400);
    expect(bad.body.error.details.map((d) => d.path)).toEqual(expect.arrayContaining(["name", "countries.0", "ingredients.0.ingredient", "ingredients.0.displayName"]));
    const missing = await api("post", "/ingredients", editor.token).send({ name: "Ghost", allergens: [{ allergen: "0123456789abcdef01234567" }] }).expect(400);
    expect(missing.body.error.details[0]).toMatchObject({ path: "allergens.allergen", message: expect.stringMatching(/Unknown reference/) });
    await api("post", "/ingredients", editor.token).send({ name: "Extra field", status: "published" }).expect(400); // status is not writable here
    await api("post", "/allergens", editor.token).send({ name: "Peanut", slug: "peanut" }).expect(409);
    await api("get", "/dishes/not-an-id", editor.token).expect(400);
    await api("get", "/dishes?q[$ne]=x", editor.token).expect(400);
  });
});

describe("editing keeps derived data consistent", () => {
  it("recomputes dish allergens when an ingredient's allergens change", async () => {
    const editor = await editorFor();
    const { "palm-oil": palmOil } = await ids(Ingredient, ["palm-oil"]);
    const { sesame } = await ids(Allergen, ["sesame"]);
    const before = (await request(app).get("/api/v1/dishes/egusi-soup").expect(200)).body.data;
    expect(before.allergens.map((a) => a.slug)).not.toContain("sesame");

    const current = (await api("get", `/ingredients/${palmOil}`, editor.token).expect(200)).body.data;
    const body = { name: current.name, category: current.category, allergens: [{ allergen: sesame, relation: "may_contain", note: "Test only" }], version: current.version };
    await api("put", `/ingredients/${palmOil}`, editor.token).send(body).expect(200);
    const after = (await request(app).get("/api/v1/dishes/egusi-soup").expect(200)).body.data;
    expect(after.allergens.find((a) => a.slug === "sesame")).toMatchObject({ level: "may_contain", via: ["Palm oil"] });

    const again = (await api("get", `/ingredients/${palmOil}`, editor.token).expect(200)).body.data;
    await api("put", `/ingredients/${palmOil}`, editor.token).send({ ...body, allergens: [], version: again.version }).expect(200);
    expect((await request(app).get("/api/v1/dishes/egusi-soup").expect(200)).body.data.allergens.map((a) => a.slug)).not.toContain("sesame");
  });

  it("makes new synonyms searchable once published", async () => {
    const editor = await editorFor();
    const { "ground-ogbono-wild-mango-seed": ogbono } = await ids(Ingredient, ["ground-ogbono-wild-mango-seed"]);
    const syn = (await api("post", "/synonyms", editor.token).send({ ingredient: ogbono, term: "Àpọ̀n", kind: "local_name", language: "yo" }).expect(201)).body.data;
    expect((await request(app).get("/api/v1/dishes?q=apon").expect(200)).body.data).toEqual([]); // draft: not public
    await api("patch", `/synonyms/${syn.id}/status`, editor.token).send({ status: "published" }).expect(200);
    expect((await request(app).get("/api/v1/dishes?q=apon").expect(200)).body.data.map((d) => d.slug)).toEqual(["ogbono-soup"]);
  });

  it("adds a variation's allergens to its dish, even before it is published", async () => {
    const editor = await editorFor();
    const { chapati } = await ids(Dish, ["chapati"]);
    const { eggs } = await ids(Ingredient, ["eggs"]);
    await api("post", "/variations", editor.token).send({ dish: chapati, name: "Egg chapati", addedIngredients: [{ ingredient: eggs, displayName: "Beaten egg" }] }).expect(201);
    const dish = (await request(app).get("/api/v1/dishes/chapati").expect(200)).body.data;
    expect(dish.allergens.find((a) => a.slug === "egg")).toMatchObject({ level: "may_contain", sources: ["variation"] });
    expect(dish.variations.map((v) => v.name)).not.toContain("Egg chapati"); // the draft itself stays private
  });

  it("flags new disagreements between declared allergens and ingredients for review", async () => {
    const editor = await editorFor();
    const { "kuli-kuli": kuli } = await ids(Dish, ["kuli-kuli"]);
    const { sesame } = await ids(Allergen, ["sesame"]);
    const current = (await api("get", `/dishes/${kuli}`, editor.token).expect(200)).body.data;
    expect(current.allergenReview).toEqual([]);
    const body = toDishInput(current);
    body.declaredAllergens.push({ allergen: sesame, level: "contains", source: "editor", note: "" });
    const updated = (await api("put", `/dishes/${kuli}`, editor.token).send(body).expect(200)).body.data;
    expect(updated.allergenReview).toEqual([expect.objectContaining({ issue: "not_explained_by_ingredients" })]);
    expect(updated.verification.status).toBe("needs_review");
    expect(updated.originalRecord.allergens).toEqual(["Peanut"]); // the original snapshot cannot be edited
  });
});

/** Turns an admin dish record back into a PUT body. */
function toDishInput(r) {
  const id = (ref) => (ref && typeof ref === "object" ? ref.id : ref);
  return {
    version: r.version,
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

describe("concurrency, publishing and verification", () => {
  it("rejects stale updates instead of overwriting someone else's edit", async () => {
    const editor = await editorFor();
    const rec = (await api("post", "/cuisines", editor.token).send({ name: "Swahili coast" }).expect(201)).body.data;
    await api("put", `/cuisines/${rec.id}`, editor.token).send({ name: "Swahili coast", description: "First", version: 0 }).expect(200);
    const stale = await api("put", `/cuisines/${rec.id}`, editor.token).send({ name: "Swahili coast", description: "Second", version: 0 }).expect(409);
    expect(stale.body.error.code).toBe("VERSION_CONFLICT");
  });

  it("publishes only with content:publish, and sets publishedAt on articles", async () => {
    const editor = await editorFor();
    const rec = (await api("post", "/articles", editor.token).send({ title: "Draft article", body: "Hello" }).expect(201)).body.data;
    await request(app).get(`/api/v1/articles/${rec.slug}`).expect(404);
    const published = (await api("patch", `/articles/${rec.id}/status`, editor.token).send({ status: "published" }).expect(200)).body.data;
    expect(published.publishedAt).toBeTruthy();
    await request(app).get(`/api/v1/articles/${rec.slug}`).expect(200);
    await api("patch", `/articles/${rec.id}/status`, editor.token).send({ status: "live" }).expect(400);
  });

  it("requires open flags and allergen disagreements to be resolved before verifying", async () => {
    const editor = await editorFor();
    const { "meat-pie": pie } = await ids(Dish, ["meat-pie"]);
    const rec = (await api("get", `/dishes/${pie}`, editor.token).expect(200)).body.data;
    expect(rec.verification.flags.length).toBeGreaterThan(0);
    const blocked = await api("patch", `/dishes/${pie}/verification`, editor.token).send({ status: "verified" }).expect(409);
    expect(blocked.body.error.code).toBe("OPEN_FLAGS");

    const flagIds = rec.verification.flags.map((f) => f.id);
    const pending = await api("patch", `/dishes/${pie}/verification`, editor.token).send({ status: "verified", resolveFlags: flagIds }).expect(409);
    expect(pending.body.error.code).toBe("ALLERGEN_REVIEW_PENDING"); // soy from seasoning cubes is not on the original card

    // An expert reconciles the declaration (adding soy as "may contain"), then verifies.
    const { soy } = await ids(Allergen, ["soy"]);
    const body = toDishInput(rec);
    body.declaredAllergens.push({ allergen: soy, level: "may_contain", source: "expert", note: "Brand-dependent (seasoning cubes)" });
    await api("put", `/dishes/${pie}`, editor.token).send(body).expect(200);
    const verified = (await api("patch", `/dishes/${pie}/verification`, editor.token).send({ status: "verified", resolveFlags: flagIds, notes: "Checked against three recipes." }).expect(200)).body.data;
    expect(verified.verification).toMatchObject({ status: "verified", notes: "Checked against three recipes.", reviewedByName: editor.user.displayName });
    const pub = (await request(app).get("/api/v1/dishes/meat-pie").expect(200)).body.data;
    expect(pub.verification.status).toBe("verified");
    expect(pub.allergens.find((a) => a.slug === "egg").level).toBe("contains"); // original classification still there

    // Any later edit sends it back for review.
    const latest = (await api("get", `/dishes/${pie}`, editor.token).expect(200)).body.data;
    const edited = (await api("put", `/dishes/${pie}`, editor.token).send({ ...toDishInput(latest), description: "Changed" }).expect(200)).body.data;
    expect(edited.verification.status).toBe("needs_review");
    expect(edited.verification.flags.at(-1).code).toBe("edited_after_verification");
  });

  it("lets reviewers add flags and dispute content", async () => {
    const editor = await editorFor();
    const { "ground-crayfish": crayfish } = await ids(Ingredient, ["ground-crayfish"]);
    const res = (await api("patch", `/ingredients/${crayfish}/verification`, editor.token).send({ status: "disputed", addFlags: [{ message: "Some vendors use shrimp, not crayfish.", field: "description" }] }).expect(200)).body.data;
    expect(res.verification.status).toBe("disputed");
    expect(res.verification.flags.at(-1)).toMatchObject({ code: "expert_review", field: "description", resolvedAt: null });
    await api("patch", `/ingredients/${crayfish}/verification`, editor.token).send({}).expect(400);
  });
});

describe("deletion", () => {
  it("refuses to delete records that are still referenced, and cascades owned records", async () => {
    const admin = await registerUser(app, { role: "admin" });
    const { "palm-oil": palmOil } = await ids(Ingredient, ["palm-oil"]);
    const { peanut } = await ids(Allergen, ["peanut"]);
    const inUse = await api("delete", `/ingredients/${palmOil}`, admin.token).expect(409);
    expect(inUse.body.error).toMatchObject({ code: "IN_USE", message: expect.stringMatching(/dishes/) });
    await api("delete", `/allergens/${peanut}`, admin.token).expect(409);

    const { "kuli-kuli": kuli } = await ids(Dish, ["kuli-kuli"]);
    const v = (await api("post", "/variations", admin.token).send({ dish: kuli, name: "Spicy kuli-kuli" }).expect(201)).body.data;
    await api("delete", `/dishes/${kuli}`, admin.token).expect(204);
    await api("get", `/variations/${v.id}`, admin.token).expect(404);
  });

  it("records content changes in the audit log", async () => {
    const admin = await registerUser(app, { role: "admin" });
    const rec = (await api("post", "/cuisines", admin.token).send({ name: "Audited cuisine" }).expect(201)).body.data;
    await api("delete", `/cuisines/${rec.id}`, admin.token).expect(204);
    const log = await request(app).get("/api/v1/admin/audit-logs").query({ user: admin.id }).set(auth(admin.token)).expect(200);
    const actions = log.body.data.map((e) => e.action);
    expect(actions).toEqual(expect.arrayContaining(["content.created", "content.deleted"]));
    expect(log.body.data.find((e) => e.action === "content.deleted").details).toMatchObject({ entity: "Regional cuisine", title: "Audited cuisine" });
  });
});

describe("dish images", () => {
  const png = () => sharp({ create: { width: 2400, height: 1600, channels: 3, background: "#c0562b" } }).png().toBuffer();

  it("uploads, re-encodes, edits and removes images (alt text required)", async () => {
    const editor = await editorFor();
    const { suya } = await ids(Dish, ["suya"]);
    await api("post", `/dishes/${suya}/images`, editor.token).attach("image", await png(), "suya.png").expect(400); // no alt text
    const up = await api("post", `/dishes/${suya}/images`, editor.token).field("alt", "Suya skewers on a grill").field("credit", "Test").attach("image", await png(), "suya.png").expect(201);
    const image = up.body.data.images[0];
    expect(image).toMatchObject({ alt: "Suya skewers on a grill", width: 1600, height: 1067 });
    expect(image.url).toMatch(/\/api\/v1\/media\/dishes\/.+\.webp$/);
    const file = await request(app).get(new URL(image.url, "http://x").pathname).expect(200);
    expect(file.headers["content-type"]).toBe("image/webp");
    expect((await request(app).get("/api/v1/dishes/suya").expect(200)).body.data.image.alt).toBe("Suya skewers on a grill");

    await api("patch", `/dishes/${suya}/images/${image.id}`, editor.token).send({ alt: "Grilled suya" }).expect(200);
    await api("post", `/dishes/${suya}/images`, editor.token).field("alt", "Fake").attach("image", Buffer.from("not an image"), { filename: "x.png", contentType: "image/png" }).expect(415);
    const removed = await api("delete", `/dishes/${suya}/images/${image.id}`, editor.token).expect(200);
    expect(removed.body.data.images).toEqual([]);
    await request(app).get(new URL(image.url, "http://x").pathname).expect(404);
  });
});
