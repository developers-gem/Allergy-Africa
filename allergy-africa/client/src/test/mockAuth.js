import { vi } from "vitest";

/** Shared mutable auth state for tests that mock "@/context/AuthContext.jsx". */
export const authState = { current: null };

export function signedIn(overrides = {}) {
  const user = {
    id: "u1",
    email: "ada@example.com",
    displayName: "Ada Obi",
    role: "user",
    permissions: ["profile:manage_own", "community:post"],
    emailVerified: true,
    preferredLanguage: "en",
    allergenProfile: [],
    avatarUrl: null,
    createdAt: "2026-01-01T00:00:00Z",
    ...overrides,
  };
  return {
    user,
    status: "authenticated",
    isAuthenticated: true,
    can: (p) => user.permissions.includes(p),
    login: vi.fn(),
    register: vi.fn(),
    logout: vi.fn(),
    logoutEverywhere: vi.fn(),
    endSession: vi.fn(),
    updateUser: vi.fn(),
    replaceSession: vi.fn(),
  };
}

export const anonymous = () => ({ user: null, status: "anonymous", isAuthenticated: false, can: () => false, login: vi.fn(), register: vi.fn(), endSession: vi.fn() });
