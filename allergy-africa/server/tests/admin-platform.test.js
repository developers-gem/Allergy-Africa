import request from "supertest";
import { describe, expect, it } from "vitest";
import { createLogger } from "../src/lib/logger.js";
import { csvCell } from "../src/lib/csv.js";
import { createAiGateway } from "../src/modules/ai/ai.gateway.js";
import { AiAnalysis } from "../src/modules/ai/ai.model.js";
import { AuditLog } from "../src/modules/audit/audit.model.js";
import { Dish } from "../src/modules/dishes/dish.model.js";
import { Notification } from "../src/modules/notifications/notification.model.js";
import { AllergyProfile } from "../src/modules/personal/allergyProfile.model.js";
import { SavedItem } from "../src/modules/personal/savedItem.model.js";
import { clearSettingsCache } from "../src/modules/platform/settings.service.js";
import { PlatformSettings } from "../src/modules/platform/settings.model.js";
import { User } from "../src/modules/users/user.model.js";
import { auth, buildApp, flushEmails, registerUser, testConfig, tokenFromEmail, useTestDatabase } from "./helpers.js";

useTestDatabase();
const app = buildApp();
const A = "/api/v1/admin";

const get = (token, path, status = 200) => request(app).get(`${A}${path}`).set(auth(token)).expect(status);
const post = (token, path, body, status = 200) => request(app).post(`${A}${path}`).set(auth(token)).send(body).expect(status);
const put = (token, path, body, status = 200) => request(app).put(`${A}${path}`).set(auth(token)).send(body).expect(status);
const del = (token, path, body, status = 200) => request(app).delete(`${A}${path}`).set(auth(token)).send(body).expect(status);

async function resetSettings() {
  await PlatformSettings.deleteMany({});
  clearSettingsCache();
}

describe("admin dashboard", () => {
  it("counts real records, shows each role only its blocks, and is closed to members", async () => {
    const member = await registerUser(app);
    const moderator = await registerUser(app, { role: "moderator" });
    const editor = await registerUser(app, { role: "content_editor" });
    const adminUser = await registerUser(app, { role: "admin" });

    await get(member.token, "/dashboard", 403);
    await request(app).get(`${A}/dashboard`).expect(401);

    const before = (await get(adminUser.token, "/dashboard")).body.data;
    expect(before.users.total).toBe(await User.countDocuments());
    expect(before.content.dishes.total).toBe(await Dish.countDocuments());
    expect(before.content.dishes.published).toBe(await Dish.countDocuments({ status: "published" }));
    expect(before.scopes).toMatchObject({ users: true, ai: true, vendors: true, community: true, content: true, translations: true, feedback: true });
    expect(before.translations.byStatus).toHaveProperty("approved");
    expect(before.series.days).toHaveLength(30);

    // A new member shows up at once: the numbers come from the database, not a fixture.
    await registerUser(app);
    const after = (await get(adminUser.token, "/dashboard")).body.data;
    expect(after.users.total).toBe(before.users.total + 1);
    expect(after.users.newInRange).toBe(before.users.newInRange + 1);
    const today = new Date().toISOString().slice(0, 10);
    expect(after.series.days.find((d) => d.day === today).registrations).toBeGreaterThanOrEqual(1);

    // Moderators see community, vendors, reports and feedback; never users or AI usage.
    const mod = (await get(moderator.token, "/dashboard")).body.data;
    expect(mod.users).toBeUndefined();
    expect(mod.ai).toBeUndefined();
    expect(mod.content).toBeUndefined();
    expect(mod.community).toBeDefined();
    expect(mod.reports).toBeDefined();
    expect(mod.series.metrics).not.toContain("registrations");
    const ed = (await get(editor.token, "/dashboard")).body.data;
    expect(ed.content).toBeDefined();
    expect(ed.users).toBeUndefined();

    // Date range, validated.
    const ranged = (await get(adminUser.token, "/dashboard?from=2026-01-01&to=2026-01-07")).body.data;
    expect(ranged.range).toEqual({ from: "2026-01-01", to: "2026-01-07" });
    expect(ranged.series.days).toHaveLength(7);
    await get(adminUser.token, "/dashboard?from=2026-02-01&to=2026-01-01", 400);
    await get(adminUser.token, "/dashboard?from=yesterday", 400);

    // The daily CSV report needs analytics:view (admins), and is audited.
    await get(moderator.token, "/dashboard/report.csv", 403);
    const csv = await get(adminUser.token, `/dashboard/report.csv?from=${today}&to=${today}`);
    expect(csv.headers["content-type"]).toMatch(/text\/csv/);
    expect(csv.text).toContain("Date,New registrations,AI analyses,AI cost");
    expect(csv.text).toContain(today);
    expect(await AuditLog.exists({ action: "admin.data_exported", actor: adminUser.id, "details.dataset": "daily-report" })).toBeTruthy();
  });
});

describe("user management", () => {
  it("creates accounts by invitation, within the creator's rank", async () => {
    const adminUser = await registerUser(app, { role: "admin" });
    const owner = await registerUser(app, { role: "super_admin" });
    const moderator = await registerUser(app, { role: "moderator" });

    await post(moderator.token, "/users", { email: "x@example.com", displayName: "X" }, 403); // not an administrator
    expect((await post(adminUser.token, "/users", { email: "new.admin@example.com", displayName: "New Admin", role: "admin" }, 403)).body.error.message).toMatch(/super administrator/);

    const created = (await post(adminUser.token, "/users", { email: "New.Mod@Example.com", displayName: "New Moderator", role: "moderator" }, 201)).body.data;
    expect(created).toMatchObject({ email: "new.mod@example.com", role: "moderator", status: "active", emailVerified: false, createdByStaff: true });
    await post(adminUser.token, "/users", { email: "new.mod@example.com", displayName: "Again" }, 409);
    expect(await AuditLog.exists({ action: "admin.user_created", actor: adminUser.id, target: created.id })).toBeTruthy();

    // The invitation is the only way in: choose a password, which also confirms the address.
    await flushEmails();
    expect(app.mailer.lastTo("new.mod@example.com").subject).toMatch(/account is ready/);
    const token = tokenFromEmail(app, "new.mod@example.com", "/reset-password");
    await request(app).post("/api/v1/auth/reset-password").send({ token, password: "a-brand-new-passphrase" }).expect(200);
    const login = await request(app).post("/api/v1/auth/login").send({ email: "new.mod@example.com", password: "a-brand-new-passphrase" }).expect(200);
    expect(login.body.data.user).toMatchObject({ role: "moderator", emailVerified: true });
    await post(adminUser.token, `/users/${created.id}/resend-invite`, {}, 409); // already signed in

    // Super admins can create administrators.
    const newAdmin = (await post(owner.token, "/users", { email: "second.admin@example.com", displayName: "Second Admin", role: "admin" }, 201)).body.data;
    expect(newAdmin.role).toBe("admin");
    await post(owner.token, `/users/${newAdmin.id}/resend-invite`, {});
  });

  it("filters, exports to CSV and applies bulk actions with the single-account checks", async () => {
    const adminUser = await registerUser(app, { role: "admin" });
    const otherAdmin = await registerUser(app, { role: "admin" });
    const a = await registerUser(app, { displayName: "=HYPERLINK(\"http://evil.test\")" });
    const b = await registerUser(app, { verified: false });

    const unverified = (await get(adminUser.token, `/users?verified=false&q=${encodeURIComponent(b.email)}`)).body;
    expect(unverified.data.map((u) => u.id)).toEqual([b.id]);
    const today = new Date().toISOString().slice(0, 10);
    expect((await get(adminUser.token, `/users?from=${today}&role=user&limit=100`)).body.data.map((u) => u.id)).toEqual(expect.arrayContaining([a.id, b.id]));
    expect((await get(adminUser.token, "/users?from=2020-01-01&to=2020-01-02")).body.data).toEqual([]);

    // CSV export: formulas are neutralised, the export is audited, and only user:manage may export.
    const csv = await get(adminUser.token, `/users/export.csv?q=${encodeURIComponent(a.email)}`);
    expect(csv.headers["content-disposition"]).toMatch(/attachment; filename="allergy-africa-users-/);
    expect(csv.text).toContain(`"'=HYPERLINK(""http://evil.test"")"`);
    expect(csv.headers["x-export-rows"]).toBe("1");
    await get((await registerUser(app, { role: "moderator" })).token, "/users/export.csv", 403);
    expect(csvCell("-2")).toBe("-2");
    expect(csvCell("+SUM(A1)")).toBe("'+SUM(A1)");
    expect(csvCell("@cmd")).toBe("'@cmd");

    // Bulk: the other admin and the actor themself are refused one by one; members are suspended.
    const res = (await post(adminUser.token, "/users/bulk", { ids: [a.id, b.id, otherAdmin.id, adminUser.id], action: "suspend", reason: "Spam wave" })).body.data;
    expect(res.succeeded).toBe(2);
    expect(res.results.filter((r) => !r.ok).map((r) => r.id).sort()).toEqual([otherAdmin.id, adminUser.id].sort());
    expect((await User.findById(a.id).lean()).status).toBe("suspended");
    await request(app).get("/api/v1/users/me").set(auth(a.token)).expect(401); // sessions ended
    await post(adminUser.token, "/users/bulk", { ids: [a.id, b.id], action: "restore" });
    expect((await User.findById(b.id).lean()).status).toBe("active");
    expect(await AuditLog.exists({ action: "admin.users_bulk_action", actor: adminUser.id })).toBeTruthy();
    await post(adminUser.token, "/users/bulk", { ids: [a.id], action: "delete" }, 400); // not a bulk action
  });

  it("lets only super admins delete accounts, erasing personal data and keeping an audit trail", async () => {
    const adminUser = await registerUser(app, { role: "admin" });
    const owner = await registerUser(app, { role: "super_admin" });
    const member = await registerUser(app);
    await request(app).put("/api/v1/users/me/allergy-profile").set(auth(member.token)).send({ entries: [{ allergen: "peanut" }] }).expect(200);
    const dish = await Dish.findOne({ status: "published" }).lean();
    await request(app).put(`/api/v1/users/me/saved/dish/${dish._id}`).set(auth(member.token)).expect(200);

    // Calling the API directly doesn't help an administrator: user:delete is checked on the server.
    await del(adminUser.token, `/users/${member.id}`, { confirmEmail: member.email, reason: "Asked to be forgotten" }, 403);
    await del(owner.token, `/users/${member.id}`, { confirmEmail: "wrong@example.com", reason: "Asked to be forgotten" }, 400);
    await del(owner.token, `/users/${member.id}`, { confirmEmail: member.email, reason: "no" }, 400);
    await del(owner.token, `/users/${member.id}`, { confirmEmail: member.email, reason: "Asked to be forgotten" });

    const gone = await User.findById(member.id).lean();
    expect(gone).toMatchObject({ status: "deleted", displayName: "Deleted member", allergenProfile: [] });
    expect(gone.email).not.toBe(member.email);
    expect(await AllergyProfile.countDocuments({ user: member.id })).toBe(0);
    expect(await SavedItem.countDocuments({ user: member.id })).toBe(0);
    await request(app).post("/api/v1/auth/login").send({ email: member.email, password: member.password }).expect(401);
    expect(await AuditLog.exists({ action: "admin.user_deleted", actor: owner.id, target: member.id, "details.reason": "Asked to be forgotten" })).toBeTruthy();
    // Hidden from lists unless asked for, and can't be changed any more.
    expect((await get(owner.token, "/users?limit=100")).body.data.map((u) => u.id)).not.toContain(member.id);
    expect((await get(owner.token, "/users?status=deleted&limit=100")).body.data.map((u) => u.id)).toContain(member.id);
    await request(app).patch(`${A}/users/${member.id}/status`).set(auth(owner.token)).send({ status: "active" }).expect(409);
  });

  it("describes roles and permissions, and which roles the viewer may grant", async () => {
    const adminUser = await registerUser(app, { role: "admin" });
    const owner = await registerUser(app, { role: "super_admin" });
    const roles = (await get(adminUser.token, "/roles")).body.data;
    const byRole = Object.fromEntries(roles.roles.map((r) => [r.role, r]));
    expect(byRole.moderator).toMatchObject({ label: "Moderator", assignable: true });
    expect(byRole.moderator.permissions).toContain("moderation:manage");
    expect(byRole.admin.assignable).toBe(false);
    expect(byRole.super_admin.permissions).toContain("system:configure");
    expect(byRole.admin.permissions).not.toContain("system:configure");
    expect(roles.permissions.find((p) => p.key === "user:delete").label).toMatch(/delete/i);
    expect((await get(owner.token, "/roles")).body.data.roles.find((r) => r.role === "admin").assignable).toBe(true);
    await get((await registerUser(app, { role: "moderator" })).token, "/roles", 403);
  });
});

describe("platform settings", () => {
  it("are changed only by super admins, audited, and enforced on the server", async () => {
    await resetSettings();
    const owner = await registerUser(app, { role: "super_admin" });
    const adminUser = await registerUser(app, { role: "admin" });
    const moderator = await registerUser(app, { role: "moderator" });
    const member = await registerUser(app);

    const current = (await get(adminUser.token, "/settings")).body.data;
    expect(current).toMatchObject({ registrationOpen: true, communityPostingOpen: true, aiChecksEnabled: true, version: 0 });
    await put(adminUser.token, "/settings", { registrationOpen: false }, 403); // admins can read, not change
    await get(moderator.token, "/settings", 403);

    const updated = (
      await put(owner.token, "/settings", {
        version: 0,
        registrationOpen: false,
        communityPostingOpen: false,
        announcement: { active: true, message: "Scheduled maintenance on Sunday.", tone: "warning", link: "/learn" },
      })
    ).body.data;
    expect(updated).toMatchObject({ registrationOpen: false, communityPostingOpen: false, version: 1, updatedBy: { id: owner.id } });
    await put(owner.token, "/settings", { version: 0, aiChecksEnabled: false }, 409); // stale version
    await put(owner.token, "/settings", { announcement: { link: "https://evil.test" } }, 400); // site paths only
    const entry = await AuditLog.findOne({ action: "platform.settings_updated", actor: owner.id }).lean();
    expect(entry.details.changes.registrationOpen).toEqual({ from: true, to: false });

    const pub = (await request(app).get("/api/v1/settings/public").expect(200)).body.data;
    expect(pub).toMatchObject({ registrationOpen: false, communityPostingOpen: false, announcement: { message: "Scheduled maintenance on Sunday.", tone: "warning", link: "/learn" } });

    // Enforced: sign-ups closed; members can't post, moderators still can.
    const signup = await request(app).post("/api/v1/auth/register").send({ email: "late@example.com", password: "correct-horse-battery", displayName: "Late" }).expect(403);
    expect(signup.body.error.code).toBe("REGISTRATION_CLOSED");
    const ask = (token) => request(app).post("/api/v1/questions").set(auth(token)).send({ title: "Is there peanut in suya spice usually?", language: "en", category: "dish" });
    expect((await ask(member.token).expect(403)).body.error.code).toBe("COMMUNITY_POSTING_PAUSED");
    await ask(moderator.token).expect(201);

    await put(owner.token, "/settings", { registrationOpen: true, communityPostingOpen: true, announcement: { active: false } });
    await ask(member.token).expect(201);
    expect((await request(app).get("/api/v1/settings/public")).body.data.announcement).toBeNull();
    await resetSettings();
  });

  it("can switch AI off and set a spending limit", async () => {
    await resetSettings();
    const fetchImpl = async () => Response.json({ choices: [] });
    const config = testConfig({ AI_PROVIDER: "lovable", AI_GATEWAY_BASE_URL: "https://gateway.test/v1", AI_GATEWAY_API_KEY: "test-key", AI_MODEL: "m" });
    const ai = buildApp({ config, gateway: createAiGateway(config.ai, { fetchImpl, logger: createLogger("silent") }) });
    const owner = await registerUser(ai, { role: "super_admin" });
    expect((await request(ai).get("/api/v1/ai/status")).body.data.configured).toBe(true);
    await request(ai).put(`${A}/settings`).set(auth(owner.token)).send({ aiChecksEnabled: false, aiDailyCostLimit: 5 }).expect(200);
    expect((await request(ai).get("/api/v1/ai/status")).body.data).toMatchObject({ configured: false, disabled: true });
    const res = await request(ai).post("/api/v1/ai/analyze").send({ mode: "dish_name", text: "egusi soup" }).expect(503);
    expect(res.body.error.code).toBe("AI_DISABLED");
    expect((await request(ai).get(`${A}/settings`).set(auth(owner.token))).body.data.aiDailyCostLimit).toBe(5);
    await resetSettings();
  });
});

describe("user feedback", () => {
  it("is sent by visitors and members, and handled only by staff with feedback:manage", async () => {
    const member = await registerUser(app);
    const moderator = await registerUser(app, { role: "moderator" });
    const editor = await registerUser(app, { role: "content_editor" });
    await request(app).post("/api/v1/feedback").send({ category: "bug", message: "short" }).expect(400);
    await request(app).post("/api/v1/feedback").send({ category: "bug", message: "The search box loses my text.", page: "https://evil.test" }).expect(400);
    const guest = (await request(app).post("/api/v1/feedback").send({ category: "content_error", message: "Egusi page lists the wrong region.", page: "/dishes/egusi-soup", email: "visitor@example.com" }).expect(201)).body.data;
    await request(app).post("/api/v1/feedback").set(auth(member.token)).send({ category: "suggestion", message: "Please add Amharic dish names.", email: "ignored@example.com" }).expect(201);

    await get(editor.token, "/feedback", 403);
    await get(member.token, "/feedback", 403);
    const list = (await get(moderator.token, "/feedback?status=new&limit=50")).body;
    const g = list.data.find((f) => f.id === guest.id);
    expect(g).toMatchObject({ category: "content_error", page: "/dishes/egusi-soup", from: { guest: true, email: "visitor@example.com" } });
    const m = list.data.find((f) => f.message.startsWith("Please add Amharic"));
    expect(m.from).toMatchObject({ guest: false, email: member.email, displayName: member.displayName });

    const changed = (await request(app).patch(`${A}/feedback/${guest.id}`).set(auth(moderator.token)).send({ status: "resolved", staffNotes: "Fixed the region." }).expect(200)).body.data;
    expect(changed).toMatchObject({ status: "resolved", staffNotes: "Fixed the region.", handledBy: { id: moderator.id } });
    expect((await post(moderator.token, "/feedback/bulk", { ids: [m.id], status: "in_review" })).body.data.updated).toBe(1);
    const csv = await get(moderator.token, "/feedback/export.csv?status=resolved");
    expect(csv.text).toContain("Egusi page lists the wrong region.");
    await del(moderator.token, `/feedback/${guest.id}`, undefined, 204);
    expect(await AuditLog.exists({ action: "feedback.deleted", actor: moderator.id })).toBeTruthy();
  });
});

describe("announcements", () => {
  it("reach the chosen audience in-app, skip members who muted them, and can be withdrawn", async () => {
    const adminUser = await registerUser(app, { role: "admin" });
    const moderator = await registerUser(app, { role: "moderator" });
    const editor = await registerUser(app, { role: "content_editor" });
    const quiet = await registerUser(app, { role: "content_editor" });
    await request(app).put("/api/v1/notifications/preferences").set(auth(quiet.token)).send({ announcement: false }).expect(200);

    await post(moderator.token, "/announcements", { title: "Hello", audience: { type: "all" } }, 403);
    await post(adminUser.token, "/announcements", { title: "Hi", audience: { type: "roles", roles: [] } }, 400);
    expect((await post(adminUser.token, "/announcements/preview", { audience: { type: "roles", roles: ["content_editor"] } })).body.data.recipients).toBe(await User.countDocuments({ role: "content_editor", status: "active", mutedNotifications: { $ne: "announcement" } }));

    const sent = (await post(adminUser.token, "/announcements", { title: "New review guidelines", body: "Please read them before reviewing.", link: "/learn", audience: { type: "roles", roles: ["content_editor"] } }, 201)).body.data;
    expect(sent.recipients).toBeGreaterThanOrEqual(1);
    const inbox = (await request(app).get("/api/v1/notifications").set(auth(editor.token)).expect(200)).body.data;
    expect(inbox[0]).toMatchObject({ type: "announcement", text: "New review guidelines", data: { body: "Please read them before reviewing.", link: "/learn" } });
    expect(await Notification.countDocuments({ user: quiet.id, type: "announcement" })).toBe(0);
    expect(await Notification.countDocuments({ user: moderator.id, type: "announcement" })).toBe(0);

    const withdrawn = (await del(adminUser.token, `/announcements/${sent.id}`)).body.data;
    expect(withdrawn.withdrawnAt).toBeTruthy();
    expect(await Notification.countDocuments({ type: "announcement", "data.announcement": sent.id })).toBe(0);
    await del(adminUser.token, `/announcements/${sent.id}`, undefined, 409);
    expect((await get(adminUser.token, "/announcements")).body.data[0]).toMatchObject({ id: sent.id, sentBy: { id: adminUser.id } });
  });
});

describe("reports, content, community and vendor tools", () => {
  it("lists every report a moderator may handle, exports it, and refuses other staff", async () => {
    const author = await registerUser(app);
    const reporter = await registerUser(app);
    const moderator = await registerUser(app, { role: "moderator" });
    const editor = await registerUser(app, { role: "content_editor" });
    const q = (await request(app).post("/api/v1/questions").set(auth(author.token)).send({ title: "Which brands of ogiri contain sesame?", language: "en", category: "ingredient" }).expect(201)).body.data;
    await request(app).post("/api/v1/community/reports").set(auth(reporter.token)).send({ targetType: "question", targetId: q.id, reason: "spam", details: "Advertising." }).expect(201);

    await get(editor.token, "/reports", 403);
    const list = (await get(moderator.token, "/reports?source=all")).body;
    expect(list.meta.sources).toEqual(["community", "vendor"]);
    expect(list.data.find((r) => r.target === "Which brands of ogiri contain sesame?" || r.details === "Advertising.")).toMatchObject({ source: "community", reason: "spam", link: `/admin/community/posts/question/${q.id}` });
    const csv = await get(moderator.token, "/reports/export.csv?source=community");
    expect(csv.text).toContain("Advertising.");
  });

  it("bulk-changes content status with the publish permission and exports content", async () => {
    const editor = await registerUser(app, { role: "content_editor" });
    const adminUser = await registerUser(app, { role: "admin" });
    const ids = (await Dish.find({ status: "published" }).limit(2).select("_id").lean()).map((d) => String(d._id));
    const res = (await post(adminUser.token, "/content/dishes/bulk-status", { ids, status: "in_review" })).body.data;
    expect(res.succeeded).toBe(2);
    expect(await Dish.countDocuments({ _id: { $in: ids }, status: "in_review" })).toBe(2);
    expect(await AuditLog.countDocuments({ action: "content.status_changed", actor: adminUser.id })).toBeGreaterThanOrEqual(2);
    await post(adminUser.token, "/content/dishes/bulk-status", { ids, status: "published" });
    const csv = await get(editor.token, "/content/dishes/export.csv?status=published");
    expect(csv.text.split("\r\n")[0]).toBe("﻿ID,Name,Slug,Status,Verification,Last expert review,Created,Updated");
    await get((await registerUser(app, { role: "moderator" })).token, "/content/dishes/export.csv", 403);
  });

  it("approves held posts in bulk and exports questions and vendors", async () => {
    const author = await registerUser(app);
    const moderator = await registerUser(app, { role: "moderator" });
    const held = [];
    for (const title of ["Jollof rice at my local spot, any concerns?", "Egusi soup at the market stall, any concerns?"]) {
      const body = "Jollof rice is safe for people with peanut allergy.";
      held.push((await request(app).post("/api/v1/questions").set(auth(author.token)).send({ title, body, language: "en", category: "dish" }).expect(201)).body.data);
    }
    expect(held.every((h) => h.status === "pending")).toBe(true);
    const res = (await post(moderator.token, "/community/bulk", { type: "question", ids: held.map((h) => h.id), action: "approve" })).body.data;
    expect(res.succeeded).toBe(2);
    const csv = await get(moderator.token, "/community/questions/export.csv?status=published");
    expect(csv.text).toContain("Jollof rice at my local spot, any concerns?");
    const vendors = await get(moderator.token, "/vendors/export.csv");
    expect(vendors.text.split("\r\n")[0]).toContain("Listing");
  });
});

describe("AI analysis history and audit log", () => {
  it("shows staff the analyses, audits each full view, and limits deletion and exports", async () => {
    const member = await registerUser(app);
    const adminUser = await registerUser(app, { role: "admin" });
    const moderator = await registerUser(app, { role: "moderator" });
    const doc = await AiAnalysis.create({ user: member.id, mode: "dish_name", text: "My private question about egusi soup and my peanut allergy", answerLanguage: "en", result: { identifiedDish: "Egusi soup", allergens: [{ allergen: "peanut", name: "Peanut", likelihood: "high" }] }, model: "m", provider: "p", promptVersion: "v" });

    await get(moderator.token, "/ai/analyses", 403);
    const list = (await get(adminUser.token, `/ai/analyses?user=${member.id}`)).body.data;
    expect(list[0]).toMatchObject({ id: String(doc._id), identifiedDish: "Egusi soup", highLikelihood: ["Peanut"], user: { id: member.id } });
    expect(list[0].excerpt.length).toBeLessThanOrEqual(100);
    const csv = await get(adminUser.token, `/ai/analyses/export.csv?user=${member.id}`);
    expect(csv.text).toContain("Egusi soup");
    expect(csv.text).not.toContain("private question"); // the export never has what people typed

    const full = (await get(adminUser.token, `/ai/analyses/${doc._id}`)).body.data;
    expect(full.text).toMatch(/private question/);
    expect(await AuditLog.exists({ action: "admin.ai_analysis_viewed", actor: adminUser.id, target: member.id })).toBeTruthy();
    await del(adminUser.token, `/ai/analyses/${doc._id}`, { reason: "no" }, 400);
    await del(adminUser.token, `/ai/analyses/${doc._id}`, { reason: "Contains someone else's details" }, 204);
    expect(await AiAnalysis.exists({ _id: doc._id })).toBeNull();

    const usage = await get(adminUser.token, "/ai/usage/export.csv?days=7");
    expect(usage.text.split("\r\n")[0]).toContain("Operation");
    expect((await get(adminUser.token, "/ai/usage?from=2026-01-01&to=2026-01-31")).body.data.until).toBe("2026-02-01T00:00:00.000Z");
  });

  it("filters the audit log by action family and date, and exports it with IP addresses", async () => {
    const adminUser = await registerUser(app, { role: "admin" });
    const member = await registerUser(app);
    await request(app).patch(`${A}/users/${member.id}/status`).set(auth(adminUser.token)).send({ status: "suspended", reason: "Test" }).expect(200);
    const today = new Date().toISOString().slice(0, 10);
    const res = (await get(adminUser.token, `/audit-logs?prefix=admin.&from=${today}&user=${member.id}`)).body.data;
    expect(res.every((e) => e.action.startsWith("admin."))).toBe(true);
    expect(res.map((e) => e.action)).toContain("admin.status_changed");
    expect((await get(adminUser.token, "/audit-logs?from=2020-01-01&to=2020-01-01")).body.data).toEqual([]);
    expect((await get(adminUser.token, "/audit-logs/actions")).body.data).toContain("admin.status_changed");
    const csv = await get(adminUser.token, `/audit-logs/export.csv?user=${member.id}`);
    expect(csv.text.split("\r\n")[0]).toContain("IP address");
    expect(csv.text).toContain("admin.status_changed");
    await get((await registerUser(app, { role: "moderator" })).token, "/audit-logs/export.csv", 403);
  });
});
