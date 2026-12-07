import sharp from "sharp";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { Dish } from "../src/modules/dishes/dish.model.js";
import { Ingredient } from "../src/modules/ingredients/ingredient.model.js";
import { Vendor, VendorDish } from "../src/modules/vendors/vendor.model.js";
import { migrateVendors } from "../src/modules/vendors/vendor.migrate.js";
import { auth, buildApp, registerUser, useTestDatabase } from "./helpers.js";

useTestDatabase();
const app = buildApp();
const V = "/api/v1/vendors";
const D = "/api/v1/vendor-dashboard/vendors";
const A = "/api/v1/admin/vendors";

const register = (token, body = {}) => request(app).post(D).set(auth(token)).send({ name: "Mama Put Kitchen", type: "restaurant", city: "Lagos", country: "NG", ...body });
const details = {
  tagline: "Buka-style lunch",
  description: "Lunchtime soups and swallows, cooked fresh every morning in Yaba.",
  contact: { phone: "+234 800 000 0000" },
  hours: [{ day: 1, opens: "09:00", closes: "17:00" }],
  links: [{ type: "instagram", url: "https://instagram.com/example" }],
  kitchen: { allergensHandled: ["peanut", "fish"], sharedEquipment: ["pots"], crossContactNotes: "Groundnut and egusi soups share ladles." },
};

async function current(token, id) {
  return (await request(app).get(`${D}/${id}`).set(auth(token)).expect(200)).body.data;
}
async function patch(token, id, body, status) {
  const { version } = await current(token, id);
  return request(app).patch(`${D}/${id}`).set(auth(token)).send({ version, ...body }).expect(status);
}
async function addDish(token, id, body = {}) {
  const res = await request(app)
    .post(`${D}/${id}/dishes`)
    .set(auth(token))
    .send({ name: "Egusi soup", allergenDeclaration: "declared", allergens: [{ slug: "fish" }], ...body })
    .expect(201);
  return res.body.data;
}
/** Registers, completes and approves a listing. */
async function approvedVendor(owner, staff, body = {}, dish = {}) {
  const { id } = (await register(owner.token, body).expect(201)).body.data;
  await patch(owner.token, id, details, 200);
  await addDish(owner.token, id, dish);
  await request(app).post(`${D}/${id}/submit`).set(auth(owner.token)).send({ acceptTerms: true }).expect(200);
  const { version } = await current(owner.token, id);
  await request(app).post(`${A}/${id}/listing`).set(auth(staff.token)).send({ action: "approve", version }).expect(200);
  return current(owner.token, id);
}

describe("vendor registration and listing review", () => {
  it("registers a private draft that only the owner and staff can see", async () => {
    await request(app).post(D).send({ name: "X", type: "restaurant", city: "Lagos", country: "NG" }).expect(401);
    const unverified = await registerUser(app, { verified: false });
    await register(unverified.token).expect(403);

    const owner = await registerUser(app);
    const res = await register(owner.token, { type: "home_cook" }).expect(201);
    expect(res.body.data).toMatchObject({ slug: "mama-put-kitchen", type: "home_cook", country: { code: "NG", name: "Nigeria" }, listing: { status: "draft" }, identity: { status: "not_requested" }, showAddress: false });
    await register(owner.token, { country: "Narnia" }).expect(400);

    await request(app).get(`${V}/mama-put-kitchen`).expect(404);
    const stranger = await registerUser(app);
    await request(app).get(`${V}/mama-put-kitchen`).set(auth(stranger.token)).expect(404);
    const preview = await request(app).get(`${V}/mama-put-kitchen`).set(auth(owner.token)).expect(200);
    expect(preview.body.data.preview).toEqual({ status: "draft" });
    expect((await request(app).get(V).expect(200)).body.data).toHaveLength(0);
  });

  it("requires a complete listing, then approval, before it is public", async () => {
    const owner = await registerUser(app);
    const moderator = await registerUser(app, { role: "moderator" });
    const { id } = (await register(owner.token, { name: "Kejetia Spices" }).expect(201)).body.data;

    const incomplete = await request(app).post(`${D}/${id}/submit`).set(auth(owner.token)).send({ acceptTerms: true }).expect(422);
    expect(incomplete.body.error.code).toBe("LISTING_INCOMPLETE");
    expect(incomplete.body.error.details.map((d) => d.path)).toEqual(expect.arrayContaining(["description", "contact", "dishes"]));
    await request(app).post(`${D}/${id}/submit`).set(auth(owner.token)).send({}).expect(400); // declaration not accepted

    await patch(owner.token, id, details, 200);
    await addDish(owner.token, id, { name: "Shito", allergenDeclaration: "not_provided", allergens: [] });
    const notDeclared = await request(app).post(`${D}/${id}/submit`).set(auth(owner.token)).send({ acceptTerms: true }).expect(422);
    expect(notDeclared.body.error.details[0].message).toMatch(/State the allergens in "Shito"/);

    const dish = (await current(owner.token, id)).dishes[0];
    await request(app).patch(`${D}/${id}/dishes/${dish.id}`).set(auth(owner.token)).send({ version: dish.version, allergenDeclaration: "declared", allergens: [{ slug: "fish" }, { slug: "shellfish", level: "may_contain" }] }).expect(200);
    const submitted = await request(app).post(`${D}/${id}/submit`).set(auth(owner.token)).send({ acceptTerms: true }).expect(200);
    expect(submitted.body.data.listing).toMatchObject({ status: "pending", termsAcceptedAt: expect.any(String) });
    await request(app).get(`${V}/kejetia-spices`).expect(404);

    // Owners can't approve their own listing; moderators review it.
    await request(app).post(`${A}/${id}/listing`).set(auth(owner.token)).send({ action: "approve", version: submitted.body.data.version }).expect(403);
    await request(app).post(`${A}/${id}/listing`).set(auth(moderator.token)).send({ action: "reject", version: submitted.body.data.version }).expect(400); // reason required
    const rejected = await request(app).post(`${A}/${id}/listing`).set(auth(moderator.token)).send({ action: "reject", reason: "Add your market stall number to the address.", version: submitted.body.data.version }).expect(200);
    expect(rejected.body.data.listing).toMatchObject({ status: "rejected", reason: "Add your market stall number to the address." });
    expect((await current(owner.token, id)).listing.reason).toBe("Add your market stall number to the address.");

    await patch(owner.token, id, { address: { line1: "Stall 12, Kejetia Market" } }, 200);
    const again = await request(app).post(`${D}/${id}/submit`).set(auth(owner.token)).send({ acceptTerms: true }).expect(200);
    await request(app).post(`${A}/${id}/listing`).set(auth(moderator.token)).send({ action: "approve", version: again.body.data.version - 1 }).expect(409);
    await request(app).post(`${A}/${id}/listing`).set(auth(moderator.token)).send({ action: "approve", version: again.body.data.version }).expect(200);

    const pub = await request(app).get(`${V}/kejetia-spices`).expect(200);
    expect(pub.body.data).toMatchObject({ name: "Kejetia Spices", preview: null, identity: { status: "not_verified" } });
    expect(pub.body.data.dishes[0]).toMatchObject({ name: "Shito", source: "vendor", allergenDeclaration: "declared", claims: { status: "vendor_declared" } });
    expect(pub.body.data.allergenNotice).toMatch(/does not label any food as allergen-safe/);

    const history = (await request(app).get(`${A}/${id}`).set(auth(moderator.token)).expect(200)).body.data.history.map((h) => h.action);
    expect(history).toEqual(expect.arrayContaining(["registered", "submitted", "listing_rejected", "listing_approved"]));
  });

  it("suspends listings, hides them, and blocks resubmission by the owner", async () => {
    const owner = await registerUser(app);
    const moderator = await registerUser(app, { role: "moderator" });
    const v = await approvedVendor(owner, moderator, { name: "Suspend Me" });
    await request(app).post(`${A}/${v.id}/listing`).set(auth(moderator.token)).send({ action: "suspend", reason: "Several reports of incorrect allergen information.", version: v.version }).expect(200);
    await request(app).get(`${V}/${v.slug}`).expect(404);
    const blocked = await request(app).post(`${D}/${v.id}/submit`).set(auth(owner.token)).send({ acceptTerms: true }).expect(409);
    expect(blocked.body.error.message).toMatch(/suspended/);
    const { version } = await current(owner.token, v.id);
    await request(app).post(`${A}/${v.id}/listing`).set(auth(moderator.token)).send({ action: "reinstate", version }).expect(200);
    await request(app).get(`${V}/${v.slug}`).expect(200);

    await request(app).post(`${D}/${v.id}/withdraw`).set(auth(owner.token)).expect(200);
    await request(app).get(`${V}/${v.slug}`).expect(404);
    await request(app).delete(`${D}/${v.id}`).set(auth(owner.token)).expect(204);
    expect(await VendorDish.countDocuments({ vendor: v.id })).toBe(0);
  });

  it("rejects listing text that calls food allergen-safe or free-from", async () => {
    const owner = await registerUser(app);
    const { id } = (await register(owner.token, { name: "Claims Test" }).expect(201)).body.data;
    const bad = await patch(owner.token, id, { description: "A 100% nut-free kitchen with allergy-friendly food for everyone." }, 400);
    expect(bad.body.error.details[0].message).toMatch(/can't describe food as allergen-free/);
    await patch(owner.token, id, { tagline: "Safe for people with allergies" }, 400);
    await request(app).post(`${D}/${id}/dishes`).set(auth(owner.token)).send({ name: "Gluten-free puff-puff" }).expect(400);
    await request(app).post(`${D}/${id}/dishes`).set(auth(owner.token)).send({ name: "Puff-puff", allergenNotes: "Free from nuts" }).expect(400);
    // Stating how food is made is fine.
    await patch(owner.token, id, { description: "Made without groundnut on request; our kitchen also cooks groundnut soup." }, 200);
    await register(owner.token, { name: "Allergen-free Bites" }).expect(400);
  });
});

describe("identity verification and allergen claims are separate", () => {
  it("verifies identity without touching dish claims, and claims without touching identity", async () => {
    const owner = await registerUser(app);
    const moderator = await registerUser(app, { role: "moderator" });
    const editor = await registerUser(app, { role: "content_editor" });
    const v = await approvedVendor(owner, moderator, { name: "Two Checks" });
    const dish = v.dishes[0];

    await request(app).post(`${D}/${v.id}/identity`).set(auth(owner.token)).send({ legalName: "Two Checks Ltd", registrationNumber: "RC 123456", registrationAuthority: "Corporate Affairs Commission", contactName: "Ada Obi" }).expect(200);
    let state = await current(owner.token, v.id);
    expect(state.identity).toMatchObject({ status: "pending", legalName: "Two Checks Ltd" });
    // Identity decisions need vendor:verify; content editors only check food claims.
    await request(app).post(`${A}/${v.id}/identity`).set(auth(editor.token)).send({ action: "verify", method: "business_registration", version: state.version }).expect(403);
    await request(app).post(`${A}/${v.id}/identity`).set(auth(moderator.token)).send({ action: "verify", version: state.version }).expect(400); // method required
    await request(app).post(`${A}/${v.id}/identity`).set(auth(moderator.token)).send({ action: "verify", method: "business_registration", staffNotes: "Checked the CAC register.", version: state.version }).expect(200);

    let pub = (await request(app).get(`${V}/${v.slug}`).expect(200)).body.data;
    expect(pub.identity).toMatchObject({ status: "verified", method: "business_registration" });
    expect(pub.identity.notice).toMatch(/does not check the food/);
    expect(pub.dishes[0].claims.status).toBe("vendor_declared");
    expect(JSON.stringify(pub)).not.toMatch(/staffNotes|CAC register/);

    // Moderators may dispute but not verify claims; food-knowledge staff verify them.
    await request(app).post(`${A}/${v.id}/dishes/${dish.id}/claims`).set(auth(moderator.token)).send({ action: "verify", method: "recipe_review", version: dish.version }).expect(403);
    const verified = await request(app).post(`${A}/${v.id}/dishes/${dish.id}/claims`).set(auth(editor.token)).send({ action: "verify", method: "kitchen_visit", version: dish.version }).expect(200);
    expect(verified.body.data.claims.status).toBe("verified");

    pub = (await request(app).get(`${V}/${v.slug}`).expect(200)).body.data;
    expect(pub.dishes[0].claims).toMatchObject({ status: "verified", method: "kitchen_visit", checkedAt: expect.any(String) });
    expect(pub.dishes[0].claims.notice).toMatch(/not a guarantee/);
    expect(pub.checkedDishCount).toBe(1);
    expect(pub.identity.status).toBe("verified");

    // Changing the dish's contents resets the check; renaming the business re-opens the identity check.
    const fresh = (await current(owner.token, v.id)).dishes[0];
    await request(app).patch(`${D}/${v.id}/dishes/${dish.id}`).set(auth(owner.token)).send({ version: fresh.version, allergens: [{ slug: "fish" }, { slug: "peanut" }] }).expect(200);
    state = await current(owner.token, v.id);
    expect(state.dishes[0].claims).toMatchObject({ status: "vendor_declared", changedAfterCheck: true });
    expect(state.identity.status).toBe("verified");
    await patch(owner.token, v.id, { name: "Two Checks Renamed" }, 200);
    state = await current(owner.token, v.id);
    expect(state.identity.status).toBe("pending");
    expect(state.checkedDishCount).toBe(0);
  });

  it("disputes a dish after a report, and shows the public note", async () => {
    const owner = await registerUser(app);
    const moderator = await registerUser(app, { role: "moderator" });
    const reporter = await registerUser(app);
    const v = await approvedVendor(owner, moderator, { name: "Reported Place" });
    const dish = v.dishes[0];

    await request(app).post(`${V}/${v.slug}/reports`).send({ reason: "incorrect_allergens", details: "Had crayfish in it" }).expect(401);
    const report = await request(app).post(`${V}/${v.slug}/reports`).set(auth(reporter.token)).send({ reason: "allergic_reaction", details: "My son reacted to the soup; it had crayfish.", dish: dish.id }).expect(201);
    expect(report.body.data).toMatchObject({ status: "open", priority: "high" });
    await request(app).post(`${V}/${v.slug}/reports`).set(auth(reporter.token)).send({ reason: "allergic_reaction", details: "Again, the same problem.", dish: dish.id }).expect(409);

    const queue = await request(app).get(`${A}/reports`).set(auth(moderator.token)).expect(200);
    expect(queue.body.data[0]).toMatchObject({ reason: "allergic_reaction", priority: "high", dish: { name: "Egusi soup" }, vendor: { slug: v.slug } });
    await request(app).get(`${A}/reports`).set(auth(owner.token)).expect(403);

    await request(app).post(`${A}/${v.id}/dishes/${dish.id}/claims`).set(auth(moderator.token)).send({ action: "dispute", publicNote: "short", version: dish.version }).expect(400);
    await request(app)
      .post(`${A}/${v.id}/dishes/${dish.id}/claims`)
      .set(auth(moderator.token))
      .send({ action: "dispute", publicNote: "A customer reported shellfish (crayfish) that is not declared. Ask before ordering.", version: dish.version })
      .expect(200);
    const pub = (await request(app).get(`${V}/${v.slug}`).expect(200)).body.data;
    expect(pub.dishes[0].claims).toMatchObject({ status: "disputed", publicNote: expect.stringMatching(/crayfish/) });

    await request(app).patch(`${A}/reports/${report.body.data.id}`).set(auth(moderator.token)).send({ status: "resolved", action: "claims_disputed" }).expect(400);
    const resolved = await request(app).patch(`${A}/reports/${report.body.data.id}`).set(auth(moderator.token)).send({ status: "resolved", action: "claims_disputed", notes: "Dish marked disputed; vendor contacted." }).expect(200);
    expect(resolved.body.data.resolution).toMatchObject({ action: "claims_disputed", notes: "Dish marked disputed; vendor contacted." });
  });
});

describe("dish disclosures", () => {
  it("shows ingredients, knowledge-base prompts and avoid assessments without calling anything safe", async () => {
    const owner = await registerUser(app);
    const moderator = await registerUser(app, { role: "moderator" });
    const egusi = await Dish.findOne({ slug: "egusi-soup" }).lean();
    const pb = await Ingredient.findOne({ slug: "peanut-butter-or-paste" }).lean();
    const v = await approvedVendor(owner, moderator, { name: "Disclosure Kitchen" }, { name: "Egusi soup", dish: String(egusi._id), allergens: [] });
    await addDish(owner.token, v.id, {
      name: "Groundnut stew",
      ingredients: [{ name: "Groundnut paste", ingredient: String(pb._id) }, { name: "Tomatoes" }],
      ingredientListComplete: true,
      allergens: [{ slug: "peanut" }],
      crossContactNotes: "Cooked in the same pots as egusi.",
    });
    await addDish(owner.token, v.id, { name: "Plain rice", allergens: [] });
    await addDish(owner.token, v.id, { name: "Moi moi", allergenDeclaration: "not_provided", allergens: [] });

    const pub = (await request(app).get(`${V}/${v.slug}?avoid=peanut,fish`).expect(200)).body.data;
    const byName = Object.fromEntries(pub.dishes.map((d) => [d.name, d]));
    expect(byName["Egusi soup"].knowledgeDish).toEqual({ slug: "egusi-soup", name: egusi.name });
    expect(byName["Egusi soup"].knowledgeGaps.length).toBeGreaterThan(0); // the database lists allergens the vendor did not declare
    expect(byName["Egusi soup"].knowledgeGaps.every((g) => g.sources.includes("typical_dish"))).toBe(true);
    expect(byName["Groundnut stew"]).toMatchObject({ ingredientListComplete: true, crossContactNotes: "Cooked in the same pots as egusi.", avoid: { status: "declared_contains" } });
    expect(byName["Groundnut stew"].ingredients[0].ingredient.slug).toBe("peanut-butter-or-paste");
    expect(byName["Plain rice"].avoid.status).toBe("not_declared");
    expect(byName["Moi moi"].avoid.status).toBe("not_provided");
    expect(pub.avoidSummary).toMatchObject({ declared_contains: 1, not_declared: 1, not_provided: 1 });
    expect(JSON.stringify(pub)).not.toMatch(/"safe"|allergen[- ]safe"|isSafe/i);

    await request(app).get(`${V}/${v.slug}?avoid=unicorn`).expect(400);
  });
});

describe("directory search and filters", () => {
  it("filters by country, city, type, dish, allergen, verification and featured", async () => {
    const moderator = await registerUser(app, { role: "moderator" });
    const editor = await registerUser(app, { role: "content_editor" });
    const admin = await registerUser(app, { role: "admin" });
    const a = await approvedVendor(await registerUser(app), moderator, { name: "Accra Waakye Joint", city: "Accra", country: "GH" }, { name: "Waakye", allergens: [] });
    const b = await approvedVendor(await registerUser(app), moderator, { name: "Lagos Suya Spot", city: "Lagos", country: "NG", type: "food_market" }, { name: "Suya", allergens: [{ slug: "peanut" }] });
    const c = await approvedVendor(await registerUser(app), moderator, { name: "London Jollof Caterers", city: "London", country: "GB", type: "caterer" }, { name: "Jollof rice", allergens: [] });

    // Other tests in this file also create approved listings, so only these three are compared.
    const mine = new Set(["Accra Waakye Joint", "Lagos Suya Spot", "London Jollof Caterers"]);
    const names = async (qs) => (await request(app).get(`${V}?${qs}&limit=100`).expect(200)).body.data.map((v) => v.name).filter((n) => mine.has(n)).sort();
    expect(await names("country=GH")).toEqual(["Accra Waakye Joint"]);
    expect(await names("country=gb&city=london")).toEqual(["London Jollof Caterers"]);
    expect(await names("type=food_market")).toEqual(["Lagos Suya Spot"]);
    expect(await names("dish=suya")).toEqual(["Lagos Suya Spot"]);
    expect(await names("q=jollof")).toEqual(["London Jollof Caterers"]);
    expect(await names("avoid=peanut&hideDeclaring=true")).toEqual(["Accra Waakye Joint", "London Jollof Caterers"]);
    const annotated = (await request(app).get(`${V}?avoid=peanut&country=NG`).expect(200)).body;
    expect(annotated.data[0].avoidSummary).toMatchObject({ declared_contains: 1 });
    expect(annotated.meta.avoid).toEqual([{ slug: "peanut", name: expect.any(String) }]);

    // Identity verification and checked claims are separate filters.
    await Vendor.updateOne({ _id: a.id }, { $set: { "identity.status": "verified", "identity.method": "site_visit" } });
    const bDish = (await request(app).get(`${A}/${b.id}`).set(auth(editor.token)).expect(200)).body.data.dishes[0];
    await request(app).post(`${A}/${b.id}/dishes/${bDish.id}/claims`).set(auth(editor.token)).send({ action: "verify", method: "recipe_review", version: bDish.version }).expect(200);
    expect(await names("identity=verified")).toEqual(["Accra Waakye Joint"]);
    expect(await names("claims=checked")).toEqual(["Lagos Suya Spot"]);
    expect(await names("identity=not_verified")).toEqual(["Lagos Suya Spot", "London Jollof Caterers"]);

    // Featuring is an admin decision, only for approved listings.
    await request(app).put(`${A}/${c.id}/featured`).set(auth(moderator.token)).send({ featured: true }).expect(403);
    await request(app).put(`${A}/${c.id}/featured`).set(auth(admin.token)).send({ featured: true, note: "Diaspora showcase" }).expect(200);
    expect(await names("featured=true")).toEqual(["London Jollof Caterers"]);
    expect((await request(app).get(V).expect(200)).body.data[0].name).toBe("London Jollof Caterers"); // featured first
    const draft = (await register((await registerUser(app)).token, { name: "Draft Only" }).expect(201)).body.data;
    await request(app).put(`${A}/${draft.id}/featured`).set(auth(admin.token)).send({ featured: true }).expect(409);

    const facets = (await request(app).get(`${V}/facets?country=NG`).expect(200)).body.data;
    expect(facets.countries.map((x) => x.code)).toEqual(expect.arrayContaining(["GB", "GH", "NG"]));
    expect(facets.cities).toEqual(expect.arrayContaining([{ name: "Lagos", count: expect.any(Number) }]));
    expect(facets.types).toEqual(expect.arrayContaining([{ type: "caterer", count: 1 }]));

    const summary = (await request(app).get(`${A}/summary`).set(auth(moderator.token)).expect(200)).body.data;
    expect(summary).toMatchObject({ featured: 1 });
    const pending = (await request(app).get(`${A}?status=approved`).set(auth(moderator.token)).expect(200)).body.data;
    expect(pending.length).toBeGreaterThanOrEqual(3);
  });
});

describe("feedback", () => {
  it("lets customers leave feedback and the business respond, with moderation", async () => {
    const owner = await registerUser(app);
    const moderator = await registerUser(app, { role: "moderator" });
    const customer = await registerUser(app);
    const v = await approvedVendor(owner, moderator, { name: "Feedback Buka" });

    await request(app).post(`${V}/${v.slug}/feedback`).set(auth(owner.token)).send({ text: "Best food in town, honestly." }).expect(403);
    const fb = await request(app).post(`${V}/${v.slug}/feedback`).set(auth(customer.token)).send({ topic: "allergy_experience", text: "They told me exactly which soups had crayfish.", dish: v.dishes[0].id }).expect(201);
    await request(app).post(`${V}/${v.slug}/feedback`).set(auth(customer.token)).send({ text: "Second review attempt here." }).expect(409);

    const awaiting = (await request(app).get("/api/v1/vendor-dashboard/vendors").set(auth(owner.token)).expect(200)).body.data[0];
    expect(awaiting.feedbackAwaitingResponse).toBe(1);
    const fid = fb.body.data.id;
    await request(app).put(`${D}/${v.id}/feedback/${fid}/response`).set(auth(customer.token)).send({ text: "Thanks!" }).expect(403);
    await request(app).put(`${D}/${v.id}/feedback/${fid}/response`).set(auth(owner.token)).send({ text: "Thanks! Our egusi is 100% allergen-free now." }).expect(400);
    await request(app).put(`${D}/${v.id}/feedback/${fid}/response`).set(auth(owner.token)).send({ text: "Thank you. Always ask us; recipes change." }).expect(200);

    let list = (await request(app).get(`${V}/${v.slug}/feedback`).set(auth(customer.token)).expect(200)).body;
    expect(list.data[0]).toMatchObject({ topic: "allergy_experience", dish: { name: "Egusi soup" }, response: { text: "Thank you. Always ask us; recipes change." }, isMine: true });
    expect(list.meta.mine.id).toBe(fid);

    await request(app).put(`${V}/feedback/${fid}`).set(auth(customer.token)).send({ text: "Edited: they were very careful with crayfish." }).expect(200);
    await request(app).post(`${A}/feedback/${fid}/moderation`).set(auth(moderator.token)).send({ action: "hide" }).expect(400);
    await request(app).post(`${A}/feedback/${fid}/moderation`).set(auth(moderator.token)).send({ action: "hide", reason: "Contains personal information." }).expect(200);
    list = (await request(app).get(`${V}/${v.slug}/feedback`).expect(200)).body;
    expect(list.data).toHaveLength(0);
    const ownerView = (await request(app).get(`${D}/${v.id}/feedback`).set(auth(owner.token)).expect(200)).body.data;
    expect(ownerView[0]).toMatchObject({ status: "hidden", moderationReason: "Contains personal information." });
    await request(app).delete(`${V}/feedback/${fid}`).set(auth(owner.token)).expect(404);
    await request(app).delete(`${V}/feedback/${fid}`).set(auth(customer.token)).expect(204);
  });
});

describe("images and concurrency", () => {
  const png = () => sharp({ create: { width: 1800, height: 1200, channels: 3, background: "#c0562b" } }).png().toBuffer();

  it("uploads, re-orders and removes business and dish images", async () => {
    const owner = await registerUser(app);
    const other = await registerUser(app);
    const { id } = (await register(owner.token, { name: "Image Test" }).expect(201)).body.data;
    await request(app).post(`${D}/${id}/images`).set(auth(owner.token)).attach("image", await png(), "a.png").expect(400); // alt required
    await request(app).post(`${D}/${id}/images`).set(auth(other.token)).field("alt", "Shop front").attach("image", await png(), "a.png").expect(403);
    await request(app).post(`${D}/${id}/images`).set(auth(owner.token)).field("alt", "Fake").attach("image", Buffer.from("nope"), { filename: "x.png", contentType: "image/png" }).expect(415);
    await request(app).post(`${D}/${id}/images`).set(auth(owner.token)).field("alt", "Shop front on Allen Avenue").attach("image", await png(), "a.png").expect(201);
    const two = await request(app).post(`${D}/${id}/images`).set(auth(owner.token)).field("alt", "Pots of soup").attach("image", await png(), "b.png").expect(201);
    expect(two.body.data.images.map((i) => i.alt)).toEqual(["Shop front on Allen Avenue", "Pots of soup"]);
    expect(two.body.data.images[0]).toMatchObject({ width: 1600, height: expect.any(Number) });
    const second = two.body.data.images[1].id;
    const cover = await request(app).patch(`${D}/${id}/images/${second}`).set(auth(owner.token)).send({ cover: true }).expect(200);
    expect(cover.body.data.cover.alt).toBe("Pots of soup");
    const removed = await request(app).delete(`${D}/${id}/images/${second}`).set(auth(owner.token)).expect(200);
    expect(removed.body.data.images).toHaveLength(1);

    const dish = await addDish(owner.token, id);
    const withImage = await request(app).put(`${D}/${id}/dishes/${dish.id}/image`).set(auth(owner.token)).field("alt", "Bowl of egusi soup").attach("image", await png(), "d.png").expect(200);
    expect(withImage.body.data.image.alt).toBe("Bowl of egusi soup");
    await request(app).delete(`${D}/${id}/dishes/${dish.id}/image`).set(auth(owner.token)).expect(200);
  });

  it("rejects stale edits with VERSION_CONFLICT", async () => {
    const owner = await registerUser(app);
    const { id, version } = (await register(owner.token, { name: "Stale" }).expect(201)).body.data;
    await request(app).patch(`${D}/${id}`).set(auth(owner.token)).send({ version, tagline: "First" }).expect(200);
    const stale = await request(app).patch(`${D}/${id}`).set(auth(owner.token)).send({ version, tagline: "Second" }).expect(409);
    expect(stale.body.error.code).toBe("VERSION_CONFLICT");
    const dish = await addDish(owner.token, id);
    await request(app).patch(`${D}/${id}/dishes/${dish.id}`).set(auth(owner.token)).send({ version: dish.version, price: "₦2,500" }).expect(200);
    await request(app).patch(`${D}/${id}/dishes/${dish.id}`).set(auth(owner.token)).send({ version: dish.version, price: "₦3,000" }).expect(409);
  });
});

describe("migration of listings created before the directory", () => {
  it("converts old listings and sends them to the review queue", async () => {
    const owner = await registerUser(app);
    const { insertedId } = await Vendor.collection.insertOne({
      owner: owner.user.id && new (await import("mongoose")).default.Types.ObjectId(owner.id),
      name: "Old Listing",
      slug: "old-listing",
      kind: "cook",
      city: "Abidjan",
      country: "Ivory Coast",
      contact: "WhatsApp 0700",
      description: "Old",
      verification: { status: "verified" },
      status: "active",
      dishCount: 1,
    });
    const unknown = await Vendor.collection.insertOne({ owner: insertedId, name: "Nowhere", slug: "nowhere", kind: "market", city: "X", country: "Atlantis", status: "active" });
    await VendorDish.collection.insertOne({ vendor: insertedId, name: "Attiéké", allergens: [], notes: "Ask about fish" });

    const first = await migrateVendors();
    expect(first).toEqual({ vendors: 2, dishes: 1 });
    expect(await migrateVendors()).toEqual({ vendors: 0, dishes: 0 });

    const v = await Vendor.findById(insertedId).lean();
    expect(v).toMatchObject({ type: "home_cook", country: "CI", showAddress: false, contact: { notes: "WhatsApp 0700" }, listing: { status: "pending" }, identity: { status: "pending" } });
    expect(v.kind).toBeUndefined();
    expect((await Vendor.findById(unknown.insertedId).lean()).listing.status).toBe("draft");
    const d = await VendorDish.findOne({ vendor: insertedId }).lean();
    expect(d).toMatchObject({ allergenDeclaration: "not_provided", allergenNotes: "Ask about fish", claims: { status: "vendor_declared" } });
    await request(app).get(`${V}/old-listing`).expect(404); // not public until reviewed
  });
});
