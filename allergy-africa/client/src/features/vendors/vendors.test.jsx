import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { describe, expect, it, vi } from "vitest";
import { anonymous } from "@/test/mockAuth.js";
import { DishDisclosure } from "./DishDisclosure.jsx";
import { VendorCard } from "./VendorCard.jsx";
import { ClaimsBadge, IdentityBadge, VerificationExplainer } from "./Verification.jsx";

vi.mock("@/context/AuthContext.jsx", () => ({ useAuth: () => anonymous() }));

const claims = (over = {}) => ({ status: "vendor_declared", method: null, checkedAt: null, publicNote: "", notice: "A checked dish means our team reviewed the vendor's statement. It is not a guarantee.", ...over });
const dish = (over = {}) => ({
  id: "d1",
  name: "Egusi soup",
  description: "",
  section: "",
  price: "",
  available: true,
  image: null,
  knowledgeDish: null,
  ingredients: [],
  ingredientListComplete: false,
  allergenDeclaration: "declared",
  allergens: [],
  allergenNotes: "",
  crossContactNotes: "",
  declaredAt: "2026-11-01T00:00:00Z",
  knowledgeGaps: [],
  source: "vendor",
  claims: claims(),
  avoid: null,
  ...over,
});
const wrap = (ui) => render(<QueryClientProvider client={new QueryClient()}><MemoryRouter>{ui}</MemoryRouter></QueryClientProvider>);

describe("dish disclosures", () => {
  it("never calls a dish safe: an empty declaration is the vendor's statement, not a guarantee", () => {
    const { container } = wrap(<DishDisclosure dish={dish()} />);
    expect(screen.getByText(/The vendor lists none. That is their statement, not a guarantee/)).toBeInTheDocument();
    expect(screen.getByText("Vendor's own information, not checked")).toBeInTheDocument();
    expect(container.textContent).not.toMatch(/\bsafe\b/i);
  });

  it("separates 'not provided' from 'none declared', and shows what the database says to ask about", () => {
    wrap(
      <DishDisclosure
        avoid={["shellfish"]}
        dish={dish({
          allergenDeclaration: "not_provided",
          knowledgeDish: { slug: "egusi-soup", name: "Egusi soup" },
          knowledgeGaps: [{ allergen: { slug: "shellfish", name: "Shellfish" }, sources: ["typical_dish"], via: ["Egusi soup"] }],
          avoid: { status: "not_provided", declared: [], usual: [{ slug: "shellfish", name: "Shellfish" }] },
        })}
      />,
    );
    expect(screen.getByText("Not provided. Ask the vendor before ordering.")).toBeInTheDocument();
    expect(screen.getByText("Allergen information not provided")).toBeInTheDocument();
    expect(screen.getByText(/Shellfish: usually in this dish \(Egusi soup\) according to our database, but not declared by the vendor/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Egusi soup" })).toHaveAttribute("href", "/dishes/egusi-soup");
  });

  it("labels checked and disputed statements with their caveats", () => {
    const { rerender } = wrap(<DishDisclosure dish={dish({ claims: claims({ status: "verified", method: "kitchen_visit", checkedAt: "2026-11-20T00:00:00Z" }) })} />);
    expect(screen.getByText(/Checked by Allergy Africa/)).toBeInTheDocument();
    expect(screen.getByText("by kitchen visit")).toBeInTheDocument();
    rerender(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter>
          <DishDisclosure dish={dish({ claims: claims({ status: "disputed", publicNote: "A customer reported undeclared crayfish." }) })} />
        </MemoryRouter>
      </QueryClientProvider>,
    );
    expect(screen.getByText("Reported as possibly inaccurate")).toBeInTheDocument();
    expect(screen.getByRole("note")).toHaveTextContent("A customer reported undeclared crayfish.");
  });
});

describe("verification labels", () => {
  it("keeps business identity and food claims apart", () => {
    render(
      <>
        <IdentityBadge identity={{ status: "verified" }} />
        <ClaimsBadge claims={claims()} />
      </>,
    );
    expect(screen.getByText("✓ Business identity verified")).toBeInTheDocument();
    expect(screen.getByText("Vendor's own information, not checked")).toBeInTheDocument();
  });

  it("explains that a verified identity says nothing about the food", () => {
    const vendor = {
      identity: { status: "verified", method: "site_visit", verifiedAt: "2026-11-01T00:00:00Z", notice: "Identity verification checks who runs the business. It does not check the food, ingredients or allergen information." },
      checkedDishCount: 0,
      dishCount: 3,
      dishes: [dish()],
      allergenNotice: "Allergy Africa does not label any food as allergen-safe.",
    };
    render(<VerificationExplainer vendor={vendor} />);
    const section = screen.getByRole("region", { name: "What has been checked" });
    expect(within(section).getByText(/Verified .* by visit to the premises/)).toBeInTheDocument();
    expect(within(section).getByText(/It does not check the food/)).toBeInTheDocument();
    expect(within(section).getByText(/All dish information comes from the vendor and has not been checked/)).toBeInTheDocument();
  });

  it("summarises a card against the visitor's allergens without implying safety", () => {
    wrap(
      <VendorCard
        avoidNames="Peanut"
        vendor={{
          id: "v1",
          slug: "mama-put",
          name: "Mama Put",
          type: "home_cook",
          tagline: "",
          city: "Lagos",
          country: { code: "NG", name: "Nigeria" },
          cover: null,
          identity: { status: "not_verified" },
          featured: true,
          dishCount: 3,
          checkedDishCount: 1,
          dishNames: ["Suya", "Rice"],
          avoidSummary: { declared_contains: 1, declared_may_contain: 0, usually_contains: 0, not_provided: 0, not_declared: 2 },
        }}
      />,
    );
    expect(screen.getByText("Home cook · Lagos, Nigeria")).toBeInTheDocument();
    expect(screen.getByText("Business identity not verified")).toBeInTheDocument();
    expect(screen.getByText("1 of 3 dishes checked by our team")).toBeInTheDocument();
    expect(screen.getByText("1 dish the vendor says contains them")).toBeInTheDocument();
    expect(screen.getByText("2 dishes where the vendor doesn't declare them (not a guarantee)")).toBeInTheDocument();
    expect(screen.getByTitle(/Not an allergen endorsement/)).toHaveTextContent("Featured");
  });
});
