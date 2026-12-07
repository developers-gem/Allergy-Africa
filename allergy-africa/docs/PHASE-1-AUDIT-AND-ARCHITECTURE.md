# Allergy Africa — Phase 1 Technical Audit & Target Architecture

| | |
|---|---|
| Status | **Awaiting approval.** No implementation has started. |
| Date | 2026-12-04 |
| Source audited | Uploaded Lovable export `african-plate-allergy-guide.zip` (122 files) |
| Integrity | Extracted source verified **byte-identical** to the upload after the audit (`diff -r` clean). Nothing in the existing application was modified or deleted. |
| Secrets | No secret values appear in this report. Environment variables are listed **by name only**. |

---

## Contents

1. [Current architecture documentation](#1-current-architecture-documentation)
2. [Feature inventory](#2-feature-inventory)
3. [Reusable code inventory](#3-reusable-code-inventory)
4. [Incomplete functionality and defects report](#4-incomplete-functionality-and-defects-report)
5. [Legacy dependencies report](#5-legacy-dependencies-report)
6. [Code that cannot be migrated directly](#6-code-that-cannot-be-migrated-directly)
7. [Target React + Express + MongoDB architecture](#7-target-react--express--mongodb-architecture)
8. [MongoDB collection design](#8-mongodb-collection-design)
9. [REST API endpoint plan](#9-rest-api-endpoint-plan)
10. [Authentication and permission design](#10-authentication-and-permission-design)
11. [AI Gateway integration design](#11-ai-gateway-integration-design)
12. [Migration strategy and prioritized implementation roadmap](#12-migration-strategy-and-prioritized-implementation-roadmap)
13. [Decisions required](#13-decisions-required)

---

## 1. Current architecture documentation

### 1.1 System overview

```
Browser ──SSR HTML + hydration──► TanStack Start app (Cloudflare Worker via nitro)
   │                                 ├── createServerFn analyzeDish ──► Lovable AI Gateway (openai/gpt-6-astra)
   │                                 └── createServerFn suggestAnswer ─► Lovable AI Gateway
   │
   ├── supabase-js (anon/publishable key, user JWT in localStorage) ──► Supabase Postgres (RLS)
   │        tables: vendors, vendor_dishes, questions, answers
   │
   └── @lovable.dev/cloud-auth-js OAuth popup (Google / Lovable) ──► Supabase Auth session
```

- **Static content** (dishes, ingredients, allergens, phrases, languages) is compiled into the JS bundle from `src/data/*.ts`. There is **no CMS and no database storage** for it.
- **Dynamic content** (vendors, Q&A) is read and written **directly from the browser** to Supabase. Authorization relies entirely on Postgres row-level security (RLS).
- **AI** runs in two server functions. They are **not authenticated**: `requireSupabaseAuth` exists but is never applied (it is only mentioned in a comment in `src/start.ts`).

### 1.2 Technology stack

| Concern | Implementation | Version (package.json) |
|---|---|---|
| Language | TypeScript, strict mode (`exactOptionalPropertyTypes`, `noUncheckedIndexedAccess`) | TS 5.8 |
| UI | React | 19.2 |
| Meta-framework | TanStack Start (SSR, server functions) | 1.168.60 |
| Router | TanStack Router, file-based, generated `routeTree.gen.ts` | 1.170.41 |
| Server state | TanStack Query | 5.x |
| Styling | Tailwind CSS v4 (CSS-first config in `styles.css`), `tw-animate-css`, shadcn/ui "new-york" | 4.2 |
| Build | Vite 8 via `@lovable.dev/vite-tanstack-config` (wraps all plugins) and nitro (Cloudflare target) | Vite 8.1.5 |
| DB / Auth | Supabase (Lovable Cloud), Drizzle used only for migration files | supabase-js 2.119 |
| AI | `@lovable.dev/ai-gateway` (OpenAI Responses-style API) | 0.1.11 |
| Tests | Vitest 4 + jsdom + Testing Library | — |
| Lint/format | ESLint 9 (typescript-eslint, react-hooks, react-refresh, prettier) + Prettier (100 cols, double quotes) | — |
| Package manager | Bun (`bun.lock`, `bunfig.toml` with a 24-hour minimum package-age guard) | — |

### 1.3 Route inventory

| Route | File | Lines | Data sources | Auth needed | Components defined |
|---|---|---|---|---|---|
| `__root` | `src/routes/__root.tsx` | 131 | — | — | `NotFoundComponent`, `ErrorComponent`, `RootShell`, `RootComponent` |
| `/` | `src/routes/index.tsx` | 137 | `data/dishes.ts` (static) + AI server fn | No | `Index` (renders `AllergenChecker`) |
| `/languages` | `src/routes/languages.tsx` | 112 | `data/languages.ts` (static) | No | `LanguagesPage` |
| `/vendors` | `src/routes/vendors.tsx` | 207 | Supabase `vendors` + `vendor_dishes` | Writes only | `VendorsPage`, `VendorForm` |
| `/community` | `src/routes/community.tsx` | 205 | Supabase `questions` + `answers`, AI server fn | Writes only | `CommunityPage`, `AskForm`, `QuestionCard` |

There are no detail routes: there is no `/dishes/:id`, `/vendors/:id` or `/community/:id`, so individual items cannot be linked or shared. There are no account, dashboard or admin routes.

### 1.4 Component inventory

**Application components (all of them)**

| Component | File | Responsibility | Notes |
|---|---|---|---|
| `Index` | routes/index.tsx | Hero, dish search, "I avoid" filter, dish cards with ingredient accordion, allergen grid, phrase grid, footer | Monolithic page. Search is client-side `useMemo` over static data. |
| `AllergenChecker` | components/AllergenChecker.tsx | Textarea (max 4,000 chars), answer-language radio group, 3 example chips, submit, result rendering | Result is not persisted. Language list is hard-coded separately from the language hub. |
| `LanguagesPage` | routes/languages.tsx | Language search (name/native/region/dialect), language list, dialect chips, phrase cards (tap to copy), dish-name chips, unverified warning | Data-driven, which is a good pattern. |
| `VendorsPage` | routes/vendors.tsx | Vendor list with search, kind filter, avoid filter, owner delete, sign-in / sign-out | Loads all vendors and all dishes in one query. |
| `VendorForm` | routes/vendors.tsx | Create vendor plus N dishes with allergen toggles | Two non-transactional inserts: the vendor can be saved while its dishes fail. |
| `CommunityPage` | routes/community.tsx | Question list, search, language filter, sign-in | Loads all questions and all answers. |
| `AskForm` | routes/community.tsx | Post a question with an answer language | |
| `QuestionCard` | routes/community.tsx | Show question and answers, post answer, delete own content, request an AI answer | AI answer is shown but never saved. |
| `useUser` / `SignIn` | components/auth.tsx | Supabase session hook; Google and Lovable OAuth buttons | |
| `NotFoundComponent`, `ErrorComponent` | routes/__root.tsx | 404 and error boundary UI | `ErrorComponent` reports to Lovable telemetry. |
| `useIsMobile` | hooks/use-mobile.tsx | `matchMedia` breakpoint hook | Used only by the unused `sidebar.tsx`. |

**shadcn/ui library (`src/components/ui/`, 46 files, 4,361 lines).** **None are imported by any route or app component.** The pages style raw HTML elements with Tailwind classes directly.

accordion, alert, alert-dialog, aspect-ratio, avatar, badge, breadcrumb, button, calendar, card, carousel, chart (recharts), checkbox, collapsible, command (cmdk), context-menu, dialog, drawer (vaul), dropdown-menu, form (react-hook-form), hover-card, input, input-otp, label, menubar, navigation-menu, pagination, popover, progress, radio-group, resizable, scroll-area, select, separator, sheet, sidebar, skeleton, slider, sonner, switch, table, tabs, textarea, toggle, toggle-group, tooltip.

### 1.5 UI and design system

| Element | Current definition |
|---|---|
| Display font | **Fraunces** (opsz 9–144, weights 500/700), loaded from Google Fonts at runtime |
| Body font | **Manrope** 400/600 |
| Background | `oklch(0.97 0.015 80)`, warm cream |
| Foreground | `oklch(0.22 0.03 45)`, dark brown |
| Primary | `oklch(0.55 0.15 40)`, terracotta |
| Secondary | `oklch(0.42 0.08 150)`, forest green |
| Accent | `oklch(0.88 0.06 85)`, sand |
| Muted | `oklch(0.93 0.025 75)` |
| Destructive | `oklch(0.52 0.2 25)` |
| Radius | `0.625rem` base; cards `rounded-2xl`, chips and buttons `rounded-full` |
| Signature motif | `.pattern-band`: terracotta header with crossed diagonal hairlines (repeating linear gradients) |
| Layout | `max-w-6xl` centred container, generous padding, section bands alternating background / secondary / muted |
| Dark mode | `.dark` tokens are **unbranded shadcn slate defaults**, and no toggle exists. Light-mode `--card-foreground` and `--popover-foreground` also use slate values. |
| Icons | None used in app code (lucide-react is used only in the unused ui library) |

Brand voice and copy to keep:
- Hero: *"Know what's in the pot before it's on your plate."*
- Section names: "Check a dish", "Ask about any dish", "Where allergens hide", "Say it at the buka".
- Disclaimers: "Educational only — recipes vary by cook… Not medical advice."

### 1.6 AI integration (current)

| Aspect | `analyzeDish` (`src/lib/analyze.functions.ts`) | `suggestAnswer` (`src/lib/qa.functions.ts`) |
|---|---|---|
| Transport | TanStack `createServerFn` POST (CSRF middleware applied) | Same |
| Auth | **None** | **None** |
| Model | `openai/gpt-6-astra` (hard-coded) | Same |
| Input validation | 3–4,000 chars; language must be in 7-item list, otherwise English | Title ≥ 5 chars (truncated at 200), body truncated at 2,000, language string stripped of non-letters |
| Output | Strict JSON schema: `summary`, `allergens[{name, likelihood: high\|possible, reason}]`, `ingredients[{term, meaning, allergenNote}]`, `askVendor[]` | Free text, 80–180 words |
| Multilingual | Prompt instructs to write all values in the target language (Ge'ez for Amharic), allergen name as "local (English)" | Whole answer in the question's language |
| Grounding | **None.** The curated dish and ingredient data is not passed to the model. | None |
| Errors | Maps `RateLimitError`, `PaymentRequiredError`, `GatewayError` to friendly messages; `JSON.parse` failure gives a generic message | Same mapping |
| Persistence / logging | None (only `console.error`) | None |
| Timeouts, retries, caching | None | None |

### 1.7 Datasets

**Allergens** (`ALLERGENS`, 9 entries): Peanut, Tree nut, Fish, Shellfish, Egg, Milk, Wheat, Soy, Sesame. Each has one "where it hides" note.

**Dishes** (`DISHES`, 16 entries). Fields: `name`, `local` (a free-text string, sometimes several languages: "Bofrot (Ghana), Mandazi (East Africa)"), `region`, `description`, `allergens[]`, `hidden[]`.
- Coverage: Nigeria 8, Ghana 1 (+ shared), Senegal/Mali 2, Ethiopia 1, East Africa 3, South Africa 1, pan-African 1.

**Ingredients** (`INGREDIENTS`, keyed by English dish name): 16 lists, **95 rows, 83 distinct names**. Each row has `name`, optional `allergens[]` and optional `note`. The same ingredient is repeated per dish: "Seasoning cubes" appears 7 times, plus "Maggi / seasoning cubes" once.

**Home phrases** (`PHRASES`, 6). These duplicate the hub's `peanut` phrase with slightly different English glosses.

**Languages** (`LANGUAGES`, 8): Yoruba, Hausa, Igbo, Swahili, Twi (Akan), Amharic, **Wolof**, **Zulu**. Each has `family`, `regions`, `dialects[]`, `phrases` (4 keys), `dishes` (English name → local name) and `verified` (false for all).

| Language | Phrases (of 4) | Dish names | Dialects |
|---|---|---|---|
| Yoruba | 4 | 4 | 6 |
| Hausa | 4 | 4 | 5 |
| Igbo | 4 | 3 | 6 |
| Swahili | 4 | 3 | 4 |
| Twi | 4 | 2 | 3 |
| Amharic | 4 | 1 | 4 |
| Wolof | 3 (no `noCrayfish`) | 2 | 4 |
| Zulu | 3 (no `noCrayfish`) | 1 | 3 |

**English is not a language entry.** It is implied by `PHRASE_KEYS` and is added to option lists in code.

### 1.8 Vendor functionality (current)

- Table `vendors`: `id`, `owner_id` (defaults to `auth.uid()`, **no foreign key**), `name` (2–120), `kind` (`restaurant|market|cook`), `city`, `country`, `contact`, `description`, `created_at`.
- Table `vendor_dishes`: `id`, `vendor_id` (FK, cascade delete), `name`, `allergens text[]` (**no constraint on values**), `notes`, `created_at`.
- RLS: anyone can read; the owner can insert, update and delete. Vendor dishes are writable by the vendor owner.
- UI: create and delete only. **There is no edit UI**, even though the update policy exists.

### 1.9 Community Q&A (current)

- Table `questions`: `id`, `owner_id`, `title` (5–200), `body` (≤ 2,000), `language` (free text 2–40, default 'English'), `created_at`.
- Table `answers`: `id`, `question_id` (FK, cascade), `owner_id`, `body` (2–3,000), `created_at`.
- RLS: public read; the owner writes, updates and deletes.
- UI: ask, answer, delete own content, request an AI answer. No edit, votes, accepted answers, reporting, moderation, author names (everyone shows as "Community member"), pagination or notifications.

### 1.10 Authentication (current)

- OAuth only: **Google** and **Lovable** via `@lovable.dev/cloud-auth-js`. The tokens are then given to `supabase.auth.setSession`.
- The session (access and refresh JWT) is stored in **`localStorage`** by supabase-js, so it is readable by any XSS. In Lovable preview iframes it is brokered to the editor over `postMessage` (`previewAuthStorage.ts`).
- There is no email/password, no profile table (no display name), no roles, no account deletion and no admin.
- A server-side auth middleware (`auth-middleware.ts`) exists but **no server function uses it**.

### 1.11 Database dependencies

| Item | Detail |
|---|---|
| Engine | Supabase Postgres 14.x (PostgREST) |
| Schema source | `drizzle/migrations/0000_create_vendor_directory.sql`, `0001_create_community_qa.sql` (raw SQL; `drizzle/schema.ts` is empty, "auto-generated") |
| Tables | `vendors`, `vendor_dishes`, `questions`, `answers` |
| Indexes | `vendor_dishes(vendor_id)`, `answers(question_id)`. **None for search or sort.** |
| Constraints | Length checks, `kind` enum check. `owner_id` columns have **no FK to `auth.users`**, so deleting a user leaves orphaned rows. |
| Security | RLS policies plus grants to `anon` / `authenticated` / `service_role` |
| Generated types | `src/integrations/supabase/types.ts` |
| Server admin client | `client.server.ts` (service role). **Defined but unused.** |

### 1.12 Environment variables (names only)

| Name | Where | Exposure | Used by |
|---|---|---|---|
| `VITE_SUPABASE_URL` | `.env` | **Browser bundle** | Supabase client |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | `.env` | **Browser bundle** (publishable by design) | Supabase client |
| `VITE_SUPABASE_PROJECT_ID` | `.env` | Browser | Not referenced in code |
| `SUPABASE_URL` | `.env` | Server | SSR client, auth middleware |
| `SUPABASE_PUBLISHABLE_KEY` | `.env` | Server | SSR client, auth middleware |
| `SUPABASE_PROJECT_ID` | `.env` | Server | Not referenced in code |
| `SUPABASE_SERVICE_ROLE_KEY` | Lovable-managed secret (not in `.env`) | Server | Unused admin client |
| `LOVABLE_API_KEY` | Lovable-managed secret (implied by the AI gateway package) | Server | AI gateway |
| `LOVABLE_CRON_SECRET`, `LOVABLE_CRON_SECRET_PREVIOUS` | Lovable-managed | Server | `cron-auth.ts`, **unused** |
| `LOVABLE_DB_MIGRATION_URL` | Lovable-managed | Build tooling | `drizzle.config.ts` |

Findings:
- `.env` is **committed in the export and not listed in `.gitignore`**. Its values are publishable-class keys, which is low risk. Once Supabase is retired they become irrelevant. The new repo must git-ignore `.env*` and commit only `.env.example` files.
- The Supabase project identifier also appears in `supabase/config.toml`.

### 1.13 Tests and build configuration

| Item | Finding |
|---|---|
| Tests | **1 test** (`src/test/app-routing.test.tsx`): asserts `/` matches a route. No component, data, AI, auth or DB tests. |
| Test setup | `src/test/setup.ts`: jest-dom matchers, `scrollTo` and `matchMedia` stubs (reusable) |
| Vitest | jsdom, globals, `@` alias, includes `src/**/*.{test,spec}.{ts,tsx}` |
| ESLint | Flat config built on typescript-eslint; must be rewritten for JS |
| Prettier | 100 cols, semicolons, double quotes, trailing commas (reusable as-is) |
| Vite | Entirely delegated to `@lovable.dev/vite-tanstack-config`; nitro → Cloudflare Workers; SSR entry `src/server.ts` |
| tsconfig | Strict; `@/*` path alias |
| Package manager | Bun. **`npm install` fails** on this project (`Cannot read properties of null (reading 'edgesOut')`, caused by the Bun-oriented `overrides` entry). The baseline test could therefore not be executed with npm. |
| CI | None |
| Supply chain | `bunfig.toml` enforces a 24-hour minimum package age, a good policy to keep (see §7.6) |

---

## 2. Feature inventory

Status key: **Working** = functional in the prototype. **Partial** = present but missing important behaviour. **Missing** = required by the brief and absent.

| # | Module (brief) | Status | What exists | Gap to production |
|---|---|---|---|---|
| 1 | Public website | Working | Home, languages, vendors, community; SEO meta per route; 404/error pages | No shared layout; **no mobile nav on home**; no about, contact, privacy or terms pages |
| 2 | African dish directory | Partial | 16 static dishes, search, avoid filter | No detail pages, pagination, region filter or CMS; allergen badges inconsistent (§4.1) |
| 3 | Ingredient database | Partial | Per-dish ingredient lists with notes | Not a database: duplicated per dish, no aliases, no own pages |
| 4 | Allergen database | Partial | 9 allergens with one note each | No hierarchy (shellfish), no cross-reactivity, no local names |
| 5 | AI allergen checker | Partial | Structured output, 7 languages | No certainty levels, cross-contamination, unknowns, grounding, history, limits or auth |
| 6 | Personal allergy profiles | **Missing** | "I avoid" toggles (session-only, not saved) | Everything |
| 7 | Multilingual language hub | Working | 8 languages, phrases, dish names, dialects, copy | Static; no verification workflow; 2 missing phrases; English is not a first-class language |
| 8 | Vendor directory | Partial | List, create, delete, filters | No edit, verification, location, images, pagination or vendor role |
| 9 | Community Q&A | Partial | Ask, answer, delete, AI suggestion | No edit, author identity, votes, moderation, reporting or pagination |
| 10 | Registered user dashboard | **Missing** | — | Everything |
| 11 | Vendor dashboard | **Missing** | — | Everything |
| 12 | Admin dashboard | **Missing** | — | Everything |
| 13 | Content management system | **Missing** | — | Everything |
| 14 | Analytics and reporting | **Missing** | North-star metric defined in `.lovable/north-star.md` only | Everything |
| 15 | Notification system | **Missing** | — | Everything |
| 16 | Feedback and reporting | **Missing** | — | Everything |
| — | Authentication | Partial | Google / Lovable OAuth | No email/password, JWT rotation, roles, verification or reset |
| — | Roles (7 required) | **Missing** | Owner-only RLS | Everything |
| — | API documentation | **Missing** | — | Everything |
| — | Automated testing | Minimal | 1 routing test | Everything |

---

## 3. Reusable code inventory

| Asset | Reuse mode | Target location | Effort |
|---|---|---|---|
| `styles.css` tokens, fonts, `.pattern-band`, Tailwind v4 setup | **Copy as-is** (CSS is not TypeScript) | `client/src/styles.css` | XS |
| `lib/utils.ts` `cn()` | Convert to JS (remove types) | `client/src/lib/utils.js` | XS |
| shadcn/ui primitives | **Convert selected ones to JSX** (strip types, keep Radix): button, input, label, textarea, select, dialog, alert-dialog, dropdown-menu, tabs, table, badge, card, skeleton, sonner, tooltip, pagination, sheet (mobile nav), switch, checkbox, separator, avatar, popover, form (react-hook-form), sidebar plus `use-mobile` (admin), chart (analytics) | `client/src/components/ui/` | S–M |
| Page markup and Tailwind classes (all 4 routes, `AllergenChecker`) | **Port to JSX**, split into components, replace data access | `client/src/features/*` | M |
| Interaction patterns: avoid-filter highlighting, tap-to-copy with "Copied ✓", example chips, language radio, `<details>` ingredient accordion | Reuse as components: `AllergenFilter`, `CopyButton`, `ExampleChips`, `LanguagePicker`, `IngredientList` | `client/src/components/common/` | S |
| 404 and error components | Port to React Router `errorElement` / catch-all | `client/src/components/layout/` | XS |
| `src/data/dishes.ts`, `src/data/languages.ts` | **Data migration**: extract by script, normalize, seed MongoDB | `server/seed/*.json` + `scripts/seed.js` | M |
| AI system prompts (domain knowledge, multilingual and Ge'ez instructions) | **Reuse text**, version it, extend for schema v2 | `server/src/lib/ai/prompts/` | S |
| AI error mapping (rate limit / credits / gateway) | Reuse the concept as typed error codes | `server/src/lib/ai/errors.js` | XS |
| SQL constraints (length limits, vendor kinds) | Reuse as Mongoose and zod validation rules | model and validation files | XS |
| RLS ownership rules | Re-implement as service-layer ownership checks plus RBAC | `server/src/middleware/authorize.js` | S |
| SEO `head()` meta per route | Port to `react-helmet-async` | each page | XS |
| `test/setup.ts` | Convert to JS | `client/src/test/setup.js` | XS |
| `.prettierrc`, `.prettierignore` | Copy | repo root | XS |
| `robots.txt`, `favicon.ico` | Copy | `client/public/` | XS |
| North-star metric | Implement as the primary analytics KPI | analytics module | S |
| Bun 24-hour package-age policy | Keep the policy (Renovate `minimumReleaseAge` / `npm ci` with a lockfile) | repo config | XS |

---

## 4. Incomplete functionality and defects report

Severity: **Critical** (user-safety or security), **High**, **Medium**, **Low**.

### 4.1 Safety and content

| # | Severity | Finding | Evidence | Resolution |
|---|---|---|---|---|
| S1 | **Critical** | On 14 of 16 dishes, the allergen badges leave out allergens that the dish's own ingredient list contains (table below) | `DISHES[].allergens` vs `INGREDIENTS[]` (computed) | Compute the dish allergen summary from its ingredients (§8.2); have an editor review |
| S2 | **Critical** | Nyama Choma shows **"No major allergens typical"**, but its ingredient list contains Soy and Milk | `index.tsx` badge; `dishes.ts` | Remove any "none / safe" phrasing; always show "no allergens recorded — ask the cook" |
| S3 | High | The AI checker cannot express confirmed / possible / uncertain / unknown, and has no cross-contamination section | `analyze.functions.ts` schema | Schema v2 (§11) |
| S4 | High | The AI can introduce ingredients the user never mentioned without labelling them as assumptions | Prompt asks for "hidden ones typical of regional recipes" | `origin: stated_by_user / typical_in_recipe` field, enforced by the UI |
| S5 | High | The AI is not grounded on the curated data, so the checker and the directory can contradict each other | No data passed to the model | Grounding step (§11.2) |
| S6 | High | "Shellfish" merges crustaceans (crayfish) and molluscs (periwinkle, yeet), which are clinically distinct allergies | `ALLERGENS`, `INGREDIENTS` | Allergen hierarchy: shellfish → crustacean, mollusc |
| S7 | Medium | "Wheat" does not cover other gluten cereals (barley in injera blends) | `INGREDIENTS["Injera with Wat"]` | Add a gluten-cereals group (needs domain review) |
| S8 | Medium | The Amharic `noCrayfish` phrase appears to say only "please don't add fish" (no crayfish) | `languages.ts` | Native-speaker review; translation status workflow |
| S9 | Medium | The sesame note says "Benniseed (ìṣù / ridi)". In Yoruba, *ìṣu* usually means **yam** | `ALLERGENS` | Native-speaker review |
| S10 | Medium | Wolof and Zulu lack the `noCrayfish` phrase; all translations are unverified | `languages.ts` | Translation coverage report in admin |
| S11 | Low | The "Tree nut" note is confusing (it is mostly about tiger nut not being a nut) | `ALLERGENS` | Editorial rewrite |
| S12 | Low | `Dish.local` mixes several languages and regions in one free-text string | `DISHES` | Parse into `localNames[{text, language}]` with review |

**S1 detail:** allergens present in a dish's ingredients but missing from its card.

| Dish | Missing on card | Dish | Missing on card |
|---|---|---|---|
| Groundnut Soup | Soy, Wheat | Thieboudienne | Shellfish, Soy, Wheat |
| Egusi Soup | Soy, Wheat | Injera with Wat | Wheat, Egg |
| Suya | Soy, Wheat | Chapati | Milk |
| Moi Moi | Soy, Wheat | Ogbono Soup | Soy, Wheat |
| Chin Chin | Peanut | Benniseed Soup | Shellfish |
| Puff-Puff | Egg, Milk, Peanut | Meat Pie | Soy |
| Mafé | Fish, Soy, Wheat | Nyama Choma with Kachumbari | Soy, Milk |

### 4.2 Security

| # | Severity | Finding | Resolution |
|---|---|---|---|
| X1 | **Critical** | AI endpoints are unauthenticated, with no app-level rate limit, so costs can be abused | Per-IP and per-user limits, caching, usage logging (§11) |
| X2 | High | All vendor and Q&A writes go from the browser to the database. Validation exists only as SQL length checks; allergen values are unconstrained | Server-side validation through the API |
| X3 | High | No moderation, reporting or verification. Anyone signed in can list any business under any name | Verification workflow, reports, moderator role |
| X4 | High | Session tokens are stored in `localStorage`, so XSS can steal them | Access token in memory; refresh token in an httpOnly cookie (§10) |
| X5 | Medium | `.env` is committed and not git-ignored | Ignore `.env*`; commit `.env.example` only |
| X6 | Medium | `suggestAnswer` accepts any language string (only character-stripped) | Validate against the active languages list |
| X7 | Low | `owner_id` has no FK, so deleted users leave orphaned content | Account-deletion flow that anonymizes or removes content |

### 4.3 Functional gaps and bugs

| # | Severity | Finding |
|---|---|---|
| F1 | High | `VendorForm` makes two separate inserts. If the dishes fail, the vendor exists without dishes ("Vendor saved, but dishes failed") and there is no edit UI to fix it. |
| F2 | High | Deletes ignore errors (`remove()`, `del()` never check `error`); failed deletes look successful until refresh. |
| F3 | Medium | No pagination: vendors plus all dishes and questions plus all answers load in one request. |
| F4 | Medium | No edit for vendors, dishes, questions or answers (RLS allows it, but there is no UI). |
| F5 | Medium | AI answer suggestions are discarded (not saved, not attributable). |
| F6 | Medium | Two different language lists: the checker has 7 hard-coded, the hub has 8, and Q&A uses hub languages plus English. |
| F7 | Low | No detail routes, so content can't be shared or deep-linked. |
| F8 | Low | `"I avoid"` selections are not remembered between pages or visits. |

### 4.4 UX and accessibility

| # | Severity | Finding |
|---|---|---|
| A1 | High | **Home page navigation is `hidden sm:flex`, so mobile users have no navigation on the main page.** |
| A2 | High | Only 5 accessibility attributes (`aria-*`, `<label>` or `role`) across all pages. Inputs rely on placeholders only; toggle chips lack `aria-pressed`. |
| A3 | Medium | The custom radio group (`role="radio"`) has no arrow-key navigation or roving tabindex. |
| A4 | Medium | Translated text lacks a `lang` attribute, so screen readers mispronounce Yoruba and Amharic. |
| A5 | Medium | `window.confirm` is used for destructive actions. |
| A6 | Low | Header and nav are duplicated in each route (4 copies), with inconsistent link sets. |
| A7 | Low | The dark theme is unbranded; fonts are loaded from a third party at runtime. |

### 4.5 Engineering

| # | Severity | Finding |
|---|---|---|
| E1 | High | Only one test exists. |
| E2 | Medium | The project cannot be installed with npm (Bun-specific). |
| E3 | Low | Unused code: 46 ui components, `supabaseAdmin`, `cron-auth`, `requireSupabaseAuth`, and dependencies `zod`, `date-fns`, `@hookform/resolvers`. |

---

## 5. Legacy dependencies report

### 5.1 Packages

| Package | Used by | Disposition |
|---|---|---|
| `@tanstack/react-start` | SSR, server functions, CSRF middleware | **Remove.** Replaced by Express + Vite SPA |
| `@tanstack/react-router`, `@tanstack/router-plugin` | Routing, generated route tree | **Remove.** Replaced by React Router (mandated) |
| `@tanstack/react-query` | Vendors and Q&A fetching | **Keep (recommended)** alongside Axios for caching, retries and invalidation |
| `@supabase/supabase-js` | Auth and DB | **Remove** |
| `@lovable.dev/cloud-auth-js` | OAuth | **Remove** |
| `@lovable.dev/ai-gateway` | AI | **Remove.** Replaced by a gateway client (§11) |
| `@lovable.dev/vite-tanstack-config` | Entire Vite config | **Remove.** Explicit `vite.config.js` with `@vitejs/plugin-react` and `@tailwindcss/vite` |
| `nitro` | Worker build | **Remove** |
| `drizzle-kit`, `drizzle-orm`, `postgres` | Migration tooling | **Remove** |
| `typescript`, `typescript-eslint`, `@types/*` | TS toolchain | **Remove** (JavaScript mandated); JS ESLint config |
| `react`, `react-dom` | UI | **Keep** (19.x) |
| `tailwindcss`, `@tailwindcss/vite`, `tw-animate-css` | Styling | **Keep** |
| `clsx`, `tailwind-merge`, `class-variance-authority` | Class utilities | **Keep** |
| `@radix-ui/*`, `lucide-react`, `sonner` | ui primitives | **Keep the subset** used by converted components |
| `react-hook-form`, `zod`, `@hookform/resolvers` | Currently unused | **Keep and use**: zod schemas shared between client forms and server validation |
| `recharts` | Unused `chart.tsx` | **Keep** for admin analytics |
| `cmdk`, `vaul`, `embla-carousel-react`, `input-otp`, `react-day-picker`, `react-resizable-panels`, `date-fns` | Unused | **Drop.** Re-add only if a feature needs them |
| `vitest`, `jsdom`, `@testing-library/*` | Tests | **Keep** |
| `eslint`, `prettier` and plugins | Lint/format | **Keep** (JS config) |

### 5.2 Platform services

| Service | Replacement |
|---|---|
| Lovable Cloud / Supabase Postgres | MongoDB Atlas + Mongoose |
| Supabase Auth + Lovable OAuth broker | Express auth module (bcrypt, JWT, refresh rotation) |
| Postgres RLS | Express RBAC middleware plus service-layer ownership checks |
| Lovable AI Gateway + `LOVABLE_API_KEY` | Configurable AI gateway (§11.4) |
| Lovable error telemetry (`window.__lovableEvents`) | Server: pino logs. Client: error boundary posting to `/api/v1/feedback` (type `client_error`), optional Sentry. |
| Cloudflare Workers hosting | To be decided (§13) |
| Lovable preview auth broker | Not needed |

---

## 6. Code that cannot be migrated directly

These items depend on Lovable, Supabase, TanStack Start or TypeScript-only features. They have to be **rewritten**, not ported:

| File / code | Why it cannot be migrated directly | Replacement |
|---|---|---|
| `src/integrations/supabase/*` (client, server client, auth middleware, auth attacher, preview storage, cron auth, generated types) | Supabase SDK and RLS model; Lovable preview broker; target DB is MongoDB | Express API + Mongoose models; Axios client |
| `src/integrations/lovable/index.ts`, `components/auth.tsx` | Lovable OAuth broker; Supabase session | `AuthContext`, login/register pages, JWT flow |
| `src/lib/analyze.functions.ts`, `qa.functions.ts` | `createServerFn` (TanStack Start RPC) and `@lovable.dev/ai-gateway` SDK classes | Express `ai` module + gateway client. **Prompt text is reused.** |
| `useServerFn(...)` call sites (`AllergenChecker`, `QuestionCard`) | TanStack Start RPC hooks | Axios API calls via TanStack Query mutations |
| Every `supabase.from(...)` query in `vendors.tsx` and `community.tsx` | PostgREST query builder with embedded relations | REST endpoints with pagination |
| `src/routes/*` file-route definitions (`createFileRoute`, `head()`), `routeTree.gen.ts`, `router.tsx` | TanStack Router APIs and codegen | React Router route objects + `react-helmet-async` |
| `__root.tsx` `RootShell`, `HeadContent`, `Scripts` | SSR document shell | `index.html` + `App.jsx` |
| `src/server.ts`, `src/start.ts`, `lib/error-capture.ts`, `lib/error-page.ts` | h3 / nitro / Worker SSR error handling, CSRF middleware for server functions | Express centralized error handler; SPA error boundary |
| `lib/lovable-error-reporting.ts` | Lovable editor telemetry globals | Client error reporting to API |
| `drizzle/migrations/*.sql`, `drizzle.config.ts`, `supabase/config.toml` | Postgres DDL, grants and RLS | Mongoose schemas, indexes, RBAC. **Used as reference only, per the brief.** |
| `vite.config.ts` (Lovable preset), `tsconfig.json`, `eslint.config.js` (typescript-eslint) | Lovable preset; TS toolchain | New `vite.config.js`, `jsconfig.json` (aliases), JS ESLint config |
| `src/generated/ai-gateway/*`, `src/ai-gateway.types.ts` | Lovable gateway type augmentation | Not needed |
| TypeScript types throughout (`Allergen`, `Dish`, `Analysis`, …) | JS mandated | JSDoc where useful + zod schemas as the runtime contract |
| `src/test/app-routing.test.tsx` | Tests TanStack route tree | New React Router + feature tests |

Everything else (markup, Tailwind classes, design tokens, data content, prompt knowledge, UX patterns) **ports with mechanical changes**.

---

## 7. Target React + Express + MongoDB architecture

### 7.1 Repository layout

```
allergy-africa/                      npm workspaces monorepo
├── client/                          React 19 · Vite · JavaScript · Tailwind v4 · React Router · Axios
├── server/                          Node 22 LTS · Express 5 · Mongoose 8
├── packages/shared/                 zod schemas, enums (roles, allergen levels, statuses), constants
├── docs/                            this audit, ADRs, API guide, runbooks
├── legacy/                          read-only copy of the Lovable source until parity, then removed
├── .github/workflows/ci.yml         lint · test · build
├── .env.example files               (client/.env.example, server/.env.example)
└── package.json                     workspaces, root scripts (dev runs client + server concurrently)
```

### 7.2 Runtime view

```
Browser SPA ──HTTPS /api/v1──► Express API ──► MongoDB Atlas
  access JWT in memory          │  ├──► AI Gateway (server only; key never in client)
  refresh token: httpOnly       │  ├──► Cloudinary / S3 (server signs uploads)
  cookie                        │  ├──► Email provider (queued)
  └── signed direct upload ────────►  Cloudinary / S3
```

### 7.3 Backend modules (`server/src`)

```
app.js · server.js (bootstrap, graceful shutdown)
config/      env.js (zod-validated; refuses to boot when invalid), db.js, permissions.js
middleware/  requestId · httpLogger · security (helmet, cors) · sanitize · rateLimit
             authenticate · optionalAuth · authorize(permission) · validate(schema)
             notFound · errorHandler
lib/         ApiError · logger (pino, redaction) · paginate · slug · crypto (field encryption)
             ai/ (gateway, prompts/, schemas/, grounding, postprocess)
             email/ (adapter, templates/, queue) · storage/ (cloudinary | s3 adapters)
             audit · analytics
modules/     auth · users · profiles · allergens · ingredients · dishes · languages
             phrases · translations · i18n · ai · vendors · vendorDishes · vendorApplications
             questions · answers · votes · reports · feedback · notifications
             content · settings · analytics · audit · uploads · admin
  each:      *.model.js · *.validation.js · *.service.js · *.controller.js · *.routes.js · *.docs.js
jobs/        email queue worker · analytics daily rollup · cleanup (runs in-process, Mongo-backed)
scripts/     extract-legacy-data.js · seed.js · create-super-admin.js
tests/       unit/ · integration/ · fixtures/
```

### 7.4 Frontend structure (`client/src`)

```
main.jsx · App.jsx · router.jsx
api/          http.js (Axios: baseURL, bearer, single-flight refresh on 401, error normalization)
              endpoints per module
context/      AuthContext (user, permissions, login/logout/refresh) · PreferencesContext (avoid list, language)
components/   ui/ (converted shadcn) · layout/ (SiteHeader with mobile Sheet nav, Footer, PageHeader
              pattern-band, DashboardLayout, AdminLayout, ProtectedRoute, RequirePermission)
              common/ (AllergenChip, AllergenFilter, LanguagePicker, CopyButton, SearchInput,
              Pagination, EmptyState, ErrorState, LoadingState, ConfirmDialog, LangText)
features/     home · dishes · ingredients · allergens · checker · languages · vendors · community
              auth · dashboard · vendor-dashboard · admin/* · content
i18n/         i18next init, loads UI bundles from /api/v1/i18n/:code
```

**Route map**

| Area | Paths |
|---|---|
| Public | `/` · `/dishes` · `/dishes/:slug` · `/ingredients` · `/ingredients/:slug` · `/allergens` · `/allergens/:slug` · `/checker` · `/languages` · `/languages/:code` · `/vendors` · `/vendors/:slug` · `/community` · `/community/:id` · `/p/:slug` (CMS) |
| Auth | `/login` · `/register` · `/verify-email` · `/forgot-password` · `/reset-password` |
| User | `/dashboard` · `/dashboard/allergy-profile` · `/dashboard/history` · `/dashboard/questions` · `/dashboard/notifications` · `/dashboard/settings` |
| Vendor | `/vendor` · `/vendor/listings/new` · `/vendor/listings/:id` · `/vendor/listings/:id/dishes` · `/vendor/verification` |
| Admin | `/admin` · `/admin/users` · `/admin/dishes` · `/admin/ingredients` · `/admin/allergens` · `/admin/languages` · `/admin/translations` · `/admin/vendors` · `/admin/verification` · `/admin/community` · `/admin/reports` · `/admin/feedback` · `/admin/ai` · `/admin/content` · `/admin/analytics` · `/admin/audit` · `/admin/settings` |

Client guards exist only for UX. **Every permission is enforced by the API.**

**SEO trade-off:** a SPA loses SSR. Mitigation: `react-helmet-async` meta plus build-time prerendering of public dish, allergen, language and CMS pages (Phase 8).

### 7.5 Cross-cutting standards

- **Middleware order:** requestId → pino-http → helmet → cors (allowlist, credentials) → `express.json({ limit: '100kb' })` → cookie-parser → sanitize → hpp → global rate limit → routes → notFound → errorHandler.
  - Sanitize is a custom middleware that strips `$` and `.` keys; Express 5 makes `req.query` read-only, which breaks `express-mongo-sanitize`. Mongoose `sanitizeFilter` is also enabled.
- **Response envelope:** `{ data, meta }`; errors are `{ error: { code, message, details, requestId } }`.
- **Pagination, filtering and sorting** on every list: `page`, `limit` (≤ 100), `sort` (allowlisted), and resource filters.
- **Validation:** zod schemas from `packages/shared` validate `body`, `query` and `params` at the route. Mongoose schemas validate again at persistence.
- **Logging:** structured JSON; redacts `authorization`, cookies, `password*`, tokens and allergy-profile notes.
- **Accessibility:** WCAG 2.2 AA; labelled controls, `aria-pressed`, roving-tabindex radio groups, focus-trapped dialogs, `lang` on translated text, contrast check of the palette, reduced motion.
- **States:** every async view uses shared Loading / Empty / Error components with retry.

### 7.6 Tooling

- **ESLint** (JS, react, react-hooks, jsx-a11y), Prettier (existing config), Vitest everywhere, supertest, `mongodb-memory-server`, MSW, Playwright.
- **CI:** GitHub Actions running lint, unit tests, integration tests and build. Dependency updates go through Renovate with `minimumReleaseAge: 1 day` (carrying over the Bun policy), and installs use `npm ci` with the lockfile.

---

## 8. MongoDB collection design

Conventions:
- `timestamps: true` everywhere.
- Public resources have a unique `slug`.
- Editorial workflow `status`: `draft → in_review → published → archived`.
- User-generated content is soft-deleted (`deletedAt`).
- **Embed** data that is always read with its parent and bounded in size. **Reference** data that grows without bound or is shared.

### 8.1 Identity and profile

| Collection | Key fields | Indexes |
|---|---|---|
| **users** | `email` (lowercase), `passwordHash`, `displayName`, `role` (`user\|vendor\|content_editor\|moderator\|admin\|super_admin`), `status` (`pending\|active\|suspended\|deleted`), `emailVerifiedAt`, `preferredLanguage`, `avatar{url, publicId}`, `tokenVersion`, `failedLogins`, `lockUntil`, `lastLoginAt`, `notificationPrefs`, `consents[{type, version, at}]` | `email` unique; `role`; `status` |
| **refreshTokens** | `user`, `tokenHash`, `family`, `expiresAt`, `revokedAt`, `replacedBy`, `ip`, `userAgent` | `tokenHash` unique; `family`; TTL on `expiresAt` |
| **authTokens** | `user`, `type` (`verify_email\|reset_password\|claim_account`), `tokenHash`, `expiresAt`, `usedAt` | `tokenHash` unique; TTL |
| **allergyProfiles** | `user`, `allergens[{allergen, severity: mild\|moderate\|severe\|anaphylaxis}]`, `otherAvoid[]`, `notes` 🔒, `carriesEpinephrine`, `emergencyContact{name, phone}` 🔒, `consentAt` | `user` unique |

🔒 = field-level AES-256-GCM encryption. Allergy profiles are **health data**: they are owner-only, admins see only aggregate counts, and explicit consent is required (Nigeria NDPA 2023, Kenya DPA 2019, GDPR for diaspora users). Guests are represented by having no user record, not by a role value.

### 8.2 Food knowledge base

| Collection | Key fields | Indexes |
|---|---|---|
| **allergens** | `slug`, `name`, `parent` (ref, e.g. crustacean → shellfish), `group`, `description`, `whereItHides`, `hiddenSources[]`, `crossReactsWith[{allergen, note}]`, `isMajor`, `order`, `status` | `slug` unique; `parent` |
| **ingredients** | `slug`, `name`, `category`, `description`, `aliases[{text, normalized, language, dialect}]`, `allergens[{allergen, relation: contains\|may_contain\|derived_from\|cross_reactive, note}]`, `labelWarning`, `images[]`, `sources[{title, url}]`, `status`, `reviewedBy`, `reviewedAt` | `slug` unique; text(`name`, `aliases.text`); `aliases.normalized`; `allergens.allergen` |
| **dishes** | `slug`, `name`, `description`, `region`, `countries[]` (ISO-3166), `localNames[{text, language, dialect}]`, **embedded** `ingredients[{ingredient, prevalence: always\|common\|sometimes\|regional, note, displayName}]`, `watchFor[]`, **computed** `allergenSummary[{allergen, level: contains\|often\|sometimes, via[]}]`, `images[]`, `status`, `createdBy`, `reviewedBy`, `reviewedAt`, `publishedAt`, `version` | `slug` unique; text(`name`, `localNames.text`, `description`); `allergenSummary.allergen`; `countries`; `status` |

**The fix for S1:** `allergenSummary` is recomputed in the service layer whenever a dish **or any ingredient it uses** changes. Changing an ingredient triggers recomputation for the affected dishes. It can never be edited by hand.

### 8.3 Languages and translations

| Collection | Key fields | Indexes |
|---|---|---|
| **languages** | `code` (BCP-47: `en, yo, ha, ig, sw, tw, am, wo, zu`), `name`, `nativeName`, `script`, `direction`, `family`, `regions`, `dialects[{code, name}]`, `flags{hub, aiAnswers, uiLocale}`, `aiPromptHint`, `isActive`, `order` | `code` unique |
| **phrases** | `key`, `english`, `category` (`declare\|request\|ask\|emergency`), `allergen?` (for per-allergen phrases), `order`, `isActive` | `key` unique |
| **translations** | `entityType` (`phrase\|dish\|ingredient\|allergen\|ui\|content`), `entityId?`, `key?`, `field`, `language`, `dialect?`, `text`, `romanization?`, `audio?`, `status` (`machine\|community\|reviewed\|verified`), `source`, `submittedBy`, `verifiedBy`, `verifiedAt` | unique(`entityType`, `entityId`/`key`, `field`, `language`, `dialect`); (`language`, `status`) |

To **add a language without frontend changes**:
1. Insert a `languages` document.
2. Add translations in the admin UI.

The hub, checker language picker, Q&A filter and UI locale list all come from `GET /languages`, and UI strings are served as i18next bundles.

### 8.4 AI

| Collection | Key fields | Indexes |
|---|---|---|
| **aiAnalyses** | `user?`, `guestKey?` (HMAC of IP and device id), `input`, `answerLanguage`, `profileSnapshot[]`, `groundedMatches[{term, entityType, entityId}]`, `result` (schema v2), `provider`, `model`, `promptVersion`, `latencyMs`, `usage{inputTokens, outputTokens, costEstimate}`, `status` (`completed\|failed\|blocked`), `errorCode`, `cacheKey`, `cacheHit`, `feedback{helpful, comment, at}`, `flagged` | (`user`, `createdAt`); `cacheKey`; (`status`, `createdAt`); TTL 30 days on guest records |

### 8.5 Vendors

| Collection | Key fields | Indexes |
|---|---|---|
| **vendors** | `owner`, `name`, `slug`, `kind` (`restaurant\|market\|cook\|caterer`), `description`, `contact{phone, email, website, whatsapp, social}`, `address{line1, city, region, country}`, `location` (GeoJSON Point), `images[]`, `allergenPolicy{acceptsRequests, separatePrep, staffTrained, statement}`, `verification{status: unverified\|pending\|verified\|rejected, documents[], submittedAt, reviewedBy, reviewedAt, notes}`, `status` (`active\|hidden\|suspended`), `dishCount` | `slug` unique; `owner`; `location` 2dsphere; text(`name`, `description`, `address.city`); `verification.status` |
| **vendorDishes** | `vendor`, `dish?` (canonical link), `name`, `description`, `price{amount, currency}`, `ingredients[{ingredient?, name}]`, `declaredAllergens[{allergen, level: contains\|may_contain}]`, `crossContactNotes`, `modifiableOnRequest[]`, `images[]`, `lastConfirmedAt`, `status` | `vendor`; `declaredAllergens.allergen` |
| **vendorApplications** | `user`, `businessName`, `details`, `status`, `reviewedBy`, `reviewedAt`, `notes` | `user`; `status` |

### 8.6 Community, moderation and engagement

| Collection | Key fields | Indexes |
|---|---|---|
| **questions** | `author`, `title`, `body`, `language`, `tags[]`, `dishes[]`, `status` (`open\|closed\|hidden`), `answerCount`, `score`, `acceptedAnswer`, `deletedAt` | text(`title`, `body`); (`language`, `createdAt`); `status` |
| **answers** | `question`, `author`, `body`, `kind` (`community\|ai\|expert`), `aiMeta?`, `score`, `status`, `deletedAt` | (`question`, `createdAt`) |
| **votes** | `user`, `targetType`, `target`, `value` (±1) | unique(`user`, `targetType`, `target`) |
| **reports** | `reporter`, `targetType`, `target`, `reason` (`incorrect_allergen_info\|unsafe_advice\|spam\|abuse\|impersonation\|other`), `details`, `priority`, `status` (`open\|in_review\|resolved\|dismissed`), `resolution`, `handledBy` | (`status`, `priority`, `createdAt`) |
| **feedback** | `user?`, `type` (`bug\|content_error\|suggestion\|ai_result\|client_error`), `message`, `page`, `target?`, `status` | (`type`, `status`) |
| **notifications** | `user`, `type`, `title`, `body`, `link`, `readAt`, `email{status, sentAt, error}` | (`user`, `readAt`, `createdAt`) |
| **emailJobs** | `to`, `template`, `data`, `status`, `attempts`, `nextAttemptAt`, `lastError` | (`status`, `nextAttemptAt`) |

### 8.7 Platform

| Collection | Key fields | Indexes |
|---|---|---|
| **contentPages** | `slug`, `title`, `body` (Markdown, sanitized on render), `language`, `status`, `seo{title, description}`, `publishedAt`, `updatedBy`, `revisions[]` (capped) | (`slug`, `language`) unique |
| **settings** | `key`, `value`, `isPublic`, `description`, `updatedBy` | `key` unique |
| **auditLogs** | `actor`, `action`, `entityType`, `entityId`, `changes`, `ip`, `userAgent` | (`entityType`, `entityId`); (`actor`, `createdAt`) |
| **analyticsEvents** | `name`, `user?`, `anonId`, `props`, `at` | (`name`, `at`); TTL 90 days |
| **analyticsDaily** | `date`, `metric`, `dims`, `value` | unique(`date`, `metric`, `dims`) |

**North-star KPI:** count of `ai_check_completed` per ISO week (from `.lovable/north-star.md`).

---

## 9. REST API endpoint plan

Base path `/api/v1`. Access levels:
- **P**: public
- **A**: any authenticated user
- **own**: resource owner, or a holder of the listed permission
- otherwise the named permission (§10.3)

| Module | Endpoint | Access |
|---|---|---|
| **System** | `GET /health` · `GET /ready` | P |
| | `GET /docs` (Swagger UI) · `GET /docs/openapi.json` | P in dev; `system:configure` in prod |
| **Auth** | `POST /auth/register` · `POST /auth/login` · `POST /auth/refresh` · `POST /auth/logout` | P / cookie |
| | `POST /auth/logout-all` | A |
| | `POST /auth/verify-email` · `POST /auth/resend-verification` · `POST /auth/forgot-password` · `POST /auth/reset-password` · `POST /auth/claim-account` | P |
| **Me** | `GET /me` · `PATCH /me` · `PATCH /me/password` · `DELETE /me` · `GET /me/export` | A |
| | `GET /me/allergy-profile` · `PUT /me/allergy-profile` · `DELETE /me/allergy-profile` | A |
| | `GET /me/analyses` · `DELETE /me/analyses/:id` | A |
| | `GET /me/questions` · `GET /me/answers` | A |
| **Allergens** | `GET /allergens` · `GET /allergens/:slug` | P |
| | `POST /allergens` · `PATCH /allergens/:id` · `DELETE /allergens/:id` | `content:write` |
| **Ingredients** | `GET /ingredients?q&allergen&category&language&page&limit&sort` · `GET /ingredients/:slug` | P |
| | `POST /ingredients` · `PATCH /ingredients/:id` · `DELETE /ingredients/:id` | `content:write` |
| **Dishes** | `GET /dishes?q&region&country&exclude=peanut,fish&contains=&page&limit&sort` · `GET /dishes/:slug` | P |
| | `POST /dishes` · `PATCH /dishes/:id` · `DELETE /dishes/:id` | `content:write` |
| | `POST /dishes/:id/publish` · `POST /dishes/:id/unpublish` | `content:publish` |
| **Languages** | `GET /languages?flag=hub\|aiAnswers\|uiLocale` · `GET /languages/:code` (phrases and dish names) | P |
| | `POST /languages` · `PATCH /languages/:code` | `language:manage` |
| **Phrases** | `GET /phrases?language&category` | P |
| | `POST /phrases` · `PATCH /phrases/:id` · `DELETE /phrases/:id` | `content:write` |
| **Translations** | `GET /translations?entityType&language&status&page` | `content:write` |
| | `POST /translations` · `PATCH /translations/:id` | `content:write` |
| | `POST /translations/:id/verify` | `translation:verify` |
| | `GET /translations/coverage` | `content:write` |
| **i18n** | `GET /i18n/:code` | P |
| **AI** | `POST /ai/analyze` | P (rate-limited) |
| | `GET /ai/analyses/:id` · `POST /ai/analyses/:id/feedback` | own |
| | `POST /questions/:id/ai-suggestion` | A (rate-limited) |
| **Vendors** | `GET /vendors?q&kind&city&country&verified&near=lat,lng&radiusKm&exclude&page` · `GET /vendors/:slug` | P |
| | `POST /vendors` | `vendor:manage_own` |
| | `PATCH /vendors/:id` · `DELETE /vendors/:id` · `POST /vendors/:id/verification` | own / `vendor:manage_any` |
| | `GET /vendors/:id/dishes` | P |
| | `POST /vendors/:id/dishes` · `PATCH /vendors/:id/dishes/:dishId` · `DELETE /vendors/:id/dishes/:dishId` | own |
| | `POST /vendor-applications` · `GET /me/vendor-application` | A |
| | `GET /vendor/dashboard` (stats for own listings) | `vendor:manage_own` |
| **Community** | `GET /questions?q&language&tag&status&sort&page` · `GET /questions/:id` · `GET /questions/:id/answers?page` | P |
| | `POST /questions` | A |
| | `PATCH /questions/:id` · `DELETE /questions/:id` | own / `moderation:manage` |
| | `POST /questions/:id/accept/:answerId` | own |
| | `POST /questions/:id/answers` | A |
| | `PATCH /answers/:id` · `DELETE /answers/:id` | own / `moderation:manage` |
| | `PUT /votes` · `DELETE /votes/:targetType/:targetId` | A |
| **Reports & feedback** | `POST /reports` | A |
| | `POST /feedback` | P (rate-limited) |
| **Notifications** | `GET /notifications?unread&page` · `PATCH /notifications/:id/read` · `POST /notifications/read-all` | A |
| **Uploads** | `POST /uploads/sign` (purpose, MIME and size checked) | A |
| **Content** | `GET /content/pages/:slug?lang` · `GET /settings/public` | P |
| **Admin: users** | `GET /admin/users?q&role&status&page` · `GET /admin/users/:id` · `PATCH /admin/users/:id/status` | `user:manage` |
| | `PATCH /admin/users/:id/role` | `user:assign_role` (bounded, §10.4) |
| **Admin: vendors** | `GET /admin/vendor-applications?status` · `PATCH /admin/vendor-applications/:id` | `vendor:verify` |
| | `GET /admin/vendors/verification?status` · `PATCH /admin/vendors/:id/verification` | `vendor:verify` |
| | `PATCH /admin/vendors/:id/status` | `vendor:manage_any` |
| **Admin: moderation** | `GET /admin/reports?status&priority&targetType` · `PATCH /admin/reports/:id` | `moderation:manage` |
| | `PATCH /admin/questions/:id/status` · `PATCH /admin/answers/:id/status` | `moderation:manage` |
| | `GET /admin/feedback` · `PATCH /admin/feedback/:id` | `moderation:manage` |
| **Admin: AI** | `GET /admin/ai/analyses?status&language&flagged&from&to&page` · `GET /admin/ai/analyses/:id` | `ai:view` |
| | `GET /admin/ai/usage?from&to&groupBy` | `ai:view` |
| **Admin: content** | `GET/POST /admin/content/pages` · `PATCH/DELETE /admin/content/pages/:id` | `content:write` |
| **Admin: analytics** | `GET /admin/analytics/overview?from&to` · `GET /admin/analytics/timeseries?metric&from&to&interval` · `GET /admin/analytics/export.csv` | `analytics:view` |
| | `POST /analytics/events` (client events, allowlisted names) | P (rate-limited) |
| **Admin: audit & settings** | `GET /admin/audit-logs?actor&entityType&from&to&page` | `audit:view` |
| | `GET /admin/settings` · `PATCH /admin/settings/:key` | `system:configure` |

**Documentation.** OpenAPI 3.1 is assembled from each module's `*.docs.js` (request and response schemas generated from the shared zod schemas) and served with `swagger-ui-express`. A test fails CI if any registered route lacks a documentation entry.

---

## 10. Authentication and permission design

### 10.1 Credentials

- **bcrypt**, cost 12.
- Passwords are at least 10 characters and checked against a common-password list.
- Five failed logins lock the account for 15 minutes, with exponential back-off.
- Login responses never reveal whether an email exists.

### 10.2 Tokens and sessions

| Token | Format | Lifetime | Storage | Notes |
|---|---|---|---|---|
| Access | JWT HS256 (`JWT_ACCESS_SECRET`), claims `sub`, `role`, `tv` (tokenVersion), `jti` | 15 min | Client memory only | Sent as `Authorization: Bearer` |
| Refresh | 256-bit random opaque | 30 days (sliding, 90-day absolute cap) | `httpOnly; Secure; SameSite=Strict; Path=/api/v1/auth` cookie; DB stores the **SHA-256 hash** only | Rotated on every use |
| Email verify / reset / claim | 256-bit random | 24 h / 1 h / 7 d | Hash in `authTokens` | Single use |

**Refresh rotation with reuse detection.**
- `POST /auth/refresh` revokes the presented token and issues a new one in the same `family`.
- If a revoked token is presented again, the whole family is revoked (a theft signal), a security notification is sent, and the user must log in again.
- `logout` revokes the current family. `logout-all` increments `tokenVersion` (invalidating all access tokens) and revokes every family.

**On page load:** the SPA calls `/auth/refresh` to restore the session. The Axios interceptor runs a single-flight refresh on 401 and retries once.

**CSRF.** Data endpoints use Bearer tokens, so they are not CSRF-exposed. The cookie endpoints (`refresh`, `logout`) are protected by `SameSite=Strict`, an `Origin` allowlist check, and a required custom header (`X-Requested-With`).

**Optional Google sign-in** (§13) would be a linked identity on the same user record, issuing the same tokens.

### 10.3 Roles and permissions

Permissions are strings. Routes check **permissions, never role names**. Ownership is checked in services.

| Permission | Guest | User | Vendor | Content Editor | Moderator | Admin | Super Admin |
|---|:-:|:-:|:-:|:-:|:-:|:-:|:-:|
| `content:read` (published), `ai:use` (rate-limited) | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| `profile:manage_own`, `history:read_own` | | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| `community:post`, `community:vote`, `report:create` | | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| `vendor:apply` | | ✓ | | | | | |
| `vendor:manage_own` | | | ✓ | | | ✓ | ✓ |
| `content:write` (dishes, ingredients, allergens, phrases, translations, pages) | | | | ✓ | | ✓ | ✓ |
| `content:publish`, `translation:verify` | | | | ✓ | | ✓ | ✓ |
| `language:manage` | | | | | | ✓ | ✓ |
| `moderation:manage` (hide/restore, reports, feedback) | | | | | ✓ | ✓ | ✓ |
| `vendor:verify` | | | | | ✓ | ✓ | ✓ |
| `vendor:manage_any` | | | | | | ✓ | ✓ |
| `ai:view`, `analytics:view` | | | | read-only | read-only | ✓ | ✓ |
| `audit:view` | | | | | | ✓ | ✓ |
| `user:manage` (status), `user:assign_role` (up to Moderator/Editor/Vendor) | | | | | | ✓ | ✓ |
| `user:assign_role` (Admin/Super Admin), `system:configure`, `user:delete` | | | | | | | ✓ |

### 10.4 Safeguards

- Nobody can change their own role.
- Admins cannot modify, suspend or create Admins or Super Admins.
- The last active Super Admin cannot be demoted or suspended.
- Role and status changes increment the target's `tokenVersion` (immediate effect) and are written to `auditLogs`.
- The first Super Admin is created only via `scripts/create-super-admin.js` (CLI). It is never created through the API.

---

## 11. AI Gateway integration design

### 11.1 Components

```
modules/ai/ai.routes.js       POST /ai/analyze, feedback, Q&A suggestion
modules/ai/ai.service.js      orchestration (validate → limit → cache → ground → generate → post-process → persist)
lib/ai/gateway.js             provider-agnostic client (OpenAI-compatible chat/responses with JSON schema)
lib/ai/prompts/analyze.v2.js  versioned system prompt (built from existing prompt knowledge)
lib/ai/prompts/qa.v2.js
lib/ai/schemas/analysis.v2.js zod schema + JSON Schema export (strict)
lib/ai/grounding.js           term extraction and alias matching against ingredients/dishes
lib/ai/postprocess.js         canonicalize, enforce rules, profile matching, disclaimer
```

### 11.2 Analysis pipeline

1. **Validate.** `text` 3–4,000 chars; `answerLanguage` must be an active language with `flags.aiAnswers`.
2. **Rate-limit.** Guests 5 per hour per IP+device; users 30 per day; both configurable in `settings`. Returns `429` with `Retry-After`.
3. **Cache.** Key = SHA-256 of (normalized text, language, promptVersion, model), kept 24 hours. Profile matching runs after the cache, so cached results stay user-neutral.
4. **Ground.**
   - Normalize the input (lowercase, strip diacritics) and generate n-grams.
   - Match them against `ingredients.aliases.normalized` and `dishes.localNames`.
   - Pass the matched **curated** records (allergen links and notes) to the model as a delimited *reference data* block.
5. **Generate.**
   - The versioned system prompt is followed by the reference data, then the user text as data inside delimiters. No tools, temperature ≤ 0.3, strict JSON schema.
   - For non-English answers the language hint comes from `languages.aiPromptHint` (e.g. Ge'ez for Amharic). Allergen display names follow the existing "local (English)" convention.
6. **Validate output** with zod. On failure, retry once with the validation error; on a second failure return `AI_BAD_OUTPUT` and log it.
7. **Post-process** (server rules; the model is never trusted for these):
   - Map allergen names to canonical slugs; unmapped names go to `otherAllergens`.
   - Mark allergens backed by curated data as `source: "reference_data"`. Raise their certainty to at least `confirmed` when the user stated a matched term.
   - Force `overall.level` to a value from `high_risk | caution | insufficient_information`. **"Safe" is not representable.**
   - If there are no allergens, set `overall.level = insufficient_information` with a fixed explanation.
   - Compute `matchesYourProfile` from the user's allergy profile.
   - Inject the fixed, translated disclaimer (from `translations`; this is never model text).
8. **Persist** to `aiAnalyses` (input, result, model, promptVersion, tokens, latency, cache hit) and emit `ai_check_completed` (the north-star KPI).
9. **Respond** with schema v2.

### 11.3 Response schema v2

```json
{
  "schemaVersion": "2.0",
  "language": "yo",
  "summary": "string",
  "overall": {
    "level": "high_risk | caution | insufficient_information",
    "explanation": "string"
  },
  "ingredients": [{
    "term": "exactly as written by the user, or the typical ingredient name",
    "identifiedAs": "string | null",
    "explanation": "string",
    "origin": "stated_by_user | typical_in_recipe",
    "allergens": ["crustacean"]
  }],
  "allergens": [{
    "allergen": "crustacean",
    "displayName": "Edé (Crayfish)",
    "certainty": "confirmed | possible | uncertain",
    "basis": "stated_in_input | common_in_recipe | cross_contact | regional_variation",
    "reason": "string",
    "relatedTerms": ["string"],
    "source": "reference_data | ai_general_knowledge",
    "matchesYourProfile": true
  }],
  "otherAllergens": [{ "name": "string", "reason": "string" }],
  "crossContamination": [{ "risk": "string", "explanation": "string" }],
  "unknowns": ["string"],
  "questionsForCook": [{ "question": "in answer language", "english": "string" }],
  "disclaimer": "server-injected fixed text",
  "meta": {
    "analysisId": "…",
    "model": "…",
    "promptVersion": "analyze.v2",
    "cached": false,
    "generatedAt": "ISO-8601"
  }
}
```

**Certainty levels:**
- `confirmed`: the user stated the ingredient, or curated data maps the stated term to the allergen.
- `possible`: commonly added in this dish or region but not stated.
- `uncertain`: an ambiguous or unrecognized term.
- `unknowns`: what cannot be known from the text (brands, frying oil, shared equipment).

**UI rules:**
- No green or "safe" state.
- `typical_in_recipe` items are visually separated under "Often included — not in your description".
- The `ai_general_knowledge` source is labelled "AI general knowledge — not verified".
- The result is never presented as medically verified.

### 11.4 Gateway client

- `generateStructured({ instructions, input, jsonSchema, model, temperature, timeoutMs })` and `generateText(...)`.
- Configuration (server env only): `AI_GATEWAY_BASE_URL`, `AI_GATEWAY_API_KEY`, `AI_MODEL_ANALYZE`, `AI_MODEL_QA`, `AI_TIMEOUT_MS`. Works with any OpenAI-compatible gateway (Vercel AI Gateway, Cloudflare AI Gateway, OpenRouter) or a direct provider through an adapter.
- 30-second timeout and one retry on network or 5xx errors with jitter. A simple circuit breaker opens after N consecutive failures, giving a fast `AI_UNAVAILABLE`.
- **Error codes:**

| Code | HTTP status |
|---|---|
| `AI_RATE_LIMITED` | 429 |
| `AI_QUOTA_EXCEEDED` | 503 |
| `AI_UNAVAILABLE` | 503 |
| `AI_BAD_OUTPUT` | 502 |
| `AI_INPUT_REJECTED` | 400 |

- The model and limits can be overridden at runtime through `settings` (admin) without a redeploy.
- Tests use `lib/ai/providers/mock.js` (deterministic fixtures). CI never calls the real AI.

### 11.5 Q&A suggestion

- Same gateway. Output: `{ answer, disclaimer }`, written in the question's language.
- Saved on the question as `aiSuggestion`. A moderator can promote it to an `answers` document of `kind: "ai"`, clearly labelled.

---

## 12. Migration strategy and prioritized implementation roadmap

### 12.1 Data migration

1. **Extract.** `scripts/extract-legacy-data.js` reads `legacy/src/data/*.ts` with types stripped (Node's `--experimental-strip-types`) and writes `server/seed/legacy-*.json`. Nothing is retyped by hand.
2. **Normalize** into `server/seed/*.json`, with a human-readable **migration report**:
   - Deduplicate 83 ingredient names into `ingredients`, merging "Seasoning cubes" and "Maggi / seasoning cubes" into one record with a `labelWarning`.
   - Infer `prevalence` from note wording ("some recipes / homes / vendors" → `sometimes`) and flag every inference for review.
   - Split crayfish into `crustacean`; periwinkle and yeet into `mollusc`.
   - Recompute `allergenSummary`, listing every change vs the legacy cards (the 14 dishes in §4.1).
   - Parse `Dish.local` into `localNames`. Phrase keys become `phrases`. All dish-name and phrase texts become `translations` with status `community`.
   - Create `languages` for `en` + the 7 required languages + Wolof and Zulu. Wolof and Zulu get `aiAnswers: false` (pending §13).
3. **Seed.** `scripts/seed.js` upserts by slug or key, so it is idempotent and safe to re-run. Content is `published` with `reviewedAt: null`; the admin "needs review" queue lists it.
4. **Supabase user content** (if any exists in production):
   - Export `vendors`, `vendor_dishes`, `questions` and `answers` to CSV, plus `auth.users` emails.
   - Import with owner mapping by email.
   - Prototype users were OAuth-only, so they receive a **claim-account email** to set a password (or use Google if retained).
5. **Cutover.** The Lovable site stays live until the parity checklist (all of §2 "Working/Partial" behaviour, with tests) passes on the new stack.

### 12.2 Prioritized roadmap

Priorities:
- **P0**: required for a safe, functional MVP that replaces the prototype.
- **P1**: required by the brief for production.
- **P2**: can follow production launch.

| Phase | Priority | Scope | Exit criteria (tested) |
|---|---|---|---|
| **2. Foundation** | P0 | Monorepo and workspaces; ESLint/Prettier/Vitest; Express skeleton (env validation, logging, security middleware, errors, validation, pagination helper, health, Swagger); Mongo connection; **auth** (register, verify, login, refresh rotation, logout(-all), forgot/reset); **RBAC** framework and users model; email adapter (console in dev); client shell with **preserved design**, responsive header (fixes A1), router, Axios with refresh, auth pages, Loading/Empty/Error components; CI | Auth and RBAC integration tests green; client build and tests green; register → verify → login → refresh → logout works end-to-end |
| **3. Knowledge base and public parity** | P0 | Allergens, ingredients, dishes, languages, phrases, translations models and public APIs; legacy extraction plus seed plus migration report (fixes S1, S2, S6, S12); pages: home, dish directory and detail, allergens, ingredients, language hub (parity plus detail routes); "I avoid" remembered locally | Prototype content served from MongoDB; every prototype home and language feature reproduced; discrepancy report produced for editor sign-off |
| **4. AI checker v2 and allergy profiles** | P0 | Gateway client, grounding, schema v2, post-processor, cache, rate limits, persistence, feedback; checker page (parity plus new sections); allergy profile with consent and encryption; history in the dashboard; `ai_check_completed` event (fixes S3–S5, X1, F6) | Contract tests prove the "never safe" rules, certainty labelling and profile matching; rate-limit tests; mock-provider E2E |
| **5. Vendors** | P0/P1 | Vendor applications and role grant; listings CRUD (fixes F1, F4); vendor dishes with canonical links; geo and city search; signed uploads; verification workflow; vendor dashboard | Ownership and permission tests (403 on others' listings); verification end-to-end |
| **6. Community, moderation, notifications** | P1 | Q&A with author names, edit, votes, accepted answers, pagination; AI suggestion saved and promotable; reports and feedback; moderator queue; in-app and email notifications with queue and retry (fixes X3, F2, F3, F5) | Moderation flow end-to-end; notification delivery tests |
| **7. Admin, CMS, analytics** | P1 | Admin dashboard for every entity in the brief; user and role management with safeguards; translation coverage and verification; CMS pages; settings; audit log viewer; AI usage view; analytics overview, time series, CSV export | Admin E2E suite; audit entries asserted for privileged actions |
| **8. Hardening and launch** | P1 | WCAG 2.2 AA pass (fixes A2–A5); prerendering for SEO; performance budget; security review (dependency audit, headers, rate limits, OWASP ASVS L2 checklist); Playwright suite; deployment, backups (Atlas), monitoring, runbooks; Supabase data migration and cutover | Release checklist signed off |
| **9. Enhancements** | P2 | Google sign-in (if chosen); audio pronunciations for phrases; offline phrase card (PWA); printable or shareable allergy card in a chosen language; additional languages and dialects; branded dark mode; expert-answer badges | Per-feature |

Each phase ends with:
- the completed functionality list
- changed files
- outstanding work
- test results
- confirmation that earlier phases' tests still pass

**Phase 2 needs none of the open decisions below except #9.**

---

## 13. Decisions required

| # | Decision | Needed by | Recommendation |
|---|---|---|---|
| 1 | AI gateway and model provider (the Lovable gateway key does not transfer) | Phase 4 | An OpenAI-compatible gateway (e.g. Vercel AI Gateway or OpenRouter) so the model can be switched without code changes |
| 2 | Image storage: Cloudinary or S3 | Phase 5 | Cloudinary (transformations, simpler signed uploads) |
| 3 | Email provider | Phase 2 (dev uses console; real provider by Phase 6) | Resend or Amazon SES |
| 4 | Is there production data in Supabase to migrate (vendors, Q&A, users)? | Phase 8 | — |
| 5 | Keep Google sign-in alongside email/password? | Phase 9 (P2) | Yes, as a linked identity |
| 6 | Keep Wolof and Zulu (already in the prototype)? | Phase 3 | Yes: hub on, AI answers off until reviewed |
| 7 | Approve the allergen model changes (shellfish → crustacean/mollusc; gluten cereals; others) and who signs off clinically | Phase 3 | A dietitian or allergist reviewer, recorded in `reviewedBy` |
| 8 | Hosting for the SPA and API (affects cookie domain and CORS) | Phase 8 (configurable earlier) | Same registrable domain, e.g. `allergyafrica.…` and `api.allergyafrica.…` |
| 9 | Git repository for the new code | **Phase 2** | — |
| 10 | SPA + prerendering acceptable instead of SSR? | Phase 8 | Yes |
