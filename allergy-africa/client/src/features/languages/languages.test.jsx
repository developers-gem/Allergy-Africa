import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router";
import { describe, expect, it, vi } from "vitest";
import { anonymous } from "@/test/mockAuth.js";
import { LanguagesPage } from "./LanguagesPage.jsx";

const review = (overrides) => ({ origin: "imported", aiGenerated: false, aiUnreviewed: false, reviewStatus: "unreviewed", nativeSpeakerVerified: false, reviewedAt: null, label: "unreviewed", audio: null, dialect: null, backTranslation: null, ...overrides });
const yoruba = {
  code: "yo",
  name: "Yoruba",
  nativeName: "Èdè Yorùbá",
  alternateNames: [],
  family: "Niger-Congo",
  script: "Latn",
  direction: "ltr",
  countries: ["NG", "BJ"],
  regions: ["west"],
  areas: "SW Nigeria, Benin",
  dialects: [{ id: "d1", slug: "oyo", name: "Ọ̀yọ́", nativeName: null, countries: ["NG"], regions: ["west"], areas: "", notes: "", alternateNames: [] }],
  flags: { hub: true, aiAnswers: true },
  counts: { phrases: 3, phrasesTranslated: 2, ingredients: 1, dishes: 1 },
  selectedDialect: null,
  phrases: [
    { key: "peanut", english: "I am allergic to groundnut (peanut).", category: "declare", allergens: ["peanut"], translations: [review({ id: "t1", text: "Mo ní àìlera sí ẹ̀pà.", reviewStatus: "approved", nativeSpeakerVerified: true, label: "native_speaker_verified", backTranslation: "I am allergic to groundnut.", audio: { url: "/media/peanut-yo.mp3", contentType: "audio/mpeg", speaker: null } })] },
    { key: "egg", english: "I am allergic to eggs.", category: "declare", allergens: ["egg"], translations: [review({ id: "t2", text: "AI egg text", origin: "ai_generated", aiGenerated: true, aiUnreviewed: true, label: "ai_generated_unreviewed" })] },
    { key: "milk", english: "I am allergic to milk.", category: "declare", allergens: ["milk"], translations: [] },
  ],
};
vi.mock("@/context/AuthContext.jsx", () => ({ useAuth: () => anonymous() }));
vi.mock("@/api/services.js", () => ({ accountApi: { update: vi.fn() } }));
vi.mock("@/hooks/queries.js", () => ({
  useLanguages: () => ({ data: [{ ...yoruba, matchedDialects: [], coverage: { phrases: { total: 3, translated: 2, approved: 1 } } }] }),
  useLanguage: () => ({ data: yoruba }),
  useReference: () => ({ data: { regions: [{ code: "west", name: "West Africa" }], countries: [] } }),
  useLanguageIngredients: () => ({ data: { items: [], meta: { page: 1, totalPages: 1, total: 0 } } }),
  useLanguageDishes: () => ({ data: { items: [], meta: { page: 1, totalPages: 1, total: 0 } } }),
}));

const renderHub = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={["/languages/yo"]}>
        <Routes>
          <Route path="/languages/:code" element={<LanguagesPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );

describe("language hub", () => {
  it("shows native text with its review status, labels AI text, and never hides missing translations", () => {
    renderHub();
    expect(screen.getByText("Mo ní àìlera sí ẹ̀pà.")).toHaveAttribute("lang", "yo");
    expect(screen.getByText("Checked by a native speaker")).toBeInTheDocument();
    expect(screen.getByText("AI-generated · not reviewed")).toBeInTheDocument();
    expect(screen.getByText("Not translated into Yoruba yet.")).toBeInTheDocument();
    expect(screen.getByRole("note")).toHaveTextContent(/not medical advice/);
    expect(screen.getByLabelText(/Listen: I am allergic to groundnut/)).toHaveAttribute("src", "/media/peanut-yo.mp3");
    expect(screen.getByRole("link", { name: "Check a dish with answers in Yoruba" })).toHaveAttribute("href", "/checker?lang=yo");
    expect(screen.getByRole("link", { name: "Community questions in Yoruba" })).toHaveAttribute("href", "/community?language=yo");
  });

  it("copies a phrase and shows it full screen to a cook", async () => {
    const user = userEvent.setup();
    const writeText = vi.spyOn(navigator.clipboard, "writeText").mockResolvedValue();
    renderHub();
    await user.click(screen.getByRole("button", { name: /Copy I am allergic to groundnut/ }));
    expect(writeText).toHaveBeenCalledWith("Mo ní àìlera sí ẹ̀pà.");
    expect(await screen.findByText("Copied ✓")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Show to cook \(I am allergic to groundnut/ }));
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText("Mo ní àìlera sí ẹ̀pà.")).toBeInTheDocument();
    expect(within(dialog).getByText(/not medical advice/)).toBeInTheDocument();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("remembers the chosen language for the checker and community", async () => {
    const user = userEvent.setup();
    renderHub();
    await user.click(screen.getByRole("button", { name: "Use Yoruba on Allergy Africa" }));
    expect(localStorage.getItem("aa.language")).toBe("yo");
    expect(screen.getByText("Your language on Allergy Africa")).toBeInTheDocument();
  });
});
