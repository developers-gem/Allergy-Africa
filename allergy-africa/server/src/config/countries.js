import { AFRICAN_COUNTRIES, countryByCode } from "./africa.js";

/**
 * Every ISO 3166-1 alpha-2 country code. Vendors of African food are listed wherever they trade,
 * including the diaspora, so vendor addresses accept any country. Names come from the runtime's
 * ICU data (Intl.DisplayNames), with the curated African names taking precedence.
 */
const ALL_CODES =
  "AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS XK YE YT ZA ZM ZW".split(" ");

const displayNames = new Intl.DisplayNames(["en"], { type: "region", fallback: "code" });
const AFRICAN = new Set(AFRICAN_COUNTRIES.map((c) => c.code));

export const WORLD_COUNTRIES = Object.freeze(
  ALL_CODES.map((code) =>
    Object.freeze({ code, name: countryByCode(code)?.name ?? displayNames.of(code), region: countryByCode(code)?.region ?? null, africa: AFRICAN.has(code) }),
  ).sort((a, b) => Number(b.africa) - Number(a.africa) || a.name.localeCompare(b.name)),
);
export const WORLD_COUNTRY_CODES = Object.freeze(new Set(ALL_CODES));
const BY_CODE = new Map(WORLD_COUNTRIES.map((c) => [c.code, c]));
export const worldCountry = (code) => BY_CODE.get(String(code ?? "").toUpperCase()) ?? null;
export const worldCountryDto = (code) => {
  const c = worldCountry(code);
  return c ? { code: c.code, name: c.name, africa: c.africa } : null;
};
