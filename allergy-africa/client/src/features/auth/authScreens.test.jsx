import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { StrictMode } from "react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiRequestError } from "@/api/http.js";
import { authApi } from "@/api/services.js";
import { anonymous, authState } from "@/test/mockAuth.js";
import { AuthForm } from "./AuthForm.jsx";
import { ResetPasswordPage } from "./ResetPasswordPage.jsx";
import { VerifyEmailPage } from "./VerifyEmailPage.jsx";
import { DeleteUserPage } from "./DeleteUserPage.jsx";

vi.mock("@/context/AuthContext.jsx", () => ({ useAuth: () => authState.current }));
vi.mock("@/components/layout/PageHeader.jsx", () => ({ PageHeader: ({ title }) => <h1>{title}</h1> }));
vi.mock("@/api/services.js", () => ({
  authApi: {
    verifyEmail: vi.fn(),
    confirmEmailChange: vi.fn(),
    resetPassword: vi.fn(),
    deleteUser: vi.fn(),
    confirmDeleteUser: vi.fn(),
  },
}));

function renderRoute(element, path = "/") {
  window.history.replaceState(null, "", path);
  const router = createMemoryRouter([{ path: "*", element }, { path: "/login", element: <p>login page</p> }], { initialEntries: [path] });
  render(
    <StrictMode>
      <QueryClientProvider client={new QueryClient()}>
        <RouterProvider router={router} />
      </QueryClientProvider>
    </StrictMode>,
  );
  return router;
}

describe("auth screens", () => {
  beforeEach(() => {
    authState.current = anonymous();
    vi.clearAllMocks();
  });

  it("shows server validation errors next to the right fields", async () => {
    const onSubmit = vi.fn().mockRejectedValue(
      new ApiRequestError({ status: 400, code: "VALIDATION_ERROR", message: "Request validation failed", details: [{ path: "password", message: "This password is too common" }] }),
    );
    renderRoute(<AuthForm mode="register" onSubmit={onSubmit} />, "/register");
    await userEvent.type(screen.getByLabelText("Display name"), "Ada");
    await userEvent.type(screen.getByLabelText("Email"), "ada@example.com");
    await userEvent.type(screen.getByLabelText("Password"), "password123");
    await userEvent.click(screen.getByRole("button", { name: "Create account" }));
    expect(await screen.findByText("This password is too common")).toBeInTheDocument();
    expect(screen.getByLabelText("Password")).toHaveAttribute("aria-invalid", "true");
    expect(onSubmit).toHaveBeenCalledWith({ displayName: "Ada", email: "ada@example.com", password: "password123" });
  });

  it("shows non-field errors such as a locked account, and links to password recovery", async () => {
    const onSubmit = vi.fn().mockRejectedValue(new ApiRequestError({ status: 423, code: "ACCOUNT_LOCKED", message: "Too many failed attempts." }));
    renderRoute(<AuthForm mode="login" onSubmit={onSubmit} />, "/login-form");
    expect(screen.getByRole("link", { name: "Forgot your password?" })).toHaveAttribute("href", "/forgot-password");
    await userEvent.type(screen.getByLabelText("Email"), "ada@example.com");
    await userEvent.type(screen.getByLabelText("Password"), "whatever-it-is");
    await userEvent.click(screen.getByRole("button", { name: "Sign in" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Too many failed attempts.");
  });

  it("toggles password visibility", async () => {
    renderRoute(<AuthForm mode="login" onSubmit={vi.fn()} />, "/login-form");
    const input = screen.getByLabelText("Password");
    expect(input).toHaveAttribute("type", "password");
    await userEvent.click(screen.getByRole("button", { name: "Show password" }));
    expect(input).toHaveAttribute("type", "text");
  });

  it("confirms an email token exactly once (even in StrictMode) and removes it from the address bar", async () => {
    authApi.verifyEmail.mockResolvedValue({ user: { id: "u1", emailVerified: true } });
    renderRoute(<VerifyEmailPage />, "/verify-email?token=abcdefghijklmnopqrstuvwxyz");
    expect(await screen.findByText(/Your email address is confirmed/)).toBeInTheDocument();
    expect(authApi.verifyEmail).toHaveBeenCalledTimes(1);
    expect(authApi.verifyEmail).toHaveBeenCalledWith("abcdefghijklmnopqrstuvwxyz");
    expect(window.location.search).toBe("");
  });

  it("explains an expired verification link", async () => {
    authApi.verifyEmail.mockRejectedValue(new ApiRequestError({ status: 400, code: "INVALID_OR_EXPIRED_TOKEN", message: "This link is invalid or has expired. Request a new one." }));
    renderRoute(<VerifyEmailPage />, "/verify-email?token=abcdefghijklmnopqrstuvwxyz");
    expect(await screen.findByRole("alert")).toHaveTextContent("invalid or has expired");
  });

  it("checks that the new passwords match before resetting, then sends the user to sign in", async () => {
    authApi.resetPassword.mockResolvedValue({ message: "ok" });
    const router = renderRoute(<ResetPasswordPage />, "/reset-password?token=abcdefghijklmnopqrstuvwxyz");
    await userEvent.type(screen.getByLabelText("New password"), "a-brand-new-passphrase");
    await userEvent.type(screen.getByLabelText("Confirm new password"), "something-else-entirely");
    await userEvent.click(screen.getByRole("button", { name: "Set new password" }));
    expect(screen.getByText("Passwords don't match")).toBeInTheDocument();
    expect(authApi.resetPassword).not.toHaveBeenCalled();

    await userEvent.clear(screen.getByLabelText("Confirm new password"));
    await userEvent.type(screen.getByLabelText("Confirm new password"), "a-brand-new-passphrase");
    await userEvent.click(screen.getByRole("button", { name: "Set new password" }));
    expect(authApi.resetPassword).toHaveBeenCalledWith({ token: "abcdefghijklmnopqrstuvwxyz", password: "a-brand-new-passphrase" });
    expect(await screen.findByText("login page")).toBeInTheDocument();
    expect(router.state.location.state.notice).toMatch(/password has been changed/);
  });

  it("handles a reset link without a token", () => {
    renderRoute(<ResetPasswordPage />, "/reset-password");
    expect(screen.getByRole("alert")).toHaveTextContent("incomplete");
  });

  it("shows a warning dialog before deleting a user by registered email", async () => {
    authApi.deleteUser.mockResolvedValue({ deleted: false, message: "Confirmation link sent." });
    renderRoute(<DeleteUserPage />, "/delete-user");

    await userEvent.click(screen.getByRole("button", { name: "Delete user" }));
    expect(screen.getByText("Enter a valid registered email address")).toBeInTheDocument();
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();

    await userEvent.type(screen.getByLabelText("Registered email address"), "ada@example.com");
    await userEvent.click(screen.getByRole("button", { name: "Delete user" }));

    const dialog = await screen.findByRole("alertdialog");
    expect(dialog).toHaveTextContent(/Warning: Permanently delete this user\?/);
    expect(dialog).toHaveTextContent(/ada@example\.com/);
    expect(authApi.deleteUser).not.toHaveBeenCalled();

    await userEvent.click(screen.getByRole("button", { name: "Confirm delete" }));
    expect(authApi.deleteUser).toHaveBeenCalledWith("ada@example.com");
    expect(await screen.findByRole("status")).toHaveTextContent("Confirmation link sent.");
  });

  it("confirms permanent deletion when opened with a deletion token", async () => {
    authApi.confirmDeleteUser.mockResolvedValue({ deleted: true, message: "Account deleted." });
    renderRoute(<DeleteUserPage />, "/delete-user?token=abcdefghijklmnopqrstuvwxyz");
    expect(await screen.findByRole("alert")).toHaveTextContent(/Warning:/);
    await userEvent.click(screen.getByRole("button", { name: "Confirm permanent deletion" }));
    expect(authApi.confirmDeleteUser).toHaveBeenCalledWith("abcdefghijklmnopqrstuvwxyz");
    expect(await screen.findByRole("status")).toHaveTextContent("Account deleted.");
  });
});
