import { describe, expect, it } from "vitest";
import { describeDevice } from "@/features/account/describeDevice.js";
import { assignableRoles, canManage } from "./roles.js";

describe("admin role rules (UI mirror of the server)", () => {
  const admin = { id: "a", role: "admin" };
  const boss = { id: "b", role: "super_admin" };

  it("lets admins manage only lower roles, never themselves", () => {
    expect(canManage(admin, { id: "x", role: "moderator" })).toBe(true);
    expect(canManage(admin, { id: "y", role: "admin" })).toBe(false);
    expect(canManage(admin, { id: "z", role: "super_admin" })).toBe(false);
    expect(canManage(admin, admin)).toBe(false);
    expect(canManage(boss, { id: "y", role: "super_admin" })).toBe(true);
    expect(canManage(boss, boss)).toBe(false);
  });

  it("offers privileged roles only to super admins", () => {
    expect(assignableRoles(admin)).toEqual(["user", "vendor", "content_editor", "language_reviewer", "moderator"]);
    expect(assignableRoles(boss)).toContain("super_admin");
  });
});

describe("describeDevice", () => {
  it("summarises common user agents", () => {
    expect(describeDevice("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36")).toBe("Chrome on Windows");
    expect(describeDevice("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1")).toBe("Safari on iOS");
    expect(describeDevice("Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36 EdgA/131.0 Edg/131.0")).toBe("Edge on Android");
    expect(describeDevice(null)).toBe("Unknown device");
  });
});
