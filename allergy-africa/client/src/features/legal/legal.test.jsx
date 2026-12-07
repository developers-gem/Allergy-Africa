import { screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "@/test/utils.jsx";
import { PrivacyPage, TermsPage } from "./LegalPage.jsx";
import { privacyText, termsText } from "./legal.js";

vi.mock("@/api/http.js", async (orig) => {
  const mod = await orig();
  return { ...mod, refreshSession: vi.fn(() => Promise.reject(new mod.ApiRequestError({ status: 401 }))) };
});
vi.mock("@/api/services.js", async (orig) => ({ ...(await orig()), aiApi: { status: vi.fn().mockResolvedValue({ guestHistoryDays: 14 }) } }));

const renderAt = (element) => renderWithProviders(element);

describe("legal pages", () => {
  it("privacy notice describes the AI provider, the single cookie and the configured guest retention", async () => {
    renderAt(<PrivacyPage />);
    expect(await screen.findByRole("heading", { level: 1, name: "Privacy notice" })).toBeInTheDocument();
    expect(await screen.findByText(/deleted after 14 days/)).toBeInTheDocument();
    expect(screen.getByText(/being reviewed/)).toBeInTheDocument();
    const text = privacyText();
    expect(text).toMatch(/Your allergy profile is never sent/);
    expect(text).toMatch(/one cookie/);
    expect(text).toMatch(/don't sell personal data/i);
  });

  it("terms never present a dish as safe and say AI answers can be wrong", async () => {
    renderAt(<TermsPage />);
    expect(await screen.findByRole("heading", { level: 1, name: "Terms of use" })).toBeInTheDocument();
    const text = termsText();
    expect(text).toMatch(/No dish is ever confirmed safe/);
    expect(text).toMatch(/AI answers can be wrong/);
    expect(text).toMatch(/not medical advice/);
  });
});
