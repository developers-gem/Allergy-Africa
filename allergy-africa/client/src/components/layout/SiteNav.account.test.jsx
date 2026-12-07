import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { describe, expect, it, vi } from "vitest";
import { authState, signedIn } from "@/test/mockAuth.js";
import { SiteNav } from "./SiteNav.jsx";

vi.mock("@/context/AuthContext.jsx", () => ({ useAuth: () => authState.current }));
vi.mock("@/features/community/hooks.js", () => ({ useUnreadNotifications: () => ({ data: { unread: 3 } }) }));

describe("SiteNav account area", () => {
  it("links to the account dashboard with the user's initials, and hides Admin from regular users", () => {
    authState.current = signedIn();
    render(<MemoryRouter><SiteNav /></MemoryRouter>);
    expect(screen.getAllByRole("link", { name: /Ada Obi.*your account/ })[0]).toHaveAttribute("href", "/account");
    expect(screen.queryByRole("link", { name: "Admin" })).not.toBeInTheDocument();
  });

  it("links to notifications with the unread count", () => {
    authState.current = signedIn();
    render(<MemoryRouter><SiteNav /></MemoryRouter>);
    expect(screen.getAllByRole("link", { name: "Notifications, 3 unread" })[0]).toHaveAttribute("href", "/notifications");
  });

  it("shows the Admin link to community moderators", () => {
    authState.current = signedIn({ role: "moderator", permissions: ["moderation:manage"] });
    render(<MemoryRouter><SiteNav /></MemoryRouter>);
    expect(screen.getAllByRole("link", { name: "Admin" })[0]).toHaveAttribute("href", "/admin");
  });

  it("shows the Admin link to users who can manage users or edit content", () => {
    authState.current = signedIn({ role: "admin", permissions: ["user:manage"] });
    const { unmount } = render(<MemoryRouter><SiteNav /></MemoryRouter>);
    expect(screen.getAllByRole("link", { name: "Admin" })[0]).toHaveAttribute("href", "/admin");
    unmount();
    authState.current = signedIn({ role: "content_editor", permissions: ["content:write"] });
    render(<MemoryRouter><SiteNav /></MemoryRouter>);
    expect(screen.getAllByRole("link", { name: "Admin" })[0]).toHaveAttribute("href", "/admin");
  });
});
