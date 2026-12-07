import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { adminApi, platformApi } from "@/api/services.js";
import { FeedbackPage } from "@/features/feedback/FeedbackPage.jsx";
import { anonymous, authState, signedIn } from "@/test/mockAuth.js";
import { AdminSettingsPage } from "./AdminSettingsPage.jsx";
import { ADMIN_NAV } from "./adminNav.js";
import { ConfirmDialog } from "./ui/ConfirmDialog.jsx";

vi.mock("@/context/AuthContext.jsx", () => ({ useAuth: () => authState.current }));
vi.mock("@/api/services.js", () => ({
  adminApi: { settings: vi.fn(), saveSettings: vi.fn() },
  platformApi: { sendFeedback: vi.fn() },
}));

const wrap = (ui) => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><MemoryRouter>{ui}</MemoryRouter></QueryClientProvider>);

const SETTINGS = {
  registrationOpen: true,
  vendorRegistrationOpen: true,
  communityPostingOpen: true,
  aiChecksEnabled: true,
  aiDailyCostLimit: null,
  announcement: { active: false, message: "", tone: "info", link: "" },
  version: 3,
  updatedAt: null,
  updatedBy: null,
  serverDefaults: { aiDailyCostLimit: 0, aiCostCurrency: "USD" },
};

beforeEach(() => vi.clearAllMocks());

describe("ConfirmDialog", () => {
  it("requires the reason and the typed confirmation before confirming", async () => {
    const onConfirm = vi.fn();
    render(
      <ConfirmDialog open title="Delete account?" confirmLabel="Delete" reason={{ label: "Reason", min: 5 }} typeToConfirm="ada@example.com" onConfirm={onConfirm} onCancel={vi.fn()}>
        <p>Permanent.</p>
      </ConfirmDialog>,
    );
    const dialog = screen.getByRole("alertdialog", { name: "Delete account?" });
    const confirm = within(dialog).getByRole("button", { name: "Delete" });
    expect(confirm).toBeDisabled();
    await userEvent.type(within(dialog).getByLabelText("Reason"), "Spam account");
    expect(confirm).toBeDisabled();
    await userEvent.type(within(dialog).getByLabelText(/to confirm/), "ADA@example.com");
    await userEvent.click(confirm);
    expect(onConfirm).toHaveBeenCalledWith("Spam account");
  });

  it("closes on Escape", async () => {
    const onCancel = vi.fn();
    render(<ConfirmDialog open title="Sure?" onConfirm={vi.fn()} onCancel={onCancel} />);
    await userEvent.keyboard("{Escape}");
    expect(onCancel).toHaveBeenCalled();
  });
});

describe("AdminSettingsPage", () => {
  it("is read-only for administrators without system:configure", async () => {
    authState.current = signedIn({ role: "admin", permissions: ["user:manage", "settings:view"] });
    adminApi.settings.mockResolvedValue(SETTINGS);
    wrap(<AdminSettingsPage />);
    expect(await screen.findByText(/Only super administrators can change/)).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: /New sign-ups/ })).toBeDisabled();
    expect(screen.queryByRole("button", { name: "Review and save" })).not.toBeInTheDocument();
  });

  it("lets a super administrator review and save changes with the version it read", async () => {
    authState.current = signedIn({ role: "super_admin", permissions: ["settings:view", "system:configure"] });
    adminApi.settings.mockResolvedValue(SETTINGS);
    adminApi.saveSettings.mockResolvedValue({ ...SETTINGS, registrationOpen: false, version: 4 });
    wrap(<AdminSettingsPage />);
    const signUps = await screen.findByRole("checkbox", { name: /New sign-ups/ });
    await userEvent.click(signUps);
    await userEvent.click(screen.getByRole("button", { name: "Review and save" }));
    const dialog = screen.getByRole("alertdialog");
    expect(within(dialog).getByText("New sign-ups: off")).toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(adminApi.saveSettings).toHaveBeenCalled());
    expect(adminApi.saveSettings.mock.calls[0][0]).toMatchObject({ version: 3, registrationOpen: false, aiDailyCostLimit: null });
  });
});

describe("admin navigation", () => {
  it("names a permission for every section except the dashboard (open to all staff)", () => {
    const items = ADMIN_NAV.flatMap((g) => g.items);
    expect(items.length).toBeGreaterThanOrEqual(15);
    for (const item of items.filter((i) => i.to !== "/admin")) expect(Boolean(item.permission), item.to).toBe(true);
  });
});

describe("FeedbackPage", () => {
  it("lets a guest send feedback with an optional email", async () => {
    authState.current = anonymous();
    platformApi.sendFeedback.mockResolvedValue({ id: "f1", status: "new" });
    wrap(<FeedbackPage />);
    await userEvent.selectOptions(screen.getByLabelText("What is it about?"), "allergen_information");
    await userEvent.type(screen.getByLabelText("Your message"), "Egusi soup page doesn't mention crayfish.");
    await userEvent.type(screen.getByLabelText("Your email (optional)"), "guest@example.com");
    await userEvent.click(screen.getByRole("button", { name: "Send feedback" }));
    expect(await screen.findByText("Thank you")).toBeInTheDocument();
    expect(platformApi.sendFeedback).toHaveBeenCalledWith({ category: "allergen_information", message: "Egusi soup page doesn't mention crayfish.", page: undefined, email: "guest@example.com" });
    expect(screen.getByText(/get medical help now/)).toBeInTheDocument();
  });
});
