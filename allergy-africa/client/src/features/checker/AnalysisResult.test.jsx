import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";
import { baseResult } from "@/test/aiFixtures.js";
import { AnalysisResult } from "./AnalysisResult.jsx";

const renderResult = (result) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>
        <AnalysisResult result={result} />
      </MemoryRouter>
    </QueryClientProvider>,
  );

describe("AnalysisResult", () => {
  it("never presents an empty result as safe, and always asks for human verification", () => {
    renderResult(baseResult);
    expect(
      screen.getByText(
        /No allergens were identified from the information given\. This does not mean the food is safe/,
      ),
    ).toBeInTheDocument();
    expect(screen.getByText("Needs human verification")).toBeInTheDocument();
    expect(screen.getByText(/not a guarantee/)).toBeInTheDocument();
    expect(screen.getByText(/Answered by google\/gemini-3-flash-preview/)).toBeInTheDocument();
  });

  it("groups allergens by likelihood, labels where each came from and flags the avoid list", () => {
    renderResult({
      ...baseResult,
      allergens: [
        {
          allergen: "shellfish",
          name: "Shellfish",
          likelihood: "high",
          reason: "Crayfish was listed.",
          source: "user_input",
          confidence: 0.9,
          relatedIngredients: ["crayfish"],
          matchesAvoidList: true,
        },
        {
          allergen: "fish",
          name: "Fish",
          likelihood: "possible",
          reason: "Stockfish is common.",
          source: "database",
          confidence: null,
          relatedIngredients: [],
          matchesAvoidList: false,
          addedByServer: true,
        },
        {
          allergen: null,
          name: "Mustard",
          likelihood: "unknown",
          reason: "Unclear.",
          source: "inference",
          confidence: 0.2,
          relatedIngredients: [],
          matchesAvoidList: false,
        },
      ],
      detectedIngredients: [
        {
          term: "crayfish",
          name: "Ground crayfish",
          basis: "stated",
          note: "",
          matchedIngredient: "ground-crayfish",
        },
        { term: "", name: "Stock cube", basis: "assumed", note: "Often used." },
      ],
    });
    const high = screen.getByText("Likely present").closest("div");
    expect(within(high).getByRole("link", { name: "Shellfish" })).toHaveAttribute(
      "href",
      "/allergens/shellfish",
    );
    expect(within(high).getByText("You avoid this")).toBeInTheDocument();
    expect(within(high).getByText(/From what you wrote · AI confidence 90%/)).toBeInTheDocument();
    expect(
      screen.getByText(/Allergy Africa database · checked by our safety rules/),
    ).toBeInTheDocument();
    expect(screen.getByText(/AI inference, not verified/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Ground crayfish" })).toHaveAttribute(
      "href",
      "/ingredients/ground-crayfish",
    );
    expect(screen.getByText("Assumed by the AI")).toBeInTheDocument();
  });

  it("shows emergency guidance first, as an alert", () => {
    renderResult({
      ...baseResult,
      emergency: true,
      safetyWarnings: [
        {
          code: "emergency",
          severity: "critical",
          message: "Use the adrenaline auto-injector now and call your local emergency number.",
        },
        ...baseResult.safetyWarnings,
      ],
    });
    const alerts = screen.getAllByRole("alert");
    expect(alerts[0]).toHaveTextContent(
      /Possible severe allergic reaction.*adrenaline auto-injector/,
    );
  });

  it("marks local-language answers and translations for native-speaker checking", () => {
    renderResult({
      ...baseResult,
      answerLanguage: "yo",
      answerLanguageName: "Yoruba",
      questionsForVendor: [{ question: "Ṣé ẹ fi ẹ̀pà sí i?", english: "Did you add peanuts?" }],
      ingredientExplanations: [
        { term: "iru", language: "Yoruba", meaning: "Fermented locust beans", allergenNote: "" },
      ],
    });
    expect(screen.getByText("Ṣé ẹ fi ẹ̀pà sí i?")).toHaveAttribute("lang", "yo");
    expect(screen.getByText("Did you add peanuts?")).toBeInTheDocument();
    expect(screen.getByText(/AI-generated explanations, not reviewed by a language reviewer/)).toBeInTheDocument();
  });

  it("shows language-hub phrases with their review status, separate from the AI's own text", () => {
    renderResult({
      ...baseResult,
      answerLanguage: "yo",
      answerLanguageName: "Yoruba",
      languagePhrases: [
        { key: "peanut", english: "I am allergic to groundnut (peanut).", category: "declare", text: "Mo ní àìlera sí ẹ̀pà.", label: "approved", origin: "imported", aiGenerated: false, aiUnreviewed: false },
        { key: "egg", english: "I am allergic to eggs.", category: "declare", text: "AI egg text", label: "ai_generated_unreviewed", origin: "ai_generated", aiGenerated: true, aiUnreviewed: true },
      ],
    });
    expect(screen.getByRole("heading", { name: "Phrases from our language hub" })).toBeInTheDocument();
    expect(screen.getByText("Mo ní àìlera sí ẹ̀pà.")).toHaveAttribute("lang", "yo");
    expect(screen.getByText("Approved by a language reviewer")).toBeInTheDocument();
    expect(screen.getByText("AI-generated · not reviewed")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "More phrases in the language hub" })).toHaveAttribute("href", "/languages/yo");
  });

  it("explains that unsaved checks can't be rated", () => {
    renderResult({ ...baseResult, id: null, saved: false });
    expect(screen.getByText(/wasn't saved, so it can't be rated/)).toBeInTheDocument();
  });
});
