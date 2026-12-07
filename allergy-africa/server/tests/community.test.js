import request from "supertest";
import { describe, expect, it } from "vitest";
import { createLogger } from "../src/lib/logger.js";
import { createAiGateway } from "../src/modules/ai/ai.gateway.js";
import { AiUsageLog } from "../src/modules/ai/ai.model.js";
import { AuditLog } from "../src/modules/audit/audit.model.js";
import { migrateCommunity } from "../src/modules/community/community.migrate.js";
import { Answer, PostRevision, Question } from "../src/modules/community/community.model.js";
import { screenText } from "../src/modules/community/community.screen.js";
import { Notification } from "../src/modules/notifications/notification.model.js";
import { User } from "../src/modules/users/user.model.js";
import { auth, buildApp, registerUser, testConfig, useTestDatabase } from "./helpers.js";

useTestDatabase();
const app = buildApp();

const ask = (token, body = {}, status = 201) =>
  request(app)
    .post("/api/v1/questions")
    .set(auth(token))
    .send({ title: "Does egusi soup usually contain crayfish?", language: "en", category: "dish", ...body })
    .expect(status);
const answer = (token, qid, body, status = 201, a = app) => request(a).post(`/api/v1/questions/${qid}/answers`).set(auth(token)).send({ body }).expect(status);
const notificationsOf = (userId, type) => Notification.find({ user: userId, ...(type ? { type } : {}) }).lean();
const moderate = (token, type, id, body, status = 200) => request(app).post(`/api/v1/admin/community/posts/${type}/${id}/moderate`).set(auth(token)).send(body).expect(status);

describe("screening of food-safety claims", () => {
  it("holds safety claims, dangerous myths and links, and highlights uncertain claims", () => {
    const kinds = (t) => screenText(t).flags.map((f) => f.kind);
    expect(kinds("Jollof rice is safe for people with peanut allergy.")).toEqual(["safety_claim"]);
    expect(kinds("Cooking groundnuts destroys the allergen.")).toEqual(["dangerous_myth"]);
    expect(kinds("A little crayfish won't hurt him.")).toEqual(["dangerous_myth"]);
    expect(kinds("You don't need to carry an EpiPen for a mild allergy.")).toEqual(["dangerous_myth"]);
    expect(kinds("I think there's no peanut in jollof.")).toEqual(["uncertain"]);
    expect(kinds("See https://example.com")).toEqual(["links"]);
    // Cautionary wording isn't flagged.
    expect(kinds("It is not safe to assume there is no shellfish. Nothing is guaranteed, so ask the cook.")).toEqual([]);
    expect(kinds("Egusi usually contains crayfish.")).toEqual([]);
    expect(screenText("Jollof is safe for nut allergy. I think they never add peanuts.").hold).toEqual(["safety_claim"]);
  });

  it("previews screening of a draft without posting it", async () => {
    const res = await request(app).post("/api/v1/community/screen").send({ text: "It's totally safe to eat. Probably no crayfish in it." }).expect(200);
    expect(res.body.data.hold).toEqual(["safety_claim"]);
    expect(res.body.data.flags.map((f) => f.kind)).toEqual(["safety_claim", "uncertain"]);
  });
});

describe("questions, answers, comments, likes and saves", () => {
  it("runs a discussion end to end and notifies the people involved", async () => {
    await request(app).post("/api/v1/questions").send({ title: "Is there crayfish in ofe nsala?", language: "ig" }).expect(401);
    const asker = await registerUser(app);
    const answerer = await registerUser(app);
    const reader = await registerUser(app);

    const q = (await ask(asker.token, { body: "Asking for my son, who is allergic to shellfish.", dish: "egusi-soup", allergens: ["shellfish"] })).body.data;
    expect(q).toMatchObject({ status: "published", category: "dish", language: { code: "en", name: "English" }, links: { dish: { slug: "egusi-soup" }, allergens: [{ slug: "shellfish" }] }, canEdit: true, answerCount: 0 });

    await request(app).put(`/api/v1/questions/${q.id}/save`).set(auth(reader.token)).expect(200);
    const a = (await answer(answerer.token, q.id, "Usually yes: most cooks add ground crayfish. Ask the cook every time.")).body.data;
    expect(a).toMatchObject({ status: "published", origin: "human", ai: null, likeCount: 0, canLike: false });

    // Comments and likes.
    const c = (await request(app).post(`/api/v1/answers/${a.id}/comments`).set(auth(asker.token)).send({ body: "Thank you, that helps." }).expect(201)).body.data;
    expect(c).toMatchObject({ status: "published", answerId: a.id });
    await request(app).put(`/api/v1/answers/${a.id}/like`).set(auth(answerer.token)).expect(403); // own answer
    expect((await request(app).put(`/api/v1/answers/${a.id}/like`).set(auth(asker.token)).expect(200)).body.data).toEqual({ liked: true, likeCount: 1 });
    expect((await request(app).put(`/api/v1/answers/${a.id}/like`).set(auth(asker.token)).expect(200)).body.data.likeCount).toBe(1); // idempotent
    await request(app).put(`/api/v1/answers/${a.id}/like`).set(auth(reader.token)).expect(200);

    const detail = (await request(app).get(`/api/v1/questions/${q.id}`).set(auth(asker.token)).expect(200)).body;
    expect(detail.data).toMatchObject({ answerCount: 1, commentCount: 1, likeTotal: 2, saveCount: 1, saved: false });
    expect(detail.data.answers[0]).toMatchObject({ id: a.id, likeCount: 2, liked: true, commentCount: 1, comments: [{ id: c.id, body: "Thank you, that helps." }] });
    expect(detail.meta).toMatchObject({ total: 1, answerSort: "helpful" });

    expect((await request(app).delete(`/api/v1/answers/${a.id}/like`).set(auth(reader.token)).expect(200)).body.data).toEqual({ liked: false, likeCount: 1 });

    // Saved discussions.
    const saved = (await request(app).get("/api/v1/questions?saved=true").set(auth(reader.token)).expect(200)).body.data;
    expect(saved.map((x) => x.id)).toEqual([q.id]);
    expect(saved[0].saved).toBe(true);
    await request(app).get("/api/v1/questions?saved=true").expect(401);

    // Notifications: the asker (answer), the answerer (comment, collapsed likes), the reader (saved discussion).
    expect((await notificationsOf(asker.id, "question_answered"))[0]).toMatchObject({ text: q.title });
    expect(await notificationsOf(answerer.id, "answer_commented")).toHaveLength(1);
    const likes = await notificationsOf(answerer.id, "answer_liked");
    expect(likes).toHaveLength(1);
    expect(likes[0].data.count).toBe(2);
    expect(await notificationsOf(reader.id, "saved_question_answered")).toHaveLength(1);
    expect(await notificationsOf(asker.id, "answer_commented")).toHaveLength(0); // own action
  });

  it("validates languages, categories, titles and linked records", async () => {
    const u = await registerUser(app);
    const badLang = await ask(u.token, { language: "xx" }, 400);
    expect(badLang.body.error.details[0].message).toMatch(/Unknown language/);
    await ask(u.token, { title: "Hm" }, 400);
    await ask(u.token, { category: "politics" }, 400);
    expect((await ask(u.token, { dish: "not-a-dish" }, 400)).body.error.details[0].message).toMatch(/No published dish/);
    expect((await ask(u.token, { allergens: ["unicorn"] }, 400)).body.error.details[0].message).toMatch(/Unknown allergens/);
    const unverified = await registerUser(app, { verified: false });
    expect((await ask(unverified.token, {}, 403)).body.error.code).toBe("EMAIL_NOT_VERIFIED");
  });

  it("searches, filters, sorts and paginates discussions", async () => {
    const u = await registerUser(app);
    const other = await registerUser(app);
    const suya = (await ask(u.token, { title: "Is suya spice made with groundnut?", language: "ha", category: "ingredient", allergens: ["peanut"] })).body.data;
    const chin = (await ask(u.token, { title: "Is chin chin usually made with egg?", category: "dish" })).body.data;
    await answer(other.token, chin.id, "Most recipes use egg.");

    expect((await request(app).get("/api/v1/questions?q=suya&language=ha").expect(200)).body.data.map((x) => x.id)).toEqual([suya.id]);
    expect((await request(app).get("/api/v1/questions?q=suya&language=sw").expect(200)).body.data).toHaveLength(0);
    expect((await request(app).get("/api/v1/questions?allergen=peanut&category=ingredient").expect(200)).body.data.map((x) => x.id)).toEqual([suya.id]);
    const unanswered = (await request(app).get(`/api/v1/questions?sort=unanswered&author=${u.id}`).expect(200)).body.data;
    expect(unanswered.map((x) => x.id)).toEqual([suya.id]);
    const trending = (await request(app).get(`/api/v1/questions?sort=trending&author=${u.id}`).expect(200)).body;
    expect(trending.data[0].id).toBe(chin.id); // it has activity
    expect(trending.meta).toMatchObject({ sort: "trending", total: 2 });
    const paged = (await request(app).get(`/api/v1/questions?author=${u.id}&limit=1&page=2`).expect(200)).body;
    expect(paged.meta).toMatchObject({ page: 2, limit: 1, total: 2, totalPages: 2 });
    expect(paged.data[0].id).toBe(suya.id);
    await request(app).get("/api/v1/questions?sort=random").expect(400);
  });

  it("lets authors edit and delete their own posts only", async () => {
    const author = await registerUser(app);
    const stranger = await registerUser(app);
    const mod = await registerUser(app, { role: "moderator" });
    const q = (await ask(author.token, { title: "Is chin chin made with egg?" })).body.data;
    await request(app).patch(`/api/v1/questions/${q.id}`).set(auth(stranger.token)).send({ title: "Hijacked title here" }).expect(403);
    const edited = (await request(app).patch(`/api/v1/questions/${q.id}`).set(auth(author.token)).send({ title: "Is chin chin usually made with egg?", category: "cooking" }).expect(200)).body.data;
    expect(edited).toMatchObject({ title: "Is chin chin usually made with egg?", category: "cooking" });
    expect(edited.editedAt).toBeTruthy();
    expect(await PostRevision.countDocuments({ target: q.id })).toBe(1);

    const a = (await answer(stranger.token, q.id, "Often, yes.")).body.data;
    await request(app).patch(`/api/v1/answers/${a.id}`).set(auth(author.token)).send({ body: "Changed" }).expect(403);
    // Moderators remove posts through moderation, with a reason; not through the author's delete.
    await request(app).delete(`/api/v1/answers/${a.id}`).set(auth(mod.token)).expect(403);
    await request(app).delete(`/api/v1/answers/${a.id}`).set(auth(stranger.token)).expect(204);
    expect((await request(app).get(`/api/v1/questions/${q.id}`)).body.data.answerCount).toBe(0);

    await request(app).delete(`/api/v1/questions/${q.id}`).set(auth(stranger.token)).expect(403);
    await request(app).delete(`/api/v1/questions/${q.id}`).set(auth(author.token)).expect(204);
    await request(app).get(`/api/v1/questions/${q.id}`).expect(404);
  });
});

describe("approval workflow and moderation", () => {
  it("holds a safety claim for approval, hides it from others, and publishes it on approval", async () => {
    const asker = await registerUser(app);
    const answerer = await registerUser(app);
    const mod = await registerUser(app, { role: "moderator" });
    const q = (await ask(asker.token)).body.data;

    const held = (await answer(answerer.token, q.id, "Egusi soup is safe for people with shellfish allergy.")).body.data;
    expect(held).toMatchObject({ status: "pending", moderation: { holdReasons: ["safety_claim"] } });
    expect(held.screening[0]).toMatchObject({ kind: "safety_claim", excerpt: "Egusi soup is safe for people with shellfish allergy." });
    expect((await request(app).get(`/api/v1/questions/${q.id}`).set(auth(asker.token))).body.data.answers).toHaveLength(0);
    expect((await request(app).get(`/api/v1/questions/${q.id}`).set(auth(answerer.token))).body.data.answers[0].status).toBe("pending");
    expect(await notificationsOf(asker.id, "question_answered")).toHaveLength(0);
    expect((await notificationsOf(answerer.id, "moderation"))[0].data).toMatchObject({ action: "held", holdReasons: ["safety_claim"] });

    // The queue, then rejection (a reason is required) and resubmission by editing.
    const queue = (await request(app).get("/api/v1/admin/community/queue?type=answer&view=pending").set(auth(mod.token)).expect(200)).body.data;
    expect(queue.map((x) => x.id)).toContain(held.id);
    await moderate(mod.token, "answer", held.id, { action: "reject" }, 400);
    await moderate(mod.token, "answer", held.id, { action: "reject", reason: "Nobody can promise a dish is safe. Say what it contains instead." });
    const mine = (await request(app).get(`/api/v1/questions/${q.id}`).set(auth(answerer.token))).body.data.answers[0];
    expect(mine).toMatchObject({ status: "rejected", moderation: { reason: "Nobody can promise a dish is safe. Say what it contains instead." } });
    const resubmitted = (await request(app).patch(`/api/v1/answers/${held.id}`).set(auth(answerer.token)).send({ body: "Egusi soup usually contains crayfish, so ask the cook." }).expect(200)).body.data;
    expect(resubmitted).toMatchObject({ status: "pending", moderation: { holdReasons: ["resubmitted"] } });

    await moderate(mod.token, "answer", held.id, { action: "approve" });
    const after = (await request(app).get(`/api/v1/questions/${q.id}`).set(auth(asker.token))).body.data;
    expect(after.answers.map((a) => a.id)).toEqual([held.id]);
    expect(after.answerCount).toBe(1);
    expect(await notificationsOf(asker.id, "question_answered")).toHaveLength(1); // sent on approval
    expect(await AuditLog.countDocuments({ action: { $in: ["community.post_held", "community.rejected", "community.approved"] }, target: answerer.id })).toBe(4);
  });

  it("publishes uncertain claims with highlights, holds links, and never holds moderators", async () => {
    const u = await registerUser(app);
    const mod = await registerUser(app, { role: "moderator" });
    const q = (await ask(u.token)).body.data;
    const uncertain = (await answer(u.token, q.id, "I think there's no crayfish in it, but check.")).body.data;
    expect(uncertain.status).toBe("published");
    expect(uncertain.screening.map((f) => f.kind)).toEqual(["uncertain"]);
    expect((await answer(u.token, q.id, "Read more at https://spam.example")).body.data.moderation.holdReasons).toEqual(["links"]);
    const modAnswer = (await answer(mod.token, q.id, "It is safe to eat, see https://example.org")).body.data;
    expect(modAnswer.status).toBe("published");
    expect(modAnswer.screening.map((f) => f.kind)).toEqual(["safety_claim", "links"]);
  });

  it("hides, restores, edits with a reason, flags misinformation and locks discussions", async () => {
    const author = await registerUser(app);
    const reader = await registerUser(app);
    const mod = await registerUser(app, { role: "moderator" });
    const q = (await ask(author.token)).body.data;
    const a = (await answer(author.token, q.id, "Washing the pot removes the allergen, so shared pots are no problem.")).body.data;
    expect(a.status).toBe("pending"); // a dangerous myth is held
    await moderate(mod.token, "answer", a.id, { action: "approve" });

    // Edit by a moderator: previous text kept, author told why, marked publicly.
    await request(app).patch(`/api/v1/admin/community/posts/answer/${a.id}`).set(auth(mod.token)).send({ body: "Shared pots can carry allergens." }).expect(400);
    const edited = (await request(app).patch(`/api/v1/admin/community/posts/answer/${a.id}`).set(auth(mod.token)).send({ body: "Shared pots can carry allergens, so ask how food is cooked.", reason: "Removed a dangerous claim." }).expect(200)).body.data;
    expect(edited.revisions[0]).toMatchObject({ byModerator: true, reason: "Removed a dangerous claim.", previous: { body: "Washing the pot removes the allergen, so shared pots are no problem." } });
    const pub = (await request(app).get(`/api/v1/questions/${q.id}`)).body.data.answers[0];
    expect(pub).toMatchObject({ body: "Shared pots can carry allergens, so ask how food is cooked.", moderatorEdited: { reason: "Removed a dangerous claim." } });
    expect((await notificationsOf(author.id, "moderation")).map((n) => n.data.action)).toEqual(expect.arrayContaining(["held", "approve", "edit"]));

    // Safety flag shown to every reader with the moderator's note.
    await request(app).post(`/api/v1/admin/community/posts/question/${q.id}/safety`).set(auth(mod.token)).send({ flag: "flagged" }).expect(400);
    await request(app).post(`/api/v1/admin/community/posts/question/${q.id}/safety`).set(auth(mod.token)).send({ flag: "flagged", note: "The title implies a fixed recipe; recipes vary." }).expect(200);
    expect((await request(app).get(`/api/v1/questions/${q.id}`)).body.data.safety).toEqual({ flag: "flagged", note: "The title implies a fixed recipe; recipes vary." });
    await request(app).post(`/api/v1/admin/community/posts/question/${q.id}/safety`).set(auth(mod.token)).send({ flag: "cleared" }).expect(200);
    expect((await request(app).get(`/api/v1/questions/${q.id}`)).body.data.safety).toBeNull();

    // Hide (reason required) and restore.
    await moderate(mod.token, "answer", a.id, { action: "hide" }, 400);
    await moderate(mod.token, "answer", a.id, { action: "hide", reason: "Off topic." });
    expect((await request(app).get(`/api/v1/questions/${q.id}`).set(auth(reader.token))).body.data).toMatchObject({ answerCount: 0, answers: [] });
    expect((await request(app).get(`/api/v1/questions/${q.id}`).set(auth(author.token))).body.data.answers[0]).toMatchObject({ status: "hidden", canEdit: false, moderation: { reason: "Off topic." } });
    await request(app).patch(`/api/v1/answers/${a.id}`).set(auth(author.token)).send({ body: "Trying to edit it back" }).expect(409);
    await moderate(mod.token, "answer", a.id, { action: "restore" });

    // Locking stops new answers and comments.
    await moderate(mod.token, "question", q.id, { action: "lock", reason: "Answered." });
    expect((await answer(reader.token, q.id, "Late answer", 409)).body.error.code).toBe("QUESTION_LOCKED");
    await request(app).post(`/api/v1/answers/${a.id}/comments`).set(auth(reader.token)).send({ body: "Late comment" }).expect(409);
    await moderate(mod.token, "question", q.id, { action: "unlock" });

    const log = (await request(app).get(`/api/v1/admin/community/log?user=${author.id}`).set(auth(mod.token)).expect(200)).body.data.map((e) => e.action);
    expect(log).toEqual(expect.arrayContaining(["community.post_held", "community.approved", "community.edited", "community.safety_flagged", "community.safety_cleared", "community.hidden", "community.restored", "community.locked", "community.unlocked"]));
  });

  it("keeps moderation routes to moderators", async () => {
    const u = await registerUser(app);
    const editor = await registerUser(app, { role: "content_editor" });
    for (const token of [u.token, editor.token]) {
      await request(app).get("/api/v1/admin/community/summary").set(auth(token)).expect(403);
      await request(app).get("/api/v1/admin/community/log").set(auth(token)).expect(403);
    }
    await request(app).get("/api/v1/admin/community/summary").expect(401);
    const admin = await registerUser(app, { role: "admin" });
    const summary = (await request(app).get("/api/v1/admin/community/summary").set(auth(admin.token)).expect(200)).body.data;
    expect(summary).toHaveProperty("pending.total");
    expect(summary).toHaveProperty("reports.high");
  });
});

describe("reports", () => {
  it("files reports, warns readers about reported misinformation, and auto-holds after three reporters", async () => {
    const author = await registerUser(app);
    const [r1, r2, r3] = await Promise.all([registerUser(app), registerUser(app), registerUser(app)]);
    const mod = await registerUser(app, { role: "moderator" });
    const q = (await ask(author.token)).body.data;
    const a = (await answer(author.token, q.id, "Crayfish is a vegetable, so it's fine for shellfish allergy.")).body.data;
    // That sentence wasn't caught by screening (no "safe" wording): readers report it.
    expect(a.status).toBe("published");
    const report = (body, token, status = 201) => request(app).post("/api/v1/community/reports").set(auth(token)).send(body).expect(status);

    await report({ targetType: "answer", targetId: a.id, reason: "dangerous_misinformation" }, author.token, 400); // own post
    const first = (await report({ targetType: "answer", targetId: a.id, reason: "dangerous_misinformation", details: "Crayfish is a shellfish." }, r1.token)).body.data;
    expect(first).toMatchObject({ status: "open", priority: "high" });
    expect((await report({ targetType: "answer", targetId: a.id, reason: "inaccurate" }, r1.token, 409)).body.error.code).toBe("ALREADY_REPORTED");
    expect((await request(app).get(`/api/v1/questions/${q.id}`)).body.data.answers[0].safety).toEqual({ flag: "reported", note: "" });

    await report({ targetType: "answer", targetId: a.id, reason: "inaccurate" }, r2.token);
    expect((await request(app).get(`/api/v1/questions/${q.id}`)).body.data.answers).toHaveLength(1);
    await report({ targetType: "answer", targetId: a.id, reason: "harmful" }, r3.token);
    expect((await request(app).get(`/api/v1/questions/${q.id}`)).body.data.answers).toHaveLength(0); // held after the third reporter
    expect((await Answer.findById(a.id).lean()).moderation.holdReasons).toContain("reports");

    // A user profile can be reported too.
    await report({ targetType: "user", targetId: author.id, reason: "harassment" }, r2.token);

    const list = (await request(app).get("/api/v1/admin/community/reports?status=active").set(auth(mod.token)).expect(200)).body.data;
    const mine = list.filter((r) => r.targetAuthor?.id === author.id);
    expect(mine[0].priority).toBe("high");
    expect(mine).toHaveLength(4);
    const normal = mine.find((r) => r.reason === "inaccurate");
    await request(app).patch(`/api/v1/admin/community/reports/${normal.id}`).set(auth(mod.token)).send({ status: "resolved" }).expect(400);
    await request(app).patch(`/api/v1/admin/community/reports/${normal.id}`).set(auth(mod.token)).send({ status: "in_review" }).expect(200);

    // Hiding the answer resolves its open reports and tells each reporter.
    await moderate(mod.token, "answer", a.id, { action: "hide", reason: "Crayfish is a shellfish. Removed as dangerous misinformation." });
    const after = (await request(app).get("/api/v1/admin/community/reports?status=resolved").set(auth(mod.token)).expect(200)).body.data.filter((r) => r.targetId === a.id);
    expect(after).toHaveLength(3);
    expect(after.every((r) => r.action === "content_hidden")).toBe(true);
    for (const r of [r1, r2, r3]) expect((await notificationsOf(r.id, "report_update"))[0].data.status).toBe("resolved");
    expect((await request(app).get("/api/v1/community/reports/mine").set(auth(r1.token)).expect(200)).body.data[0]).toMatchObject({ status: "resolved", reason: "dangerous_misinformation" });
  });
});

describe("member standing", () => {
  it("premoderates and suspends members, with rank rules, notices and time limits", async () => {
    const member = await registerUser(app);
    const mod = await registerUser(app, { role: "moderator" });
    const otherMod = await registerUser(app, { role: "moderator" });
    const admin = await registerUser(app, { role: "admin" });
    const q = (await ask(admin.token)).body.data;
    const setStanding = (token, id, body, status = 200) => request(app).put(`/api/v1/admin/community/members/${id}/standing`).set(auth(token)).send(body).expect(status);

    await setStanding(mod.token, member.id, { status: "premoderated" }, 400); // reason required
    await setStanding(mod.token, otherMod.id, { status: "suspended", reason: "x" }, 403);
    await setStanding(mod.token, admin.id, { status: "suspended", reason: "x" }, 403);
    await setStanding(mod.token, member.id, { status: "premoderated", reason: "Repeated unsafe advice." });
    expect((await answer(member.token, q.id, "Most cooks add crayfish.")).body.data.moderation.holdReasons).toEqual(["premoderated"]);

    const member2 = await registerUser(app);
    const a = (await answer(member2.token, q.id, "Usually crayfish is added.")).body.data;
    await setStanding(mod.token, member.id, { status: "suspended", reason: "Harassing other members." });
    expect((await answer(member.token, q.id, "Another answer", 403)).body.error.code).toBe("COMMUNITY_SUSPENDED");
    expect((await request(app).put(`/api/v1/answers/${a.id}/like`).set(auth(member.token)).expect(403)).body.error.message).toMatch(/Harassing other members/);
    await request(app).put(`/api/v1/questions/${q.id}/save`).set(auth(member.token)).expect(200); // reading and saving still work
    expect((await request(app).get("/api/v1/users/me").set(auth(member.token))).body.data.user.community).toMatchObject({ status: "suspended", reason: "Harassing other members." });
    expect((await notificationsOf(member.id, "community_standing")).map((n) => n.data.status).sort()).toEqual(["premoderated", "suspended"]);

    // A time-limited suspension lapses on its own.
    await User.updateOne({ _id: member.id }, { "community.until": new Date(Date.now() - 1000) });
    await answer(member.token, q.id, "Back again, and posting carefully.");

    const detail = (await request(app).get(`/api/v1/admin/community/members/${member.id}`).set(auth(mod.token)).expect(200)).body.data;
    expect(detail.history.map((h) => h.action)).toContain("community.standing_changed");
    expect(detail.counts.answers).toBe(2);
  });
});

describe("profiles and notifications", () => {
  it("shows public profiles with stats, and lets members edit their bio", async () => {
    const u = await registerUser(app, { displayName: "Ada Cook" });
    const other = await registerUser(app);
    await request(app).patch("/api/v1/users/me").set(auth(u.token)).send({ bio: "Visit https://spam.example" }).expect(400);
    await request(app).patch("/api/v1/users/me").set(auth(u.token)).send({ bio: "Nigerian home cook; my daughter has a peanut allergy." }).expect(200);
    const q = (await ask(other.token)).body.data;
    const a = (await answer(u.token, q.id, "In my experience most cooks add crayfish.")).body.data;
    await request(app).put(`/api/v1/answers/${a.id}/like`).set(auth(other.token)).expect(200);

    const p = (await request(app).get(`/api/v1/community/users/${u.id}`).expect(200)).body.data;
    expect(p).toMatchObject({ displayName: "Ada Cook", bio: "Nigerian home cook; my daughter has a peanut allergy.", badge: null, stats: { questions: 0, answers: 1, likesReceived: 1 } });
    expect(p.recentAnswers[0]).toMatchObject({ question: { id: q.id } });
    expect(p).not.toHaveProperty("email");
    const activity = (await request(app).get(`/api/v1/community/users/${u.id}/activity?type=answers`).expect(200)).body;
    expect(activity.meta.total).toBe(1);

    const mod = await registerUser(app, { role: "moderator" });
    expect((await request(app).get(`/api/v1/community/users/${mod.id}`).expect(200)).body.data.badge).toBe("Moderator");
    await User.updateOne({ _id: other.id }, { status: "deactivated" });
    await request(app).get(`/api/v1/community/users/${other.id}`).expect(404);
  });

  it("lists, counts, marks and mutes notifications", async () => {
    const asker = await registerUser(app);
    const answerer = await registerUser(app);
    const q = (await ask(asker.token)).body.data;
    await answer(answerer.token, q.id, "Usually yes.");
    await request(app).get("/api/v1/notifications").expect(401);
    const list = (await request(app).get("/api/v1/notifications").set(auth(asker.token)).expect(200)).body;
    expect(list.data[0]).toMatchObject({ type: "question_answered", read: false, questionId: q.id, actor: { displayName: answerer.displayName } });
    expect(list.meta.unread).toBe(1);
    await request(app).post("/api/v1/notifications/read").set(auth(asker.token)).send({}).expect(400);
    expect((await request(app).post("/api/v1/notifications/read").set(auth(asker.token)).send({ ids: [list.data[0].id] }).expect(200)).body.data).toEqual({ marked: 1, unread: 0 });
    expect((await request(app).get("/api/v1/notifications/unread-count").set(auth(asker.token))).body.data.unread).toBe(0);
    // Other people's notifications can't be touched.
    await request(app).delete(`/api/v1/notifications/${list.data[0].id}`).set(auth(answerer.token)).expect(404);

    expect((await request(app).put("/api/v1/notifications/preferences").set(auth(asker.token)).send({ question_answered: false }).expect(200)).body.data).toMatchObject({ question_answered: false, answer_liked: true });
    await answer(answerer.token, q.id, "Also check the stock cubes.");
    expect(await notificationsOf(asker.id, "question_answered")).toHaveLength(1);
    await request(app).put("/api/v1/notifications/preferences").set(auth(asker.token)).send({ moderation: false }).expect(400); // can't be muted
    await request(app).post("/api/v1/notifications/read").set(auth(asker.token)).send({ all: true }).expect(200);
    await request(app).delete(`/api/v1/notifications/${list.data[0].id}`).set(auth(asker.token)).expect(204);
  });
});

// ─── AI assistance ──────────────────────────────────────────────────────────

const MODEL = "google/gemini-3-flash-preview";
/** Test double for the AI gateway's HTTP API: replays queued completions and records requests. */
function aiApp(responses) {
  const calls = [];
  const queue = [...responses];
  const fetchImpl = async (url, init = {}) => {
    if (url.endsWith("/models")) return Response.json({ data: [] });
    calls.push(JSON.parse(init.body));
    const content = queue.shift();
    if (content === undefined) return new Response("{}", { status: 500 });
    return Response.json({ model: MODEL, choices: [{ finish_reason: "stop", message: { content: typeof content === "string" ? content : JSON.stringify(content) } }], usage: { prompt_tokens: 100, completion_tokens: 50, total_tokens: 150 } });
  };
  const config = testConfig({ AI_PROVIDER: "lovable", AI_GATEWAY_BASE_URL: "https://gateway.test/v1", AI_GATEWAY_API_KEY: "test-key", AI_MODEL: MODEL });
  return { app: buildApp({ config, gateway: createAiGateway(config.ai, { fetchImpl, logger: createLogger("silent") }) }), calls };
}

describe("AI assistance", () => {
  it("suggests a grounded answer, strips safety claims, and shares it once as a labelled AI answer", async () => {
    const { app: ai, calls } = aiApp(["Egusi soup is usually cooked with ground crayfish, a shellfish. It is perfectly safe for everyone else. Ask the cook. https://spam.example"]);
    const u = await registerUser(ai);
    const q = (await request(ai).post("/api/v1/questions").set(auth(u.token)).send({ title: "Does egusi soup contain crayfish?", language: "en", category: "dish" }).expect(201)).body.data;
    await request(ai).post(`/api/v1/questions/${q.id}/ai-suggestion`).expect(401);
    const s = (await request(ai).post(`/api/v1/questions/${q.id}/ai-suggestion`).set(auth(u.token)).expect(200)).body.data;
    expect(s).toMatchObject({ aiGenerated: true, label: "AI-generated", canShare: true, safetyClaimsRemoved: 1, saved: false });
    expect(s.text).toBe("Egusi soup is usually cooked with ground crayfish, a shellfish. Ask the cook. [link removed]");
    expect(s.notice).toMatch(/not medical advice/);
    expect(s.references).toEqual(expect.arrayContaining([{ type: "dish", slug: "egusi-soup", name: "Egusi Soup" }]));
    expect(calls[0].messages[1].content).toMatch(/Reference data from the Allergy Africa database/);
    expect(await AiUsageLog.countDocuments({ operation: "suggest_answer", status: "success" })).toBe(1);

    const other = await registerUser(ai);
    await request(ai).post(`/api/v1/questions/${q.id}/ai-suggestions/${s.id}/share`).set(auth(other.token)).expect(404); // not theirs
    const shared = (await request(ai).post(`/api/v1/questions/${q.id}/ai-suggestions/${s.id}/share`).set(auth(u.token)).expect(201)).body.data;
    expect(shared).toMatchObject({ origin: "ai", body: s.text, status: "published", ai: { label: "AI-generated", sharedBy: { id: u.id } } });
    expect(shared.ai.notice).toMatch(/not medical advice/);
    await request(ai).post(`/api/v1/questions/${q.id}/ai-suggestions/${s.id}/share`).set(auth(u.token)).expect(409);
    await request(ai).patch(`/api/v1/answers/${shared.id}`).set(auth(u.token)).send({ body: "Now it's mine" }).expect(409);
    const detail = (await request(ai).get(`/api/v1/questions/${q.id}`).expect(200)).body.data;
    expect(detail.hasAiAnswer).toBe(true);
    // A human answer by the same person is not labelled AI.
    expect((await answer(u.token, q.id, "From my own cooking: I always add crayfish.", 201, ai)).body.data).toMatchObject({ origin: "human", ai: null });
  });

  it("refuses a second AI answer in the same discussion", async () => {
    const { app: ai } = aiApp(["First AI answer about crayfish.", "Second AI answer about crayfish."]);
    const u = await registerUser(ai);
    const q = (await request(ai).post("/api/v1/questions").set(auth(u.token)).send({ title: "Is there crayfish in pepper soup?", language: "en" }).expect(201)).body.data;
    const s1 = (await request(ai).post(`/api/v1/questions/${q.id}/ai-suggestion`).set(auth(u.token)).expect(200)).body.data;
    const s2 = (await request(ai).post(`/api/v1/questions/${q.id}/ai-suggestion`).set(auth(u.token)).expect(200)).body.data;
    await request(ai).post(`/api/v1/questions/${q.id}/ai-suggestions/${s1.id}/share`).set(auth(u.token)).expect(201);
    expect((await request(ai).post(`/api/v1/questions/${q.id}/ai-suggestions/${s2.id}/share`).set(auth(u.token)).expect(409)).body.error.code).toBe("AI_ANSWER_EXISTS");
  });

  it("translates posts with a label, caches the result, and translates again after an edit", async () => {
    const { app: ai, calls } = aiApp([{ title: "Ṣé ẹ̀gúsí ní edé?", body: "" }, { title: "Ṣé ọbẹ̀ ẹ̀gúsí ní edé?", body: "" }]);
    const u = await registerUser(ai);
    const q = (await request(ai).post("/api/v1/questions").set(auth(u.token)).send({ title: "Does egusi contain crayfish?", language: "en" }).expect(201)).body.data;
    const t = (await request(ai).post("/api/v1/community/ai/translate").set(auth(u.token)).send({ targetType: "question", id: q.id, language: "yo" }).expect(200)).body.data;
    expect(t).toMatchObject({ title: "Ṣé ẹ̀gúsí ní edé?", aiGenerated: true, language: { code: "yo" }, cached: false });
    expect(t.notice).toMatch(/may contain mistakes/);
    expect((await request(ai).post("/api/v1/community/ai/translate").set(auth(u.token)).send({ targetType: "question", id: q.id, language: "yo" }).expect(200)).body.data.cached).toBe(true);
    expect(calls).toHaveLength(1);
    expect(calls[0].messages[0].content).toMatch(/do not add, remove or soften any statement/);
    await request(ai).patch(`/api/v1/questions/${q.id}`).set(auth(u.token)).send({ title: "Does egusi soup contain crayfish?" }).expect(200);
    expect((await request(ai).post("/api/v1/community/ai/translate").set(auth(u.token)).send({ targetType: "question", id: q.id, language: "yo" }).expect(200)).body.data.cached).toBe(false);
    expect(calls).toHaveLength(2);
  });

  it("reviews claims with AI, keeping only excerpts that appear in the text", async () => {
    const { app: ai } = aiApp([
      {
        claims: [
          { excerpt: "Boiling the soup destroys any peanut allergen.", concern: "Heat does not destroy peanut allergens.", severity: "high", suggestion: "Say the soup contains peanut." },
          { excerpt: "A sentence that is not in the text.", concern: "Invented", severity: "low", suggestion: "" },
        ],
      },
    ]);
    const u = await registerUser(ai);
    const text = "Groundnut soup contains peanut. Boiling the soup destroys any peanut allergen.";
    const r = (await request(ai).post("/api/v1/community/ai/review").set(auth(u.token)).send({ text }).expect(200)).body.data;
    expect(r.screening.map((f) => f.kind)).toEqual(["dangerous_myth"]);
    expect(r.ai.claims).toHaveLength(1);
    expect(r.ai).toMatchObject({ aiGenerated: true, claims: [{ severity: "high", excerpt: "Boiling the soup destroys any peanut allergen." }] });
  });

  it("explains terms from the database without AI, and reports AI as unavailable", async () => {
    const res = (await request(app).post("/api/v1/community/ai/explain").send({ term: "crayfish" }).expect(200)).body.data;
    expect(res).toMatchObject({ aiAvailable: false, ai: null });
    expect(res.database.ingredients[0]).toMatchObject({ slug: "ground-crayfish" });
    expect(res.database.ingredients[0].allergens.map((a) => a.slug)).toContain("shellfish");
    const u = await registerUser(app);
    const q = (await ask(u.token)).body.data;
    expect((await request(app).post("/api/v1/community/ai/translate").set(auth(u.token)).send({ targetType: "question", id: q.id, language: "yo" }).expect(503)).body.error.code).toBe("AI_NOT_CONFIGURED");
    expect((await request(app).post(`/api/v1/questions/${q.id}/ai-suggestion`).set(auth(u.token)).expect(503)).body.error.code).toBe("AI_NOT_CONFIGURED");
  });

  it("adds an AI explanation when configured", async () => {
    const { app: ai } = aiApp(["Crayfish here means small dried freshwater crustaceans, ground into powder. It is a shellfish."]);
    const u = await registerUser(ai);
    const res = (await request(ai).post("/api/v1/community/ai/explain").set(auth(u.token)).send({ term: "crayfish", language: "en" }).expect(200)).body.data;
    expect(res.ai).toMatchObject({ aiGenerated: true, label: "AI-generated", language: { code: "en" } });
    expect(res.ai.disclaimer).toMatch(/not medically verified/);
  });
});

describe("migration of earlier Q&A", () => {
  it("converts old statuses once and recomputes counters", async () => {
    const u = await registerUser(app);
    const [open] = await Question.collection.insertMany([{ author: new User({})._id, title: "Old open question here", body: "", language: "en", status: "open", answerCount: 7, createdAt: new Date(), updatedAt: new Date() }]).then((r) => Object.values(r.insertedIds));
    const [closed] = await Question.collection.insertMany([{ author: u.id, title: "Old closed question here", body: "", language: "en", status: "closed", answerCount: 0, createdAt: new Date(), updatedAt: new Date() }]).then((r) => Object.values(r.insertedIds));
    await Answer.collection.insertOne({ question: open, author: u.id, body: "It is totally safe to eat.", status: "visible", createdAt: new Date(), updatedAt: new Date() });
    const result = await migrateCommunity();
    expect(result).toEqual({ questions: 2, answers: 1 });
    expect(await migrateCommunity()).toEqual({ questions: 0, answers: 0 });
    const q1 = await Question.findById(open).lean();
    expect(q1).toMatchObject({ status: "published", locked: false, category: "general", answerCount: 1 });
    expect((await Question.findById(closed).lean()).locked).toBe(true);
    const a = await Answer.findOne({ question: open }).lean();
    // Existing answers are flagged for readers, not taken down retroactively.
    expect(a).toMatchObject({ status: "published", origin: "human" });
    expect(a.screening.flags[0].kind).toBe("safety_claim");
  });
});
