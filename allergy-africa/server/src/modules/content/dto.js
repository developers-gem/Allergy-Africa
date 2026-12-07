import { countryByCode, regionByCode } from "../../config/africa.js";

/** Small shared mappers for public food-knowledge responses. */
export const countryDto = (code) => {
  const c = countryByCode(code);
  return c ? { code: c.code, name: c.name, region: c.region } : { code, name: code, region: null };
};
export const regionDto = (code) => ({ code, name: regionByCode(code)?.name ?? code });
export const refDto = (doc) => (doc && doc.slug ? { slug: doc.slug, name: doc.name ?? doc.title } : null);
export const compact = (items) => (items ?? []).map(refDto).filter(Boolean);
export const allergenRefDto = (a) => (a?.slug ? { slug: a.slug, name: a.name } : null);
