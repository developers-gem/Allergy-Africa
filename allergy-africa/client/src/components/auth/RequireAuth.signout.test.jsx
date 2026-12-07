import { render, screen } from "@testing-library/react";
import { createMemoryRouter, RouterProvider, useLocation } from "react-router";
import { describe, expect, it, vi } from "vitest";
import { anonymous, authState } from "@/test/mockAuth.js";
import { RequireAuth } from "./RequireAuth.jsx";

vi.mock("@/context/AuthContext.jsx", () => ({ useAuth: () => authState.current }));

function Login() {
  const location = useLocation();
  return <p>login {location.search} {location.state?.notice}</p>;
}

describe("RequireAuth after a deliberate sign-out", () => {
  it("goes to sign-in with the message and without a link back to the private page", () => {
    authState.current = { ...anonymous(), signedOut: { notice: "Your account has been deactivated." } };
    const router = createMemoryRouter(
      [
        { path: "/account/deactivate", element: <RequireAuth><p>private</p></RequireAuth> },
        { path: "/login", element: <Login /> },
      ],
      { initialEntries: ["/account/deactivate"] },
    );
    render(<RouterProvider router={router} />);
    expect(screen.getByText(/Your account has been deactivated/)).toBeInTheDocument();
    expect(router.state.location.search).toBe("");
  });
});
