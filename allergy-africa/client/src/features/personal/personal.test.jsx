import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { accountApi } from "@/api/services.js";
import { AllergyProfilePage } from "@/features/account/AllergyProfilePage.jsx";
import { anonymous, authState, signedIn } from "@/test/mockAuth.js";
import { PersonalWarning } from "./PersonalWarning.jsx";
import { SaveButton } from "./SaveButton.jsx";

vi.mock("@/context/AuthContext.jsx", () => ({ useAuth: () => authState.current }));
vi.mock("@/api/services.js", () => ({
  accountApi: { allergyProfile: vi.fn(), saveAllergyProfile: vi.fn(), deleteAllergyProfile: vi.fn(), savedIds: vi.fn(), save: vi.fn(), unsave: vi.fn() },
}));
vi.mock("@/hooks/queries.js", () => ({
  useAllergens: () => ({ data: [{ slug: "peanut", name: "Peanut" }, { slug: "shellfish", name: "Shellfish" }, { slug: "fish", name: "Fish" }] }),
}));

const wrap = (ui) => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><MemoryRouter>{ui}</MemoryRouter></QueryClientProvider>);
const NOTICE = "Compared with the allergies you saved in your profile. Your profile is what you told us: it is not a diagnosis.";

beforeEach(() => {
  vi.clearAllMocks();
  authState.current = signedIn({ allergenProfile: ["shellfish"] });
});

describe("PersonalWarning", () => {
  it("shows profile matches with likelihood and the member's own severity, as an alert", () => {
    wrap(
      <PersonalWarning
        personal={{
          level: "high",
          matches: [{ allergen: "shellfish", name: "Shellfish", likelihood: "high", severity: "severe" }],
          notFound: [],
          messages: [{ tone: "danger", text: "Very likely contains Shellfish, which is in your allergy profile." }],
          notice: NOTICE,
        }}
      />,
    );
    const alert = screen.getByRole("alert");
    expect(within(alert).getByRole("heading", { name: "Matches your allergy profile" })).toBeInTheDocument();
    expect(within(alert).getByText(/Very likely contains Shellfish/)).toBeInTheDocument();
    expect(within(alert).getByText(/you noted severe reactions/)).toBeInTheDocument();
    expect(within(alert).getByText(/not a diagnosis/)).toBeInTheDocument();
    expect(within(alert).getByRole("link", { name: "Edit your allergy profile" })).toHaveAttribute("href", "/account/allergies");
  });

  it("never presents 'no match' as safe", () => {
    const { container } = wrap(<PersonalWarning personal={{ level: "none_found", matches: [], notFound: [{ allergen: "peanut", name: "Peanut" }], messages: [{ tone: "info", text: "We found nothing linking this to Peanut. That does not make it safe for you: confirm every ingredient with the cook." }], notice: NOTICE, basis: "current_profile" }} />);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.getByText(/does not make it safe for you/)).toBeInTheDocument();
    expect(screen.getByText(/as it is now/)).toBeInTheDocument();
    expect(container.textContent).not.toMatch(/\bis safe\b|safe to eat/i);
  });

  it("renders nothing without a profile comparison", () => {
    const { container } = wrap(<PersonalWarning personal={null} />);
    expect(container).toBeEmptyDOMElement();
  });
});

describe("SaveButton", () => {
  it("asks guests to sign in", () => {
    authState.current = anonymous();
    wrap(<SaveButton type="dish" id="d1" name="Egusi Soup" />);
    expect(screen.getByRole("link", { name: "Sign in to save" })).toHaveAttribute("href", "/login?next=%2F");
  });

  it("toggles a saved item for members", async () => {
    accountApi.savedIds.mockResolvedValue([]);
    accountApi.save.mockResolvedValue({ saved: true });
    wrap(<SaveButton type="vendor" id="v1" name="Mama Put" />);
    const button = await screen.findByRole("button", { name: "Add to favourites: Mama Put" });
    await waitFor(() => expect(button).toBeEnabled());
    accountApi.savedIds.mockResolvedValue(["v1"]);
    await userEvent.click(button);
    expect(accountApi.save).toHaveBeenCalledWith("vendor", "v1");
    await screen.findByRole("button", { name: "In your favourites: Mama Put", pressed: true });
  });
});

describe("AllergyProfilePage", () => {
  const stored = { entries: [{ allergen: "shellfish", name: "Shellfish", severity: "not_specified", reactionNotes: "" }], emergencyNotes: "", carriesAdrenaline: null, healthDetailsConsent: false, healthDetailsNotice: "Optional details.", notice: NOTICE };

  it("saves allergens without health details unless the member agrees", async () => {
    accountApi.allergyProfile.mockResolvedValue(stored);
    accountApi.saveAllergyProfile.mockImplementation(async (body) => ({ ...stored, entries: body.entries.map((e) => ({ name: e.allergen, severity: "not_specified", reactionNotes: "", ...e })), healthDetailsConsent: Boolean(body.healthDetailsConsent) }));
    wrap(<AllergyProfilePage />);
    await screen.findByText(/not a diagnosis/);
    expect(screen.queryByLabelText("How you react (optional)")).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: /Peanut/ }));
    await userEvent.click(screen.getByRole("button", { name: "Save allergy profile" }));
    await waitFor(() => expect(accountApi.saveAllergyProfile).toHaveBeenCalledWith({ entries: [{ allergen: "shellfish" }, { allergen: "peanut" }], healthDetailsConsent: false }));
    expect(authState.current.updateUser).toHaveBeenCalledWith(expect.objectContaining({ allergenProfile: ["shellfish", "peanut"] }));

    await userEvent.click(screen.getByLabelText(/I agree to Allergy Africa storing/));
    const severities = await screen.findAllByLabelText("How you react (optional)");
    await userEvent.selectOptions(severities[0], "severe");
    await userEvent.click(screen.getByRole("radio", { name: "Yes" }));
    await userEvent.click(screen.getByRole("button", { name: "Save allergy profile" }));
    await waitFor(() =>
      expect(accountApi.saveAllergyProfile).toHaveBeenLastCalledWith(
        expect.objectContaining({ healthDetailsConsent: true, carriesAdrenaline: true, entries: expect.arrayContaining([{ allergen: "shellfish", severity: "severe", reactionNotes: "" }]) }),
      ),
    );
  });
});
