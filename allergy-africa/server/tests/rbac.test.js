import express from "express";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { hasPermission, PERMISSIONS, ROLES } from "../src/config/permissions.js";
import { authorizePermission, authorizeRole } from "../src/middleware/auth.js";
import { errorHandler } from "../src/middleware/errors.js";
import { User } from "../src/modules/users/user.model.js";
import { auth, buildApp, registerUser, useTestDatabase } from "./helpers.js";

useTestDatabase({ seed: true });
const app = buildApp();
const login = (email, password) => request(app).post("/api/v1/auth/login").send({ email, password });

describe("permission matrix", () => {
  it("gives every role the baseline user permissions and keeps privileged ones to admins", () => {
    for (const role of ROLES) {
      expect(hasPermission(role, "profile:manage_own")).toBe(true);
      expect(hasPermission(role, "community:post")).toBe(true);
    }
    expect(ROLES.filter((r) => hasPermission(r, "user:manage"))).toEqual(["admin", "super_admin"]);
    expect(ROLES.filter((r) => hasPermission(r, "user:assign_privileged_role"))).toEqual(["super_admin"]);
    expect(ROLES.filter((r) => hasPermission(r, "moderation:manage"))).toEqual(["moderator", "admin", "super_admin"]);
    expect(ROLES.filter((r) => hasPermission(r, "content:publish"))).toEqual(["content_editor", "admin", "super_admin"]);
    expect(ROLES.filter((r) => hasPermission(r, "content:verify"))).toEqual(["content_editor", "admin", "super_admin"]);
    expect(ROLES.filter((r) => hasPermission(r, "content:delete"))).toEqual(["admin", "super_admin"]);
    expect(hasPermission(undefined, "profile:manage_own")).toBe(false);
    expect(hasPermission("guest", "profile:manage_own")).toBe(false);
    expect(Object.isFrozen(PERMISSIONS.user)).toBe(true);
  });
});

describe("authorization middleware", () => {
  const mini = (user, ...middleware) => {
    const a = express();
    a.use((req, _res, next) => {
      req.user = user;
      next();
    });
    a.get("/", ...middleware, (_req, res) => res.json({ ok: true }));
    a.use(errorHandler);
    return a;
  };

  it("authorizeRole allows only the listed roles and rejects unknown role names at startup", async () => {
    await request(mini({ role: "admin" }, authorizeRole("admin", "super_admin"))).get("/").expect(200);
    await request(mini({ role: "moderator" }, authorizeRole("admin", "super_admin"))).get("/").expect(403);
    await request(mini(null, authorizeRole("admin"))).get("/").expect(401);
    expect(() => authorizeRole("superuser")).toThrow(/unknown roles/);
    expect(() => authorizeRole()).toThrow();
  });

  it("authorizePermission checks the matrix", async () => {
    await request(mini({ role: "content_editor" }, authorizePermission("content:publish"))).get("/").expect(200);
    await request(mini({ role: "vendor" }, authorizePermission("content:publish"))).get("/").expect(403);
    await request(mini(null, authorizePermission("content:publish"))).get("/").expect(401);
  });
});

describe("admin routes: role enforcement", () => {
  it("are closed to guests and every non-admin role, open to admins and super admins", async () => {
    await request(app).get("/api/v1/admin/users").expect(401);
    const expected = { user: 403, vendor: 403, content_editor: 403, moderator: 403, admin: 200, super_admin: 200 };
    for (const [role, status] of Object.entries(expected)) {
      const u = await registerUser(app, { role });
      await request(app).get("/api/v1/admin/users").set(auth(u.token)).expect(status);
      await request(app).get("/api/v1/admin/audit-logs").set(auth(u.token)).expect(status);
    }
  });

  it("use the role from the database, not from the token", async () => {
    const u = await registerUser(app, { role: "admin" });
    await request(app).get("/api/v1/admin/users").set(auth(u.token)).expect(200);
    await User.updateOne({ _id: u.id }, { role: "user", $inc: { tokenVersion: 1 } });
    await request(app).get("/api/v1/admin/users").set(auth(u.token)).expect(401);
    const relogged = await login(u.email, u.password).expect(200);
    await request(app).get("/api/v1/admin/users").set(auth(relogged.body.data.accessToken)).expect(403);
  });
});

describe("admin user management", () => {
  it("lists, searches and filters users without exposing credentials", async () => {
    const admin = await registerUser(app, { role: "admin" });
    const target = await registerUser(app, { displayName: "Searchable Sade" });
    const res = await request(app).get("/api/v1/admin/users").query({ q: "searchable" }).set(auth(admin.token)).expect(200);
    expect(res.body.data).toHaveLength(1);
    expect(res.body.data[0]).toMatchObject({ id: target.id, displayName: "Searchable Sade", role: "user", status: "active" });
    expect(res.body.data[0].passwordHash).toBeUndefined();
    const byRole = await request(app).get("/api/v1/admin/users").query({ role: "admin" }).set(auth(admin.token)).expect(200);
    expect(byRole.body.data.every((u) => u.role === "admin")).toBe(true);
    await request(app).get("/api/v1/admin/users").query({ role: "wizard" }).set(auth(admin.token)).expect(400);
    await request(app).get("/api/v1/admin/users").query({ q: { $ne: "" } }).set(auth(admin.token)).expect(400);

    const one = await request(app).get(`/api/v1/admin/users/${target.id}`).set(auth(admin.token)).expect(200);
    expect(one.body.data.activeSessions).toBeGreaterThan(0);
  });

  it("lets admins assign non-privileged roles, and immediately invalidates the target's old token", async () => {
    const admin = await registerUser(app, { role: "admin" });
    const u = await registerUser(app);
    const res = await request(app).patch(`/api/v1/admin/users/${u.id}/role`).set(auth(admin.token)).send({ role: "moderator" }).expect(200);
    expect(res.body.data.role).toBe("moderator");
    await request(app).get("/api/v1/users/me").set(auth(u.token)).expect(401);
    const relogged = await login(u.email, u.password).expect(200);
    expect(relogged.body.data.user.role).toBe("moderator");
    expect(relogged.body.data.user.permissions).toContain("moderation:manage");
  });

  it("enforces the hierarchy: no self-changes, no privileged grants by admins, no acting on peers or seniors", async () => {
    const admin = await registerUser(app, { role: "admin" });
    const otherAdmin = await registerUser(app, { role: "admin" });
    const boss = await registerUser(app, { role: "super_admin" });
    const u = await registerUser(app);
    const role = (actor, id, r) => request(app).patch(`/api/v1/admin/users/${id}/role`).set(auth(actor.token)).send({ role: r });

    await role(admin, admin.id, "super_admin").expect(403);
    await role(admin, u.id, "admin").expect(403);
    await role(admin, u.id, "super_admin").expect(403);
    await role(admin, otherAdmin.id, "user").expect(403);
    await role(admin, boss.id, "user").expect(403);
    await request(app).patch(`/api/v1/admin/users/${boss.id}/status`).set(auth(admin.token)).send({ status: "suspended" }).expect(403);
    await role(admin, u.id, "root").expect(400);
    await role(admin, "0123456789abcdef01234567", "vendor").expect(404);

    // Super admins can grant and remove admin roles, but never change their own.
    await role(boss, u.id, "admin").expect(200);
    await role(boss, otherAdmin.id, "user").expect(200);
    await role(boss, boss.id, "user").expect(403);
  });

  it("suspends users (ending their sessions) and reactivates them", async () => {
    const admin = await registerUser(app, { role: "admin" });
    const u = await registerUser(app);
    const s = await request(app).patch(`/api/v1/admin/users/${u.id}/status`).set(auth(admin.token)).send({ status: "suspended", reason: "Spam" }).expect(200);
    expect(s.body.data).toMatchObject({ status: "suspended", statusReason: "Spam" });
    await request(app).get("/api/v1/users/me").set(auth(u.token)).expect(401);
    expect((await login(u.email, u.password).expect(403)).body.error.code).toBe("ACCOUNT_SUSPENDED");
    await request(app).patch(`/api/v1/admin/users/${u.id}/status`).set(auth(admin.token)).send({ status: "deactivated" }).expect(400);

    await request(app).patch(`/api/v1/admin/users/${u.id}/status`).set(auth(admin.token)).send({ status: "active" }).expect(200);
    await login(u.email, u.password).expect(200);
  });

  it("signs a user out everywhere", async () => {
    const admin = await registerUser(app, { role: "admin" });
    const u = await registerUser(app);
    const res = await request(app).post(`/api/v1/admin/users/${u.id}/revoke-sessions`).set(auth(admin.token)).expect(200);
    expect(res.body.data.revoked).toBeGreaterThan(0);
    await request(app).get("/api/v1/users/me").set(auth(u.token)).expect(401);
  });

  it("records security events in the audit log", async () => {
    const boss = await registerUser(app, { role: "super_admin" });
    const u = await registerUser(app);
    await request(app).patch(`/api/v1/admin/users/${u.id}/role`).set(auth(boss.token)).send({ role: "vendor" }).expect(200);
    const res = await request(app).get("/api/v1/admin/audit-logs").query({ user: u.id }).set(auth(boss.token)).expect(200);
    const actions = res.body.data.map((e) => e.action);
    expect(actions).toEqual(expect.arrayContaining(["admin.role_changed", "auth.register", "auth.login"]));
    const change = res.body.data.find((e) => e.action === "admin.role_changed");
    expect(change).toMatchObject({ actor: { id: boss.id }, target: { id: u.id }, details: { from: "user", to: "vendor" } });
  });
});

describe("protected content routes", () => {
  it("enforce ownership with role overrides on vendor listings", async () => {
    const owner = await registerUser(app);
    const stranger = await registerUser(app);
    const moderator = await registerUser(app, { role: "moderator" });
    const admin = await registerUser(app, { role: "admin" });
    const created = await request(app).post("/api/v1/vendor-dashboard/vendors").set(auth(owner.token)).send({ name: "Owner's Buka", type: "restaurant", city: "Accra", country: "GH" }).expect(201);
    const { id, version } = created.body.data;
    const patch = (token, body) => request(app).patch(`/api/v1/vendor-dashboard/vendors/${id}`).set(token ? auth(token) : {}).send({ version, ...body });

    await patch(null, { tagline: "x" }).expect(401);
    await patch(stranger.token, { tagline: "x" }).expect(403);
    await patch(moderator.token, { tagline: "x" }).expect(403);
    await request(app).get(`/api/v1/vendor-dashboard/vendors/${id}`).set(auth(stranger.token)).expect(403);
    await patch(admin.token, { name: "Edited by admin" }).expect(200);
    // Staff routes: moderators review listings; ordinary users and owners cannot.
    await request(app).get("/api/v1/admin/vendors").set(auth(owner.token)).expect(403);
    await request(app).get("/api/v1/admin/vendors").set(auth(moderator.token)).expect(200);
    await request(app).put(`/api/v1/admin/vendors/${id}/featured`).set(auth(moderator.token)).send({ featured: false }).expect(403);
    await request(app).delete(`/api/v1/vendor-dashboard/vendors/${id}`).set(auth(owner.token)).expect(204);
  });
});
