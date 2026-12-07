import { render, screen } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { anonymous, authState, signedIn } from "@/test/mockAuth.js";
import { RequireAuth } from "./RequireAuth.jsx";

vi.mock("@/context/AuthContext.jsx", () => ({ useAuth: () => authState.current }));
vi.mock("@/components/layout/PageHeader.jsx", () => ({ PageHeader: ({ title }) => <h1>{title}</h1> }));

function renderAt(path, permission) {
  const router = createMemoryRouter(
    [
      { path: "/admin/users", element: <RequireAuth permission={permission}><p>secret page</p></RequireAuth> },
      { path: "/login", element: <p>login page</p> },
    ],
    { initialEntries: [path] },
  );
  render(<RouterProvider router={router} />);
  return router;
}

describe("RequireAuth", () => {
  beforeEach(() => {
    authState.current = null;
  });

  it("sends guests to sign in, remembering where they were going", () => {
    authState.current = anonymous();
    const router = renderAt("/admin/users?page=2");
    expect(screen.getByText("login page")).toBeInTheDocument();
    expect(router.state.location.search).toBe(`?next=${encodeURIComponent("/admin/users?page=2")}`);
  });

  it("waits while the session is being restored", () => {
    authState.current = { ...anonymous(), status: "loading" };
    renderAt("/admin/users");
    expect(screen.getByText("Checking your session…")).toBeInTheDocument();
    expect(screen.queryByText("secret page")).not.toBeInTheDocument();
  });

  it("denies signed-in users without the permission and admits those with it", () => {
    authState.current = signedIn();
    renderAt("/admin/users", "user:manage");
    expect(screen.getByRole("heading", { name: "Access denied" })).toBeInTheDocument();
    expect(screen.queryByText("secret page")).not.toBeInTheDocument();
  });

  it("renders the page for an authorised user", () => {
    authState.current = signedIn({ role: "admin", permissions: ["user:manage"] });
    renderAt("/admin/users", "user:manage");
    expect(screen.getByText("secret page")).toBeInTheDocument();
  });
});
