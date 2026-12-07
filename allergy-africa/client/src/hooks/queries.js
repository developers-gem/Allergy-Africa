import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { aiApi, communityApi, contentApi, vendorApi } from "@/api/services.js";

const STATIC = { staleTime: 10 * 60_000 };

export const queryKeys = {
  vendors: ["vendors"],
  questions: ["questions"],
};

export const useAllergens = () => useQuery({ queryKey: ["allergens"], queryFn: contentApi.allergens, ...STATIC });
export const useLanguages = (flag, filters = {}) =>
  useQuery({ queryKey: ["languages", flag ?? "all", filters], queryFn: () => contentApi.languages(flag, filters), placeholderData: keepPreviousData, staleTime: 5 * 60_000 });
export const useLanguage = (code, { dialect } = {}) =>
  useQuery({ queryKey: ["language", code, dialect ?? null], queryFn: () => contentApi.language(code, { dialect }), enabled: Boolean(code), placeholderData: keepPreviousData, staleTime: 5 * 60_000 });
export const useLanguageIngredients = (code, filters) =>
  useQuery({ queryKey: ["language-ingredients", code, filters], queryFn: () => contentApi.languageIngredients(code, filters), enabled: Boolean(code), placeholderData: keepPreviousData });
export const useLanguageDishes = (code, filters) =>
  useQuery({ queryKey: ["language-dishes", code, filters], queryFn: () => contentApi.languageDishes(code, filters), enabled: Boolean(code), placeholderData: keepPreviousData });
export const usePhrase = (key) => useQuery({ queryKey: ["phrase", key], queryFn: () => contentApi.phrase(key), ...STATIC });
export const useDishes = (filters) =>
  useQuery({ queryKey: ["dishes", filters], queryFn: () => contentApi.dishes(filters), placeholderData: keepPreviousData });
export const useDish = (slug) => useQuery({ queryKey: ["dish", slug], queryFn: () => contentApi.dish(slug), enabled: Boolean(slug) });
export const useDishFacets = () => useQuery({ queryKey: ["dish-facets"], queryFn: contentApi.dishFacets, staleTime: 5 * 60_000 });
export const useIngredients = (filters) =>
  useQuery({ queryKey: ["ingredients", filters], queryFn: () => contentApi.ingredients(filters), placeholderData: keepPreviousData });
export const useIngredient = (slug) => useQuery({ queryKey: ["ingredient", slug], queryFn: () => contentApi.ingredient(slug), enabled: Boolean(slug) });
export const useAllergen = (slug) => useQuery({ queryKey: ["allergen", slug], queryFn: () => contentApi.allergen(slug), enabled: Boolean(slug) });
export const useCuisines = () => useQuery({ queryKey: ["cuisines"], queryFn: contentApi.cuisines, ...STATIC });
export const useArticles = (filters) => useQuery({ queryKey: ["articles", filters], queryFn: () => contentApi.articles(filters), placeholderData: keepPreviousData });
export const useArticle = (slug) => useQuery({ queryKey: ["article", slug], queryFn: () => contentApi.article(slug), enabled: Boolean(slug) });
export const useReference = () => useQuery({ queryKey: ["reference"], queryFn: contentApi.reference, staleTime: 60 * 60_000 });
export const useVendors = (filters) =>
  useQuery({ queryKey: [...queryKeys.vendors, filters], queryFn: () => vendorApi.list(filters), placeholderData: keepPreviousData });
export const useVendorFacets = (country) => useQuery({ queryKey: [...queryKeys.vendors, "facets", country ?? null], queryFn: () => vendorApi.facets(country), staleTime: 5 * 60_000 });
export const useVendor = (slug, avoid = []) =>
  useQuery({ queryKey: [...queryKeys.vendors, "detail", slug, avoid], queryFn: () => vendorApi.get(slug, { avoid }), enabled: Boolean(slug), placeholderData: keepPreviousData });
/** Waits for the session to be restored: lists carry per-user fields (saved, own posts) and "saved"/"mine" need a session. */
export const useQuestions = (filters, { ready = true } = {}) =>
  useQuery({ queryKey: [...queryKeys.questions, filters], queryFn: () => communityApi.list(filters), placeholderData: keepPreviousData, enabled: ready });
export const useAiStatus = () => useQuery({ queryKey: ["ai-status"], queryFn: aiApi.status, staleTime: 60_000 });
