import { describe, expect, it } from "vitest";
import { hasPermission, PERMISSIONS } from "../src/config/permissions.js";
import { normalizeText, slugify } from "../src/lib/text.js";
import { AFRICAN_COUNTRIES, regionsFor } from "../src/config/africa.js";
import { computeDishAllergens } from "../src/modules/dishes/dish.allergens.js";
import { loadConfig } from "../src/config/env.js";

describe("computeDishAllergens", () => {
  const ingredients = new Map([
    ["paste", { allergens: [{ allergen: "peanut", relation: "contains" }] }],
    ["cube", { allergens: [{ allergen: "soy", relation: "may_contain" }] }],
    ["egg", { allergens: [{ allergen: "egg", relation: "contains" }] }],
    ["oil", { allergens: [{ allergen: "peanut", relation: "contains" }] }],
    ["ghee", { allergens: [{ allergen: "milk", relation: "derived_from" }] }],
    ["beans", { allergens: [{ allergen: "peanut", relation: "cross_reactive" }] }],
    ["crayfish", { allergens: [{ allergen: "shellfish", relation: "contains" }] }],
  ]);
  const names = new Map([["peanut", "Peanut"], ["fish", "Fish"], ["milk", "Milk"], ["egg", "Egg"], ["soy", "Soy"], ["shellfish", "Shellfish"], ["sesame", "Sesame"]]);
  const levels = (summary) => Object.fromEntries(summary.map((s) => [s.allergen, s.level]));

  it("derives contains / may_contain from ingredients and keeps the strongest level", () => {
    const { summary, review } = computeDishAllergens(
      {
        ingredients: [
          { ingredient: "oil", displayName: "Groundnut oil (some vendors)", prevalence: "sometimes" },
          { ingredient: "paste", displayName: "Groundnut paste", prevalence: "always" },
          { ingredient: "cube", displayName: "Seasoning cubes", prevalence: "always" },
          { ingredient: "egg", displayName: "Egg (some recipes)", prevalence: "sometimes" },
          { ingredient: "ghee", displayName: "Ghee", prevalence: "always" },
        ],
      },
      [],
      ingredients,
    );
    expect(levels(summary)).toEqual({ peanut: "contains", soy: "may_contain", egg: "may_contain", milk: "contains" });
    expect(summary.find((s) => s.allergen === "peanut").via).toEqual(["Groundnut oil (some vendors)", "Groundnut paste"]);
    expect(review).toEqual([]); // nothing declared, nothing to compare
  });

  it("never drops a declared allergen, and flags every disagreement with the ingredient data", () => {
    const { summary, review } = computeDishAllergens(
      {
        ingredients: [
          { ingredient: "paste", displayName: "Groundnut paste", prevalence: "always" },
          { ingredient: "egg", displayName: "Egg (some recipes)", prevalence: "sometimes" },
        ],
        declaredAllergens: [
          { allergen: "sesame", level: "contains", source: "original_listing" },
          { allergen: "egg", level: "contains", source: "original_listing" },
        ],
        allergenDeclarationRecorded: true,
      },
      [],
      ingredients,
      names,
    );
    expect(levels(summary)).toEqual({ peanut: "contains", egg: "contains", sesame: "contains" });
    expect(summary.find((s) => s.allergen === "sesame").sources).toEqual(["declared"]);
    expect(Object.fromEntries(review.map((r) => [r.allergen, r.issue]))).toEqual({ peanut: "not_declared", egg: "level_differs", sesame: "not_explained_by_ingredients" });
    expect(review.find((r) => r.allergen === "egg").message).toMatch(/Egg is declared as "contains" but the ingredient data implies "may contain"/);
  });

  it("treats an empty but recorded declaration as a statement to check", () => {
    const { review } = computeDishAllergens({ ingredients: [{ ingredient: "cube", displayName: "Cubes", prevalence: "always" }], declaredAllergens: [], allergenDeclarationRecorded: true }, [], ingredients, names);
    expect(review).toEqual([expect.objectContaining({ allergen: "soy", issue: "not_declared" })]);
  });

  it("adds variations, linked hidden ingredients and cross-contact as 'may contain'; ignores cross-reactivity", () => {
    const { summary } = computeDishAllergens(
      {
        ingredients: [{ ingredient: "beans", displayName: "Black-eyed beans", prevalence: "always" }],
        hiddenIngredients: [{ name: "Crayfish powder", ingredient: "crayfish" }, { name: "Unlinked note", ingredient: null }],
        crossContamination: [{ note: "Shared fryer", allergens: ["fish"] }],
      },
      [{ name: "Party version", addedIngredients: [{ ingredient: "egg", displayName: "Boiled egg", prevalence: "always" }] }],
      ingredients,
    );
    expect(levels(summary)).toEqual({ shellfish: "may_contain", egg: "may_contain", fish: "may_contain" });
    expect(summary.find((s) => s.allergen === "egg")).toMatchObject({ sources: ["variation"], via: ["Boiled egg (Party version)"] });
    expect(summary.find((s) => s.allergen === "fish").sources).toEqual(["cross_contact"]);
  });

  it("fails loudly on unknown ingredients", () => {
    expect(() => computeDishAllergens({ ingredients: [{ ingredient: "nope", displayName: "x", prevalence: "always" }] }, [], ingredients)).toThrow();
  });
});

describe("africa reference data", () => {
  it("has 54 countries in five regions and derives regions from countries", () => {
    expect(AFRICAN_COUNTRIES).toHaveLength(54);
    expect(new Set(AFRICAN_COUNTRIES.map((c) => c.code)).size).toBe(54);
    expect(regionsFor(["NG", "KE"], [])).toEqual(["west", "east"]);
    expect(regionsFor([], ["south", "west"])).toEqual(["west", "south"]);
  });
});

describe("permissions", () => {
  it("grants by role and never lets plain users moderate or manage users", () => {
    expect(hasPermission("user", "community:post")).toBe(true);
    expect(hasPermission("user", "moderation:manage")).toBe(false);
    expect(hasPermission("moderator", "moderation:manage")).toBe(true);
    expect(hasPermission("content_editor", "user:manage")).toBe(false);
    expect(hasPermission("admin", "system:configure")).toBe(false);
    expect(hasPermission("super_admin", "system:configure")).toBe(true);
    expect(hasPermission(undefined, "community:post")).toBe(false);
    expect(Object.isFrozen(PERMISSIONS.user)).toBe(true);
  });
});

describe("text helpers", () => {
  it("normalises tone marks and builds slugs", () => {
    expect(normalizeText("Ọbẹ̀  ẸGÚSÍ")).toBe("obe egusi");
    expect(slugify("Nyama Choma with Kachumbari")).toBe("nyama-choma-with-kachumbari");
    expect(slugify("Mafé")).toBe("mafe");
  });
});

describe("environment config", () => {
  it("refuses to start with a weak JWT secret or missing database URI", () => {
    expect(() => loadConfig({ JWT_ACCESS_SECRET: "short" })).toThrow(/MONGODB_URI[\s\S]*JWT_ACCESS_SECRET/);
  });
  it("refuses insecure overrides in production", () => {
    const prod = {
      NODE_ENV: "production",
      MONGODB_URI: "mongodb://x",
      JWT_ACCESS_SECRET: "q8Vt2mZ1xL0pR7sK4wN9bH3cJ6dF5gY8uE2iO1aT",
      EMAIL_TRANSPORT: "smtp",
      SMTP_URL: "smtp://mail.test",
      APP_URL: "https://allergyafrica.test",
      CORS_ORIGINS: "https://allergyafrica.test",
      UPLOAD_DIR: "/data/uploads",
    };
    expect(loadConfig(prod)).toMatchObject({ cookieSecure: true, rateLimitEnabled: true });
    expect(() => loadConfig({ ...prod, COOKIE_SECURE: "false" })).toThrow(/COOKIE_SECURE/);
    expect(() => loadConfig({ ...prod, RATE_LIMIT_ENABLED: "false" })).toThrow(/RATE_LIMIT_ENABLED/);
    expect(() => loadConfig({ ...prod, APP_URL: "http://allergyafrica.test" })).toThrow(/APP_URL/);
    expect(() => loadConfig({ ...prod, CORS_ORIGINS: "https://allergyafrica.test,http://localhost:5173" })).toThrow(/CORS_ORIGINS/);
    expect(() => loadConfig({ ...prod, CORS_ORIGINS: "*" })).toThrow(/CORS_ORIGINS/);
    expect(() => loadConfig({ ...prod, JWT_ACCESS_SECRET: "change-me-change-me-change-me-change-me" })).toThrow(/placeholder/);
    expect(() => loadConfig({ ...prod, JWT_ACCESS_SECRET: "a".repeat(40) })).toThrow(/placeholder/);
    expect(() => loadConfig({ ...prod, UPLOAD_DIR: "" })).toThrow(/UPLOAD_DIR/);
  });
  it("marks AI configured only when URL, key and model are all set", () => {
    const base = { MONGODB_URI: "mongodb://x", JWT_ACCESS_SECRET: "x".repeat(32) };
    expect(loadConfig(base).ai.configured).toBe(false);
    expect(loadConfig({ ...base, AI_GATEWAY_BASE_URL: "https://g.test/v1/", AI_GATEWAY_API_KEY: "k", AI_MODEL: "m" }).ai).toMatchObject({ configured: true, baseUrl: "https://g.test/v1" });
  });
});
