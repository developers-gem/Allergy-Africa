import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiRequestError } from "@/api/http.js";
import { aiApi } from "@/api/services.js";
import { baseResult } from "@/test/aiFixtures.js";
import { anonymous } from "@/test/mockAuth.js";
import { AllergenChecker } from "./AllergenChecker.jsx";

const status = { current: { configured: true } };
vi.mock("@/context/AuthContext.jsx", () => ({ useAuth: () => anonymous() }));
vi.mock("@/hooks/queries.js", () => ({
  useAiStatus: () => ({ data: status.current }),
  useLanguages: (flag) => ({
    data:
      flag === "aiAnswers"
        ? [
            { code: "en", name: "English" },
            { code: "yo", name: "Yoruba" },
          ]
        : [
            { code: "yo", name: "Yoruba" },
            { code: "ha", name: "Hausa" },
          ],
  }),
  useAllergens: () => ({
    data: [
      { slug: "peanut", name: "Peanut" },
      { slug: "shellfish", name: "Shellfish" },
    ],
  }),
}));
vi.mock("@/api/services.js", () => ({ aiApi: { analyze: vi.fn(), feedback: vi.fn() } }));

const renderChecker = (props) =>
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { mutations: { retry: false } } })}
    >
      <MemoryRouter>
        <AllergenChecker {...props} />
      </MemoryRouter>
    </QueryClientProvider>,
  );

beforeEach(() => {
  status.current = { configured: true };
  aiApi.analyze.mockReset();
  aiApi.feedback.mockReset();
  localStorage.clear();
});

describe("AllergenChecker", () => {
  it("sends the mode, text, answer language and avoid list, and shows the answer", async () => {
    const user = userEvent.setup();
    aiApi.analyze.mockResolvedValue({
      ...baseResult,
      identifiedDish: "Egusi soup",
      summary: "Egusi soup usually contains crayfish.",
    });
    renderChecker();
    await user.click(screen.getByText("Dish name"));
    await user.type(screen.getByLabelText("Enter the name of an African dish"), "Egusi soup");
    await user.click(screen.getByRole("radio", { name: "Yoruba" }));
    await user.click(screen.getByRole("button", { name: "Peanut" }));
    await user.click(screen.getByRole("button", { name: "Check allergens" }));
    expect(aiApi.analyze).toHaveBeenCalledWith(
      {
        mode: "dish_name",
        text: "Egusi soup",
        answerLanguage: "yo",
        inputLanguage: "auto",
        avoid: ["peanut"],
        saveToHistory: true,
      },
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );
    expect(await screen.findByText("Egusi soup usually contains crayfish.")).toBeInTheDocument();
  });

  it("asks which language local names are in", async () => {
    const user = userEvent.setup();
    aiApi.analyze.mockResolvedValue(baseResult);
    renderChecker();
    await user.click(screen.getByText("Local language"));
    await user.selectOptions(screen.getByLabelText("Language you wrote in"), "ha");
    await user.type(screen.getByLabelText(/any African language/), "Tsire da yaji");
    await user.click(screen.getByRole("checkbox", { name: /Keep this check for 30 days/ }));
    await user.click(screen.getByRole("button", { name: "Check allergens" }));
    expect(aiApi.analyze.mock.calls[0][0]).toMatchObject({
      mode: "local_language",
      inputLanguage: "ha",
      saveToHistory: false,
    });
  });

  it("answers in the language chosen in the language hub (?lang=), and says when AI answers aren't available", async () => {
    const user = userEvent.setup();
    aiApi.analyze.mockResolvedValue(baseResult);
    const { unmount } = renderChecker({ initialLanguage: "yo" });
    expect(screen.getByRole("radio", { name: "Yoruba" })).toBeChecked();
    await user.type(screen.getByLabelText(/Describe the meal/), "Rice and stew");
    await user.click(screen.getByRole("button", { name: "Check allergens" }));
    expect(aiApi.analyze.mock.calls[0][0]).toMatchObject({ answerLanguage: "yo" });
    unmount();
    renderChecker({ initialLanguage: "ha" }); // Hausa has no AI answers in this mock
    expect(screen.getByRole("radio", { name: "English" })).toBeChecked();
    expect(screen.getByText(/AI answers aren.t available in Hausa yet/)).toBeInTheDocument();
    await user.click(screen.getByText("Local language"));
    expect(screen.getByLabelText("Language you wrote in")).toHaveValue("ha");
  });

  it("offers a retry that resends the same request", async () => {
    const user = userEvent.setup();
    aiApi.analyze
      .mockRejectedValueOnce(
        new ApiRequestError({
          status: 504,
          code: "AI_TIMEOUT",
          message: "The AI took too long to answer. Please try again.",
        }),
      )
      .mockResolvedValueOnce(baseResult);
    renderChecker({ initialText: "Suya" });
    await user.click(screen.getByRole("button", { name: "Check allergens" }));
    expect(await screen.findByText("The AI took too long")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(aiApi.analyze).toHaveBeenCalledTimes(2));
    expect(aiApi.analyze.mock.calls[1][0]).toEqual(aiApi.analyze.mock.calls[0][0]);
    expect(await screen.findByText("Needs human verification")).toBeInTheDocument();
  });

  it("waits out a rate limit before allowing another check", async () => {
    const user = userEvent.setup();
    aiApi.analyze.mockRejectedValue(
      new ApiRequestError({
        status: 429,
        code: "AI_RATE_LIMITED",
        message: "Too many AI requests right now.",
        retryAfter: 30,
      }),
    );
    renderChecker({ initialText: "Suya" });
    await user.click(screen.getByRole("button", { name: "Check allergens" }));
    expect(await screen.findByRole("button", { name: /Try again in 30s/ })).toBeDisabled();
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
  });

  it("explains when the AI isn't configured and does not submit", () => {
    status.current = { configured: false };
    renderChecker({ initialText: "Suya" });
    expect(screen.getByText(/isn't configured on this server yet/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Check allergens" })).toBeDisabled();
  });

  it("says so when a super administrator has switched the AI off", () => {
    status.current = { configured: false, disabled: true };
    renderChecker({ initialText: "Suya" });
    expect(screen.getByText(/switched off at the moment/)).toBeInTheDocument();
    expect(screen.queryByText(/isn't configured/)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Check allergens" })).toBeDisabled();
  });

  it("lets guests rate an answer with their feedback token", async () => {
    const user = userEvent.setup();
    aiApi.analyze.mockResolvedValue({ ...baseResult, feedbackToken: "tok_123" });
    aiApi.feedback.mockResolvedValue({ rating: "not_helpful" });
    renderChecker({ initialText: "Suya" });
    await user.click(screen.getByRole("button", { name: "Check allergens" }));
    await user.click(await screen.findByRole("button", { name: "No" }));
    await user.click(screen.getByLabelText("It missed an allergen"));
    await user.type(screen.getByLabelText(/Tell us more/), "Yaji has peanuts.");
    await user.click(screen.getByRole("button", { name: "Send feedback" }));
    expect(aiApi.feedback).toHaveBeenCalledWith("a1", {
      rating: "not_helpful",
      issues: ["missed_allergen"],
      comment: "Yaji has peanuts.",
      feedbackToken: "tok_123",
    });
    expect(await screen.findByText(/your feedback was saved/)).toBeInTheDocument();
  });
});
