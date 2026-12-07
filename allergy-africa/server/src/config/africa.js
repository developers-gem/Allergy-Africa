/**
 * African countries (ISO 3166-1 alpha-2) grouped into five regions, following the UN M49
 * sub-regions (Northern, Western, Middle, Eastern and Southern Africa). Used to tag dishes,
 * variations and cuisines so they can be filtered consistently as the catalogue grows.
 */
export const AFRICAN_REGIONS = Object.freeze([
  { code: "north", name: "North Africa" },
  { code: "west", name: "West Africa" },
  { code: "central", name: "Central Africa" },
  { code: "east", name: "East Africa" },
  { code: "south", name: "Southern Africa" },
]);

const C = (code, name, region) => Object.freeze({ code, name, region });

export const AFRICAN_COUNTRIES = Object.freeze([
  C("DZ", "Algeria", "north"),
  C("EG", "Egypt", "north"),
  C("LY", "Libya", "north"),
  C("MA", "Morocco", "north"),
  C("SD", "Sudan", "north"),
  C("TN", "Tunisia", "north"),
  C("BJ", "Benin", "west"),
  C("BF", "Burkina Faso", "west"),
  C("CV", "Cabo Verde", "west"),
  C("CI", "Côte d’Ivoire", "west"),
  C("GM", "Gambia", "west"),
  C("GH", "Ghana", "west"),
  C("GN", "Guinea", "west"),
  C("GW", "Guinea-Bissau", "west"),
  C("LR", "Liberia", "west"),
  C("ML", "Mali", "west"),
  C("MR", "Mauritania", "west"),
  C("NE", "Niger", "west"),
  C("NG", "Nigeria", "west"),
  C("SN", "Senegal", "west"),
  C("SL", "Sierra Leone", "west"),
  C("TG", "Togo", "west"),
  C("AO", "Angola", "central"),
  C("CM", "Cameroon", "central"),
  C("CF", "Central African Republic", "central"),
  C("TD", "Chad", "central"),
  C("CG", "Congo", "central"),
  C("CD", "DR Congo", "central"),
  C("GQ", "Equatorial Guinea", "central"),
  C("GA", "Gabon", "central"),
  C("ST", "São Tomé and Príncipe", "central"),
  C("BI", "Burundi", "east"),
  C("KM", "Comoros", "east"),
  C("DJ", "Djibouti", "east"),
  C("ER", "Eritrea", "east"),
  C("ET", "Ethiopia", "east"),
  C("KE", "Kenya", "east"),
  C("MG", "Madagascar", "east"),
  C("MW", "Malawi", "east"),
  C("MU", "Mauritius", "east"),
  C("MZ", "Mozambique", "east"),
  C("RW", "Rwanda", "east"),
  C("SC", "Seychelles", "east"),
  C("SO", "Somalia", "east"),
  C("SS", "South Sudan", "east"),
  C("TZ", "Tanzania", "east"),
  C("UG", "Uganda", "east"),
  C("ZM", "Zambia", "east"),
  C("ZW", "Zimbabwe", "east"),
  C("BW", "Botswana", "south"),
  C("SZ", "Eswatini", "south"),
  C("LS", "Lesotho", "south"),
  C("NA", "Namibia", "south"),
  C("ZA", "South Africa", "south"),
]);

export const REGION_CODES = Object.freeze(AFRICAN_REGIONS.map((r) => r.code));
export const COUNTRY_CODES = Object.freeze(AFRICAN_COUNTRIES.map((c) => c.code));
const BY_CODE = new Map(AFRICAN_COUNTRIES.map((c) => [c.code, c]));
const REGION_BY_CODE = new Map(AFRICAN_REGIONS.map((r) => [r.code, r]));

export const countryByCode = (code) => BY_CODE.get(String(code).toUpperCase()) ?? null;
export const regionByCode = (code) => REGION_BY_CODE.get(code) ?? null;

/** Regions explicitly given plus the regions of the given countries, in canonical order. */
export function regionsFor(countries = [], regions = []) {
  const set = new Set([...regions, ...countries.map((c) => countryByCode(c)?.region).filter(Boolean)]);
  return REGION_CODES.filter((r) => set.has(r));
}
