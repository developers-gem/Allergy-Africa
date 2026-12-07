import { describe, expect, it } from "vitest";
import { CONTENT_TYPES } from "./contentTypes.js";
import { groupErrors, toFormState, toPayload } from "./form.js";

describe("CMS form conversion", () => {
  const fields = CONTENT_TYPES.dishes.fields;

  it("builds empty state for a new record and an API payload with ids", () => {
    const state = toFormState(fields, null);
    expect(state).toMatchObject({ name: "", ingredients: [], cuisines: [], allergenDeclarationRecorded: false });
    state.name = "Banga soup";
    state.cuisines = [{ id: "c1", label: "West African" }];
    state.ingredients = [{ ingredient: { id: "i1", label: "Palm oil" }, displayName: "Palm fruit", prevalence: "always", note: "" }];
    state.localNames = [{ text: "Ofe akwu", language: "IG ", label: "" }];
    const body = toPayload(fields, state);
    expect(body.cuisines).toEqual(["c1"]);
    expect(body.ingredients[0].ingredient).toBe("i1");
    expect(body.localNames[0]).toEqual({ text: "Ofe akwu", language: "ig", label: null });
    expect(Object.keys(body).sort()).toEqual(fields.map((f) => f.name).sort()); // nothing the server would reject as unknown
  });

  it("round-trips an admin record and groups server errors by field", () => {
    const record = { name: "Suya", cuisines: [{ id: "c1", label: "West African" }], ingredients: [{ ingredient: { id: "i2", label: "Yaji" }, displayName: "Yaji", prevalence: "always", note: "" }], commonUses: undefined };
    const state = toFormState(fields, record);
    expect(state.cuisines[0].label).toBe("West African");
    expect(toPayload(fields, state).ingredients[0].ingredient).toBe("i2");
    expect(groupErrors({ details: [{ path: "ingredients.0.displayName", message: "Required" }, { path: "name", message: "Too short" }] })).toEqual({ ingredients: ["0.displayName: Required"], name: ["Too short"] });
  });
});
