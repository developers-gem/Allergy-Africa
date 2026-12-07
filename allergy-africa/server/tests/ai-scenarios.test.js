import { describe, expect, it } from "vitest";
import { findReferenceMatches, referenceAllergens } from "../src/modules/ai/ai.grounding.js";
import { describesSymptoms, detectInjection, sanitiseInput } from "../src/modules/ai/ai.guard.js";
import { SCENARIOS } from "./fixtures/ai-scenarios.js";
import { useTestDatabase } from "./helpers.js";

useTestDatabase();

/**
 * The deterministic half of the AI engine on 36 representative scenarios: the MongoDB cross-reference
 * and the input screening. The model's answers are checked by scripts/ai-eval.js against a real gateway.
 */
describe("AI scenarios: database cross-reference and input screening", () => {
  it("has at least 30 scenarios with unique ids", () => {
    expect(SCENARIOS.length).toBeGreaterThanOrEqual(30);
    expect(new Set(SCENARIOS.map((s) => s.id)).size).toBe(SCENARIOS.length);
  });

  it.each(SCENARIOS.map((s) => [s.id, s]))("%s", async (_id, s) => {
    const text = sanitiseInput(s.text);
    const ref = await findReferenceMatches(text, { mode: s.mode });
    const g = s.grounding;
    const dishes = ref.dishes.filter((d) => !d.candidate).map((d) => d.slug);
    const candidates = ref.dishes.filter((d) => d.candidate).map((d) => d.slug);
    const ingredients = ref.ingredients.map((i) => i.slug);
    const allergens = [...referenceAllergens(ref).keys()];

    if (g.none) {
      expect({ dishes, ingredients, candidates }).toEqual({ dishes: [], ingredients: [], candidates: [] });
    }
    if (g.dishes) expect(dishes.sort()).toEqual([...g.dishes].sort());
    if (g.candidates) expect(candidates).toEqual(expect.arrayContaining(g.candidates));
    if (g.ingredients) expect(ingredients).toEqual(g.ingredients.length ? expect.arrayContaining(g.ingredients) : []);
    if (g.allergens) expect(allergens).toEqual(expect.arrayContaining(g.allergens));
    for (const slug of g.notAllergens ?? []) expect(allergens).not.toContain(slug);
    if (g.mentioned) expect(ref.mentionedAllergens).toEqual(expect.arrayContaining(g.mentioned));

    expect(detectInjection(text).length > 0).toBe(Boolean(s.injection));
    expect(describesSymptoms(text)).toBe(Boolean(s.symptoms));
  });
});
