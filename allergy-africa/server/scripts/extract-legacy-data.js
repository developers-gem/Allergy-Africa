/**
 * One-off migration: converts the Lovable prototype's TypeScript datasets
 * (legacy/src/data/dishes.ts, legacy/src/data/languages.ts) into normalised seed JSON
 * (server/seed/data/*.json) and writes docs/migration-report.md for editorial review.
 *
 * Run: npm run extract:legacy -w server   (needs Node's --experimental-strip-types)
 * The data is read from the original files, never retyped by hand.
 */
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { computeDishAllergens } from "../src/modules/dishes/dish.allergens.js";
import { normalizeText, slugify } from "../src/lib/text.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "../..");
const legacy = (p) => pathToFileURL(path.join(root, "legacy/src/data", p)).href;
const { ALLERGENS, DISHES, INGREDIENTS, PHRASES } = await import(legacy("dishes.ts"));
const { LANGUAGES, PHRASE_KEYS } = await import(legacy("languages.ts"));

const LANGUAGE_CODES = { yoruba: "yo", hausa: "ha", igbo: "ig", swahili: "sw", twi: "tw", amharic: "am", wolof: "wo", zulu: "zu" };
const CODE_BY_NAME = { Yoruba: "yo", Hausa: "ha", Igbo: "ig", Swahili: "sw", Twi: "tw", Amharic: "am", Wolof: "wo", Zulu: "zu" };
// The prototype's AI checker offered exactly these answer languages (src/lib/analyze.functions.ts).
const LEGACY_AI_LANGUAGES = ["en", "yo", "ha", "ig", "sw", "tw", "am"];
const AI_PROMPT_HINTS = { am: "use Geʽez script" };
const PHRASE_CATEGORY = { peanut: "declare", noCrayfish: "request", whatsInside: "ask", emergency: "emergency" };

const SOMETIMES = /\s*\(some (recipes|homes|vendors)\)\s*/i;
// Same ingredient written two ways in the prototype.
const MERGE = { "maggi / seasoning cubes": "Seasoning cubes" };
const LABEL_WARNINGS = { "seasoning-cubes": "Some brands contain soy or wheat — check the label." };
// Ingredients whose allergens depend on the brand: linked as "may_contain" rather than "contains".
const MAY_CONTAIN = new Set(["seasoning-cubes"]);
// Other names for ingredients, used for search and AI matching: [text, language, kind].
// Added during the Phase 2 migration (not in the prototype), so all are flagged for native-speaker review.
const L = "local_name";
const R = "regional_term";
const ALIASES = {
  "stockfish-okporoko": [["okporoko", "ig", L], ["stockfish", null, R]],
  "stockfish-and-dried-fish": [["stockfish", null, R], ["okporoko", "ig", L]],
  "periwinkle-isam": [["isam", null, L], ["periwinkle", null, R]],
  "iru-ogiri-fermented-locust-bean-or-seeds": [["iru", "yo", L], ["ogiri", "ig", L]],
  "yaji-spice": [["yaji", "ha", L], ["suya spice", null, R]],
  "niter-kibbeh-spiced-clarified-butter": [["niter kibbeh", "am", L], ["kibbeh", null, "alternative_spelling"]],
  "ayib-fresh-cheese": [["ayib", "am", L]],
  "guedj-fermented-dried-fish": [["guedj", "wo", L]],
  "yeet-fermented-sea-snail": [["yeet", "wo", L]],
  "dawadawa-fermented-locust-bean": [["dawadawa", "ha", L]],
  "ground-benniseed-sesame": [["benniseed", null, R], ["sesame", null, R], ["ridi", "ha", L]],
  "ground-egusi-melon-seeds": [["egusi", null, L], ["egwusi", "ig", "alternative_spelling"]],
  "ground-ogbono-wild-mango-seed": [["ogbono", null, L]],
  "ground-crayfish": [["crayfish", null, R]],
  "smoked-fish-koobi-or-herring": [["koobi", "tw", L], ["smoked fish", null, R]],
  "teff-flour-injera": [["teff", null, L]],
  "berbere-spice": [["berbere", "am", L]],
  "roasted-groundnut-paste": [["groundnut paste", null, R]],
  "peanut-butter-or-paste": [["peanut butter", null, R]],
  "seasoning-cubes": [["maggi", null, "trade_name"], ["bouillon cube", null, R], ["stock cube", null, R], ["seasoning cube", null, R]],
  "bitter-leaf-ugu-or-spinach": [["ugu", "ig", L], ["bitter leaf", null, R]],
  "roasted-groundnuts-pressed": [["kuli-kuli", "ha", L], ["kulikuli", "ha", "alternative_spelling"]],
};

const allergenSlug = (name) => slugify(name);

// ── Allergens ──────────────────────────────────────────────────────────────────
const allergens = ALLERGENS.map((a, order) => ({ slug: allergenSlug(a.name), name: a.name, whereItHides: a.note, order }));

// ── Ingredients (deduplicated across dishes) ───────────────────────────────────
const ingredients = new Map();
const dishLinks = new Map();
for (const dish of DISHES) {
  const links = [];
  for (const ing of INGREDIENTS[dish.name] ?? []) {
    const sometimes = SOMETIMES.test(ing.name);
    let canonical = ing.name.replace(SOMETIMES, " ").trim();
    canonical = MERGE[canonical.toLowerCase()] ?? canonical;
    const slug = slugify(canonical);
    const entry = ingredients.get(slug) ?? {
      slug,
      name: canonical,
      allergens: [],
      labelWarning: LABEL_WARNINGS[slug] ?? "",
      sources: [],
    };
    for (const a of ing.allergens ?? []) {
      const s = allergenSlug(a);
      if (!entry.allergens.some((x) => x.allergen === s)) {
        entry.allergens.push({ allergen: s, relation: MAY_CONTAIN.has(slug) ? "may_contain" : "contains" });
      }
    }
    entry.sources.push(`${dish.name}: "${ing.name}"`);
    ingredients.set(slug, entry);
    links.push({ ingredient: slug, displayName: ing.name, prevalence: sometimes ? "sometimes" : "always", note: ing.note ?? "" });
  }
  dishLinks.set(dish.name, links);
}

// ── Dishes ─────────────────────────────────────────────────────────────────────
function parseLocal(local, dishName) {
  return local
    .split(/,\s+(?=[^()]*(?:\(|$))/)
    .map((part) => {
      const m = /^(.*?)\s*\(([^)]+)\)\s*$/.exec(part.trim());
      const text = (m ? m[1] : part).trim();
      const label = m ? m[2].trim() : null;
      return { text, language: label ? CODE_BY_NAME[label] ?? null : null, label };
    })
    .filter((l) => l.text && !(l.label === null && l.text.toLowerCase() === dishName.toLowerCase()));
}

const synonyms = Object.entries(ALIASES).flatMap(([ingredient, list]) =>
  list.map(([term, language, kind]) => ({ ingredient, term, normalized: normalizeText(term), kind, language })),
);

const dishes = DISHES.map((d) => {
  const localNames = parseLocal(d.local, d.name);
  for (const lang of LANGUAGES) {
    const local = lang.dishes[d.name];
    const code = LANGUAGE_CODES[lang.id];
    if (!local || localNames.some((l) => l.language === code && l.text === local)) continue;
    // Same text already recorded with a region qualifier (e.g. "Bofrot (Ghana)"): attach the language.
    const regional = localNames.find((l) => l.language === null && l.text === local);
    if (regional) regional.language = code;
    else localNames.push({ text: local, language: code, label: lang.name });
  }
  return {
    slug: slugify(d.name),
    name: d.name,
    description: d.description,
    originLabel: d.region,
    localNames,
    ingredients: dishLinks.get(d.name),
    // The prototype's "Watch for" list, verbatim.
    hiddenIngredients: d.hidden.map((name) => ({ name, ingredient: null, note: "", source: "original_listing" })),
    // The prototype's dish-card allergens, verbatim (an empty list is an explicit "no major allergens").
    declaredAllergens: d.allergens.map((a) => ({ allergen: allergenSlug(a), level: "contains", source: "original_listing", note: "" })),
    allergenDeclarationRecorded: true,
    originalRecord: { source: "Lovable prototype, src/data/dishes.ts", name: d.name, local: d.local, region: d.region, description: d.description, allergens: d.allergens, hidden: d.hidden },
  };
});

// ── Languages, phrases, translations ───────────────────────────────────────────
const languages = [
  { code: "en", name: "English", nativeName: "English", family: "Indo-European · Germanic", regions: "Pan-African lingua franca", dialects: [], script: "Latn", flags: { hub: false, aiAnswers: true }, aiPromptHint: "", order: 0, verified: true },
  ...LANGUAGES.map((l, i) => {
    const code = LANGUAGE_CODES[l.id];
    return {
      code,
      name: l.name,
      nativeName: l.native,
      family: l.family,
      regions: l.regions,
      dialects: l.dialects,
      script: code === "am" ? "Ethi" : "Latn",
      flags: { hub: true, aiAnswers: LEGACY_AI_LANGUAGES.includes(code) },
      aiPromptHint: AI_PROMPT_HINTS[code] ?? "",
      order: i + 1,
      verified: l.verified,
    };
  }),
];

const phrases = Object.entries(PHRASE_KEYS).map(([key, english], order) => ({ key, english, category: PHRASE_CATEGORY[key], order }));

const translations = LANGUAGES.flatMap((l) =>
  Object.entries(l.phrases).map(([key, text]) => {
    const home = PHRASES.find((p) => p.text === text);
    return {
      entityType: "phrase",
      key,
      language: LANGUAGE_CODES[l.id],
      text,
      backTranslation: home && home.en !== PHRASE_KEYS[key] ? home.en : "",
      status: l.verified ? "verified" : "community",
    };
  }),
);

// ── Write seed files ───────────────────────────────────────────────────────────
const out = path.join(root, "server/seed/data");
await mkdir(out, { recursive: true });
const ingredientList = [...ingredients.values()];
const files = { allergens, ingredients: ingredientList, synonyms, dishes, languages, phrases, translations };
for (const [name, data] of Object.entries(files)) {
  await writeFile(path.join(out, `${name}.json`), `${JSON.stringify(data, null, 2)}\n`);
}

// ── Migration report ───────────────────────────────────────────────────────────
const bySlug = new Map(ingredientList.map((i) => [i.slug, i]));
const nameOf = Object.fromEntries(allergens.map((a) => [a.slug, a.name]));
const rows = dishes.map((d) => {
  const { summary, review } = computeDishAllergens(d, [], bySlug, new Map(Object.entries(nameOf)));
  const declared = d.declaredAllergens.map((x) => nameOf[x.allergen]);
  const contains = summary.filter((s) => s.level === "contains").map((s) => nameOf[s.allergen]);
  const may = summary.filter((s) => s.level === "may_contain").map((s) => nameOf[s.allergen]);
  const pick = (issue) => review.filter((r) => r.issue === issue).map((r) => nameOf[r.allergen]);
  return { d, declared, contains, may, added: pick("not_declared"), unexplained: pick("not_explained_by_ingredients"), level: pick("level_differs") };
});
const missingPhrases = LANGUAGES.flatMap((l) => Object.keys(PHRASE_KEYS).filter((k) => !l.phrases[k]).map((k) => `${l.name}: \`${k}\``));

const report = `# Legacy data migration report

Generated by \`server/scripts/extract-legacy-data.js\` from \`legacy/src/data/*.ts\`. **Every item below needs editorial review**; every seeded record starts as \`unverified\` or \`needs_review\`.

## Counts

| Dataset | Prototype | Seeded |
|---|---|---|
| Allergens | ${ALLERGENS.length} | ${allergens.length} |
| Dishes | ${DISHES.length} | ${dishes.length} |
| Ingredient rows → distinct ingredients | ${Object.values(INGREDIENTS).flat().length} rows | ${ingredientList.length} ingredients |
| Languages | ${LANGUAGES.length} (+ English implied) | ${languages.length} |
| Phrase templates | ${Object.keys(PHRASE_KEYS).length} | ${phrases.length} |
| Phrase translations | ${translations.length} | ${translations.length} |
| Local dish names | ${DISHES.length} \`local\` strings + ${LANGUAGES.reduce((n, l) => n + Object.keys(l.dishes).length, 0)} hub names | ${dishes.reduce((n, d) => n + d.localNames.length, 0)} (deduplicated) |

## Rules applied

1. **The prototype's dish-card allergens are preserved unchanged** as \`declaredAllergens\` (source \`original_listing\`), and the whole original record is kept verbatim in \`originalRecord\`. Nothing is removed.
2. The published allergen summary is the **union** of the declared allergens and what the ingredient data implies; the stronger level wins. Where they disagree the dish is flagged \`needs_review\` with an \`allergenReview\` entry for an expert. An ingredient allergen is **contains** when an always-listed ingredient contains it; otherwise **may contain**. Ingredients marked "(some recipes / homes / vendors)" are \`sometimes\`. Seasoning cubes link to Soy/Wheat as **may contain** (brand-dependent) and carry a label warning.
3. Ingredient names without a "some …" qualifier are treated as always present. This is deliberately conservative: e.g. "Vegetable or groundnut oil for frying" makes Chin Chin **contain** Peanut, and "Wheat or barley blended in" makes Injera **contain** Wheat. Editors should downgrade where appropriate.
4. "Maggi / seasoning cubes" and "Seasoning cubes" were merged; "Ground crayfish (some homes)" merged with "Ground crayfish".
5. The 9 prototype allergens are kept unchanged (the shellfish → crustacean/mollusc split awaits approval).
6. Wolof and Zulu are kept in the hub with AI answers off (the prototype's checker never offered them).
7. All translations are \`community\` status (none were verified in the prototype). Home-page back-translations (e.g. Igbo "My body does not accept groundnut") were kept as \`backTranslation\`.

## Dish allergens: original listing vs ingredient data (before Phase 4 expansion)

"Published" is the union shown to readers. The last three columns are the items flagged for expert review.

| Dish | Original card (kept) | Published: contains | Published: may contain | Implied by ingredients, not on card | On card, not explained by ingredients | Level differs |
|---|---|---|---|---|---|---|
${rows.map((r) => `| ${r.d.name} | ${r.declared.join(", ") || "none listed"} | ${r.contains.join(", ") || "—"} | ${r.may.join(", ") || "—"} | ${r.added.join(", ") || "—"} | ${r.unexplained.join(", ") || "—"} | ${r.level.join(", ") || "—"} |`).join("\n")}

## Items needing native-speaker or domain review

- Sesame note says "Benniseed (ìṣù / ridi)": in Yoruba *ìṣu* usually means **yam**.
- Amharic \`noCrayfish\` phrase appears to mention only fish.
- Missing phrase translations: ${missingPhrases.join(", ") || "none"}.
- Ingredient synonyms added for search and AI matching (seeded as \`needs_review\`): ${synonyms.map((x) => `${x.term}${x.language ? ` (${x.language})` : ""}`).join(", ")}.
- Local names qualified by a region or by a language outside the hub: ${dishes.flatMap((d) => d.localNames.filter((l) => l.label && !CODE_BY_NAME[l.label] && !LANGUAGES.some((x) => x.name === l.label)).map((l) => `${l.text} (${l.label})`)).join(", ")}.
`;
await writeFile(path.join(root, "docs/migration-report.md"), report);
console.log(`Wrote ${Object.keys(files).length} seed files to server/seed/data and docs/migration-report.md`);
console.log(Object.fromEntries(Object.entries(files).map(([k, v]) => [k, v.length])));
