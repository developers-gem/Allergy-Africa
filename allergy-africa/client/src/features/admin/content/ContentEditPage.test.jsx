import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { contentAdminApi } from "@/api/services.js";
import { authState, signedIn } from "@/test/mockAuth.js";
import { ContentEditPage } from "./ContentEditPage.jsx";

vi.mock("@/context/AuthContext.jsx", () => ({ useAuth: () => authState.current }));
vi.mock("@/hooks/queries.js", () => ({
  useReference: () => ({ isLoading: false, data: { regions: [{ code: "west", name: "West Africa" }], countries: [{ code: "GH", name: "Ghana", region: "west" }], contentSources: ["editor"], allergenRelations: ["contains"] } }),
}));
vi.mock("@/api/services.js", () => ({
  contentAdminApi: { get: vi.fn(), create: vi.fn(), update: vi.fn(), list: vi.fn(async () => ({ items: [], meta: {} })) },
}));

const cuisine = {
  id: "c1",
  version: 3,
  name: "West African",
  slug: "west-african",
  description: "",
  countries: ["GH"],
  regions: ["west"],
  staples: ["Rice"],
  allergenNotes: [],
  status: "published",
  verification: { status: "verified", flags: [], notes: "" },
};

function renderAt(path) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/admin/content/:type/:id" element={<ContentEditPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("ContentEditPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    authState.current = signedIn({ role: "content_editor", permissions: ["content:write", "content:publish", "content:verify"] });
  });

  it("creates a record with the form values", async () => {
    contentAdminApi.create.mockResolvedValue({ ...cuisine, id: "new1" });
    renderAt("/admin/content/cuisines/new");
    await userEvent.type(screen.getByLabelText(/^Name/), "Central African");
    await userEvent.selectOptions(screen.getByLabelText("Countries"), "GH");
    await userEvent.type(screen.getByLabelText("Staples"), "Cassava{enter}Plantain");
    await userEvent.click(screen.getByRole("button", { name: "Create regional cuisine" }));
    expect(contentAdminApi.create).toHaveBeenCalledWith("cuisines", expect.objectContaining({ name: "Central African", countries: ["GH"], staples: ["Cassava", "Plantain"], slug: "" }));
  });

  it("sends the loaded version, warns before editing verified records and explains version conflicts", async () => {
    contentAdminApi.get.mockResolvedValue(cuisine);
    const conflict = Object.assign(new Error("Someone else changed this record since you opened it."), { code: "VERSION_CONFLICT", details: [] });
    contentAdminApi.update.mockRejectedValue(conflict);
    renderAt("/admin/content/cuisines/c1");
    expect(await screen.findByText(/Saving changes sends it back for expert review/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Save changes" }));
    expect(contentAdminApi.update).toHaveBeenCalledWith("cuisines", "c1", expect.objectContaining({ version: 3, name: "West African" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/Someone else changed this record/);
    expect(screen.getByRole("button", { name: /Reload/ })).toBeInTheDocument();
  });

  it("shows server validation errors next to the field", async () => {
    contentAdminApi.create.mockRejectedValue(Object.assign(new Error("Request validation failed"), { details: [{ path: "name", message: "Too small: expected string to have >=2 characters" }] }));
    renderAt("/admin/content/cuisines/new");
    await userEvent.click(screen.getByRole("button", { name: "Create regional cuisine" }));
    expect(await screen.findByText(/Too small/)).toBeInTheDocument();
    expect(screen.getByLabelText(/^Name/)).toHaveAttribute("aria-invalid", "true");
  });
});
