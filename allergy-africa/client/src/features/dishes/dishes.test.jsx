import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import { describe, expect, it, vi } from "vitest";
import { anonymous } from "@/test/mockAuth.js";
import { DishCard } from "./DishCard.jsx";
import { DishPage } from "./DishPage.jsx";

const base = {
  id: "d1",
  slug: "nyama-choma",
  name: "Nyama Choma",
  description: "Grilled meat.",
  originLabel: "Kenya / Tanzania",
  countries: [{ code: "KE", name: "Kenya" }, { code: "TZ", name: "Tanzania" }],
  regions: [{ code: "east", name: "East Africa" }],
  cuisines: [],
  localNames: [],
  hiddenIngredients: [{ name: "Marinades may contain soy sauce or milk", note: "", ingredient: null }],
  allergens: [],
  ingredients: [
    { name: "Black-eyed beans", slug: "beans", prevalence: "always", note: "", labelWarning: "", allergens: [{ slug: "peanut", name: "Peanut", relation: "cross_reactive" }] },
  ],
  image: null,
  verification: { status: "needs_review", openFlags: [{ code: "drafted_content", message: "Drafted, needs review." }] },
};

describe("DishCard", () => {
  it("never presents a dish without recorded allergens as safe", () => {
    render(<MemoryRouter><DishCard dish={base} avoid={["peanut"]} /></MemoryRouter>);
    expect(screen.getByText(/No allergens recorded — this does not mean it is safe/)).toBeInTheDocument();
    expect(screen.getByText("Awaiting expert review")).toBeInTheDocument();
    expect(screen.getByText("Kenya · Tanzania")).toBeInTheDocument();
    expect(screen.getByText(/Marinades may contain soy sauce or milk/)).toBeInTheDocument();
  });

  it("shows cross-reactivity as a note, not as the allergen being present", () => {
    render(<MemoryRouter><DishCard dish={base} avoid={["peanut"]} /></MemoryRouter>);
    expect(screen.getByText(/some people allergic to peanut also react to this ingredient\. It does not contain peanut/)).toBeInTheDocument();
    expect(screen.queryByText(/Contains Peanut/)).toBeNull();
  });
});

vi.mock("@/context/AuthContext.jsx", () => ({ useAuth: () => anonymous() }));
vi.mock("@/api/services.js", () => ({
  contentApi: {
    dish: vi.fn(async () => ({
      ...base,
      allergens: [{ slug: "soy", name: "Soy", level: "may_contain", sources: ["ingredient", "variation"], via: ["Marinade"] }],
      images: [],
      preparationMethods: [{ method: "grilled", description: "Over charcoal.", source: "editorial_draft" }],
      crossContamination: [],
      declaredAllergens: [],
      allergenReview: [{ slug: "soy", name: "Soy", issue: "not_declared", message: "Soy is implied by the ingredient data (may contain) but is not in the declared allergens." }],
      originalListing: { source: "prototype", region: "Kenya / Tanzania", allergens: [], hidden: [] },
      variations: [{ id: "v1", slug: "marinated", name: "Marinated nyama choma", description: "", countries: [], regions: [], addedIngredients: [], removedIngredients: [], sourceNote: "", verification: { status: "needs_review", openFlags: [] } }],
      related: [{ slug: "suya", name: "Suya", reason: "1 shared ingredient", allergens: [] }],
    })),
  },
}));

describe("DishPage", () => {
  it("explains where each allergen comes from and shows review notes, variations and related dishes", async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={["/dishes/nyama-choma"]}>
          <Routes>
            <Route path="/dishes/:slug" element={<DishPage />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );
    expect(await screen.findByText(/from ingredients, a common variation/)).toBeInTheDocument();
    expect(screen.getByText(/Our sources disagree about this dish/)).toBeInTheDocument();
    expect(screen.getByText(/Originally listed as: no major allergens/)).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Marinated nyama choma" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Suya" })).toHaveAttribute("href", "/dishes/suya");
    expect(screen.getByText(/Drafted by our editors; not yet checked/)).toBeInTheDocument();
    expect(screen.getByText(/No cross-contact notes recorded yet/)).toBeInTheDocument();
  });
});
