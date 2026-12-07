import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "@/test/utils.jsx";
import { SiteNav } from "./SiteNav.jsx";

vi.mock("@/api/http.js", async (orig) => {
  const mod = await orig();
  return { ...mod, refreshSession: vi.fn(() => Promise.reject(new mod.ApiRequestError({ status: 401 }))) };
});

describe("SiteNav", () => {
  beforeEach(async () => {
    renderWithProviders(<SiteNav />);
    // Let the initial session restore settle (it resolves to "no session").
    await screen.findAllByRole("link", { name: "Sign in" });
  });

  it("toggles the mobile menu and closes on Escape", async () => {
    const button = screen.getByRole("button", { name: "Menu" });
    expect(button).toHaveAttribute("aria-expanded", "false");
    await userEvent.click(button);
    expect(button).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("navigation", { name: "Main (mobile)" })).toBeVisible();
    await userEvent.keyboard("{Escape}");
    expect(button).toHaveAttribute("aria-expanded", "false");
    expect(button).toHaveFocus();
  });

  it("shows sign in when there is no session", () => {
    expect(screen.getAllByRole("link", { name: "Sign in" }).length).toBeGreaterThan(0);
  });
});
