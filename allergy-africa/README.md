# Allergy Africa

A platform for learning about African food allergens and identifying ingredients. It has a food knowledge base (dishes, ingredients, local names, recipe variations, regional cuisines, allergen explanations and articles) with allergen data computed from ingredients and an expert-review workflow, a multilingual phrase and language hub, an AI ingredient checker, a reviewed African food vendor directory with allergen disclosures, and community Q&A.

This repository started as the **Phase 2 conversion** of the original Lovable/TanStack prototype into two independent applications:

| Directory | What it is | Stack |
| --- | --- | --- |
| [`client/`](client) | Web app (SPA) | React 19 (JavaScript), Vite 7, Tailwind CSS 4, React Router 7, TanStack Query, Axios |
| [`mobile/`](mobile) | Mobile app for Android and iOS, using the same API as the web app (one backend) | Flutter 3.50 / Dart 3.14, `http`, `flutter_secure_storage` |
| [`server/`](server) | REST API at `/api/v1`, shared by the web and mobile apps | Node.js ≥ 22.12, Express 5, MongoDB (Atlas) with Mongoose 8, zod, JWT and bcrypt |
| [`legacy/`](legacy) | Original prototype, kept read-only for reference. It is not built or installed. | TanStack Start, TypeScript, Supabase |
| [`docs/`](docs) | Phase 1 audit and architecture, data migration report, [authentication & user management](docs/AUTHENTICATION.md), [AI engine](docs/AI-ENGINE.md), [language hub](docs/LANGUAGE-HUB.md), [vendor directory](docs/VENDOR-DIRECTORY.md), [community Q&A](docs/COMMUNITY.md), [personal dashboard](docs/PERSONAL-DASHBOARD.md), [administration](docs/ADMINISTRATION.md), [QA report](docs/QA-REPORT.md), **[deployment guides](docs/deployment/DEPLOYMENT.md)** (environment, backups, admin setup, API, launch checklist, rollback, maintenance) and the exported [OpenAPI document](docs/api/openapi.json) | |

The untouched original upload (minus its `.env`) is also preserved on the git branch **`backup/lovable-original`**.

---

## Quick start (local development)

Prerequisites: Node.js 22.12 or newer, npm 10 or newer.

```bash
npm install
```

```bash
cp server/.env.example server/.env
cp client/.env.example client/.env
```

Edit `server/.env` and set `JWT_ACCESS_SECRET` to a random string of at least 32 characters:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
```

**Database.** Choose one:

- **MongoDB Atlas.** Put your connection string in `MONGODB_URI`. Atlas clusters are replica sets, which the API needs for transactions.
- **Local, no install.** In a separate terminal run the command below. It starts a single-node replica set on `127.0.0.1:27017`, with data kept in `server/.local-mongo/`. The default `MONGODB_URI` in `.env.example` already points at it.

```bash
npm run db:local
```

Load the reference content (allergens, ingredients, dishes, languages, phrases). Seeding is idempotent, so you can re-run it safely:

```bash
npm run seed
```

Start both apps:

```bash
npm run dev
```

- Client: http://localhost:5173
- API: http://localhost:4000/api/v1, with interactive docs at http://localhost:4000/api/v1/docs

The Vite dev server proxies `/api` to the API. The browser therefore sees a single origin, and the httpOnly refresh cookie works without CORS changes.

Each app also runs on its own:

```bash
npm run dev:server
```

```bash
npm run dev:client
```

### Accounts, email and the first administrator

In development, `EMAIL_TRANSPORT=log` writes emails to the API's console instead of sending them. Copy the confirmation or reset link from there. To send real email, set `EMAIL_TRANSPORT=smtp` and `SMTP_URL`.

New accounts must confirm their email before posting. Set `REQUIRE_EMAIL_VERIFICATION=false` to turn this off.

To make yourself a super administrator, register in the app, then run:

```bash
npm run set-role -w server -- you@example.com super_admin
```

Sign in again and the **Admin** link appears. Profile images are stored in `server/uploads` by default (`STORAGE_DRIVER=local`). Use `STORAGE_DRIVER=cloudinary` in production.

See [docs/AUTHENTICATION.md](docs/AUTHENTICATION.md) for roles, sessions, rate limits and the security design.

### AI checker

The checker uses the **Lovable AI Gateway** (`AI_PROVIDER=lovable`, the default) or any **OpenAI-compatible** `/chat/completions` endpoint (`AI_PROVIDER=openai_compatible` with `AI_GATEWAY_BASE_URL`). Set `AI_GATEWAY_API_KEY` and `AI_MODEL` in `server/.env`. If they are not set, the API answers `503 AI_NOT_CONFIGURED` and the UI says the checker isn't configured. It never shows placeholder answers.

Before launch, run the live evaluation against the real model (it costs tokens):

```bash
npm run ai:eval -w server -- --report docs/ai-evaluation.md
```

See [docs/AI-ENGINE.md](docs/AI-ENGINE.md) for the pipeline, safety rules, prompt-injection defences, logging, costs and limitations.

## Scripts (run from the repository root)

| Command | Does |
| --- | --- |
| `npm run dev` | API (watch mode) and client dev server together |
| `npm run dev:server` / `npm run dev:client` | One app only |
| `npm run db:local` | Local MongoDB replica set for development |
| `npm run seed` | Insert missing reference data from `server/seed/data/*.json`, leaving edited records alone, then recompute dish allergens |
| `npm run seed` (Phase 6) | Also migrates databases seeded before Phase 6 to the language-hub models. Safe to run repeatedly |
| `npm run seed` (Phase 7) | Also migrates vendor listings from before Phase 7: they go into the review queue (nothing is auto-approved), and empty allergen lists become "not provided". Safe to run repeatedly |
| `npm run seed` (Phase 8) | Also migrates community questions and answers from before Phase 8 to the moderated model (`open` → published, `closed` → published and locked). Existing posts are screened and highlighted, not held. Safe to run repeatedly |
| `npm run seed -- --reset` | Overwrite seeded records with the seed files. **Run once on databases seeded before Phase 4** (the dish shape changed) |
| `npm run set-role -w server -- <email> <role>` | Grant a role to an existing account (bootstraps the first super admin) |
| `npm run build` | Production build of the client into `client/dist` |
| `npm start` | Start the API (production mode uses `NODE_ENV=production`) |
| `npm test` | Server tests (Vitest, Supertest, in-memory MongoDB replica set), then client tests (Vitest, Testing Library) |
| `npm run lint` | ESLint for both apps |
| `npm run test:e2e` | End-to-end smoke test: real MongoDB, seeded API, built client, and Chromium via Playwright. No API responses are mocked; only the AI model is replaced by a labelled test-only stand-in |
| `npm run test:qa` | Browser QA audit: every page as guest, member and super admin, with axe-core accessibility checks (WCAG 2.1 AA), phone/tablet/desktop layout, broken-link crawl, console errors and error/empty states. Writes `qa-report.json` |
| `npm run test:prod-smoke` | Production smoke test. Locally: API in production mode (or the Docker image with `SMOKE_DOCKER_IMAGE`) behind HTTPS, the production client build served with its generated security headers, a real SMTP server, seeded database, preflight, then Chromium through sign-up, email verification, password reset, admin bootstrap, SEO and legal pages, CSP and cookie checks, backup/restore and graceful shutdown. With `SMOKE_SITE_URL` and `SMOKE_API_URL`: read-only checks of a deployed site. Writes `prod-smoke-report.json` |
| `npm run preflight -w server` | Checks a server environment before and after deploys: configuration, database, indexes, reference data, super admin, SMTP sign-in (`-- --email-to` sends a test), image storage and AI settings. Prints no secrets |
| `npm run db:indexes -w server` | Verifies that every declared index exists (`-- --apply` builds missing ones; never drops) |
| `npm run db:backup -w server` / `npm run db:restore -w server` | Logical backup to a gzip file, and restore into an empty or named database (see [backup guide](docs/deployment/DATABASE-BACKUP.md)) |
| `npm run openapi:export -w server` | Writes `docs/api/openapi.json` |
| `npm run ai:eval -w server` | Live evaluation of the AI checker on 36 African food scenarios through the configured gateway (needs a key; costs tokens) |

`npm run extract:legacy -w server` regenerates `server/seed/data/*.json` and `docs/migration-report.md` from the prototype's TypeScript datasets in `legacy/src/data`.

## Environment variables

Every variable is documented in [`server/.env.example`](server/.env.example), [`client/.env.example`](client/.env.example) and the [environment variable guide](docs/deployment/ENVIRONMENT.md). The server validates its configuration at startup and refuses to start with a readable list of problems. Only `VITE_*` variables reach the browser, so never put secrets there.

## Architecture

```
client (React SPA)  ──HTTPS /api/v1──▶  server (Express)  ──▶  MongoDB Atlas
  access token in memory          ▲      helmet, CORS allowlist, rate limits
  refresh token: httpOnly cookie  │      zod validation, central error handler
                                  │
mobile (Flutter) ─HTTPS /api/v1───┘      one backend: same accounts, sessions,
  access token in memory                 permissions and data for web and mobile
  refresh token: Keychain/Keystore       (/auth/mobile/* carry the token in the body)
                                         RBAC permission checks
                                         AI gateway adapter (Lovable or OpenAI-compatible)
```

### Server layout (`server/src`)

```
config/      env validation, database connection, role → permission matrix
lib/         ApiError, logger (pino, with secret redaction), pagination, text helpers
middleware/  request id, validation, body sanitising, auth/RBAC, rate limits, errors
modules/     one folder per domain: model, validation, service, controller, routes
             auth, users, allergens, ingredients (+ synonyms), dishes (+ variations), cuisines, articles,
             content (verification, recompute, reference data, admin CMS), languages, vendors, community, ai, health
docs/        OpenAPI 3 spec (served at /api/v1/docs); a test keeps it in sync with the routes
```

- **Responses:** `{ data, meta? }` on success; `{ error: { code, message, details?, requestId } }` on failure.
- **Auth** (details in [docs/AUTHENTICATION.md](docs/AUTHENTICATION.md)):
  - The access token is a 15-minute JWT bound to a session. The refresh token is opaque, rotated on every use, stored only as a hash and sent as an httpOnly `SameSite=Strict` cookie.
  - Users can see and revoke their sessions.
  - Email verification, password reset and email change all use single-use, hashed tokens.
  - bcrypt cost 12, account lockout, per-IP and per-account rate limits, and an audit log.
- **Roles:** user, vendor, content_editor, moderator, admin, super_admin (see `config/permissions.js`). Guests are unauthenticated requests. Every protected route checks authentication, role or permission, and ownership on the server.
- **Dish allergens** are the *union* of the originally declared allergens, linked ingredients, hidden ingredients, recipe variations and cross-contact notes. Nothing declared is ever dropped. Where the declaration and the ingredient data disagree, the dish is flagged "awaiting expert review" (15 of the 16 original dishes).
- **Food knowledge** records are draft → in review → published → archived, with a separate verification status and review flags. The admin CMS is at `/admin/content`.
- **AI analysis** cross-references the dish and ingredient database before asking the model, then applies server-side safety rules to the answer:
  - Each allergen has a likelihood (high, possible or unknown) and a source (your input, the database or inference). There is no "safe" state, and "safe" claims are removed.
  - Ingredients are marked as stated, from the database, or assumed by the AI.
  - The result also covers hidden ingredients, recipe variations, substitutions, cross-contamination, local-name meanings and questions for the vendor, and always requires human verification.
  - Details in [docs/AI-ENGINE.md](docs/AI-ENGINE.md).

### Client layout (`client/src`)

```
api/         axios instance (credentials, silent token refresh, normalised errors) and endpoint functions
context/     AuthContext (session restore from the refresh cookie)
hooks/       TanStack Query hooks, debounce, the "I avoid" list (localStorage)
components/  common (loading, error, empty, notice, chips, pagination…) and layout (nav, header, footer)
features/    home, dishes, ingredients, allergens, learn (articles), checker, languages, vendors, community,
             auth, account (dashboard), admin (users, audit log, food-knowledge CMS)
pages/       not-found and route-error pages
router.jsx   routes (code-split per page)
```

## Deployment

Start with the [deployment guide](docs/deployment/DEPLOYMENT.md). In short:

- **Web client:** a static build (`npm run build` → `client/dist`). Production builds need these variables:
  - `VITE_SITE_URL` and `VITE_API_URL`;
  - the legal details `VITE_LEGAL_ENTITY` and `VITE_LEGAL_CONTACT_EMAIL`.

  The build writes `robots.txt`, `_headers` (CSP, HSTS…) and `_redirects` for Cloudflare Pages and Netlify. Source maps go to `client/sourcemaps`, never into `dist`.
- **API:** the `Dockerfile` image, which takes its configuration from the environment. Health checks are at `/api/v1/health` and `/api/v1/ready`; API docs at `/api/v1/docs`; the sitemap at `/api/v1/sitemap.xml`.
- **Database:** MongoDB Atlas. Seed it with `npm run seed`, then check it with `npm run db:indexes` and `npm run preflight`.
- **Same registered domain:** keep the web app and the API on the same registered domain, for example `www.` and `api.`. The refresh cookie is `SameSite=Strict`.
- **Mobile app:** build it with `--dart-define=API_BASE_URL=https://<your api>/api/v1`. Release builds need your own signing keys. See [mobile/README.md](mobile/README.md).
- **Before launch:** work through the [launch checklist](docs/deployment/LAUNCH-CHECKLIST.md).

## Status

See the phase report in the pull request or commit message for full details. Working and tested:

- Dish browsing with search and filters (country, region, cuisine, allergens), kept in the URL
- Dish pages: local names, ingredient breakdown, hidden ingredients, variations, preparation, cross-contact, review status, original listing, related dishes, photos
- Ingredient pages (local names, spellings, allergen relations, uses, cross-contact) and allergen explanation pages
- Educational articles (Markdown)
- Food-knowledge CMS: create, edit, publish, archive, review and flag, and delete all seven record types; dish photo uploads
- Allergen filter
- Phrase showcase
- African Language Hub: directory with search by language, dialect and region; allergy phrases, ingredient and dish names with review status; click-to-copy and show-to-cook; language administration (languages, dialects, phrases, translations, reviewers, native-speaker verification, missing translations, AI drafts labelled as AI-generated); the selected language feeds the AI checker and community Q&A. See [docs/LANGUAGE-HUB.md](docs/LANGUAGE-HUB.md)
- AI allergen checker (four input modes, answer languages, database grounding, safety rules, history, feedback, usage and cost reports) and the community AI tools. Tested with test doubles; **the live model evaluation has not been run yet** (no key available)
- African food vendor directory: restaurants, food markets, home cooks, caterers and food producers; registration and a vendor dashboard (details, contact, hours, links, photos, dishes, ingredients, allergen and cross-contact disclosures, feedback responses); staff review, suspension, business identity verification, dish checks, reports, feedback moderation and featured vendors; search by country, city, type, dish, allergen and verification status. Identity and dish checks are shown separately and nothing is labelled allergen-safe. See [docs/VENDOR-DIRECTORY.md](docs/VENDOR-DIRECTORY.md)
- Community Q&A: questions in a chosen answer language, linked to dishes, ingredients and allergens; answers, comments, helpful votes, saved discussions, reports; search, language, topic and allergen filters, trending and latest views; member profiles; in-app notifications; AI answer suggestions, food-word explanations, translations and claim checks, always labelled AI-generated and not medical advice; screening that holds safety claims, dangerous myths and links for approval; moderation queue, reports, misinformation warnings, moderator edits with history, locks, member pre-moderation and suspension, and a moderation log. See [docs/COMMUNITY.md](docs/COMMUNITY.md)
- Personal dashboard: profile, preferred language, country and region, allergy profile with optional, consented reaction severity and emergency details, saved dishes and ingredients, favourite vendors, AI check history, community activity, notification preferences and account settings. AI checks and saved items are compared with the member's own allergy profile on the server (the profile is never sent to the AI or stored with checks; no match is never called safe). Administrators can view a member's personal data only with a recorded reason. See [docs/PERSONAL-DASHBOARD.md](docs/PERSONAL-DASHBOARD.md)
- Registration, sign-in, sign-out, session restore
- Email verification, forgot and reset password, email change
- Account dashboard: profile, profile image, allergen profile, password, devices and sessions, deactivation
- Administration (`/admin`, separate staff layout): dashboard counted live from MongoDB (users, active users, registrations, dishes, ingredients, AI analyses, AI usage and cost, vendors, verified vendors, pending approvals, community questions, reported content, translation verification) with a daily chart and CSV report; user management (invite accounts, roles with hierarchy rules, suspend, restore, sign out everywhere, delete with data erasure, bulk actions); roles and permission matrix; food-knowledge, language, vendor and community sections with bulk actions and exports; AI analysis history (views audited) and usage/cost reports; one list of all reports; user feedback from a public form; in-app announcements; audit log; platform settings (sign-ups, vendor registration, community posting, AI on/off and spending limit, site banner) for super admins. Every action is checked on the server, confirmed in a dialog when it matters, and audited; CSV exports are formula-safe and audited. See [docs/ADMINISTRATION.md](docs/ADMINISTRATION.md)
- Responsive navigation
- Flutter mobile app ([mobile/README.md](mobile/README.md)) on the same API:
  - dish search with an avoid filter, and dish and ingredient pages;
  - the AI checker;
  - phrase hub with show-to-cook;
  - vendors, plus vendor registration and listing management (details, kitchen, dishes with allergen declarations, submit for review);
  - community: read, ask and answer;
  - sign-in and registration; password and email change; profile photo;
  - allergy profile with optional, consent-based reaction severity, reaction notes, adrenaline and emergency notes; saved items and AI history;
  - offline mode (saved copies plus a one-tap download of the food guide) and push notifications through Firebase.

  It is tested with unit and widget tests and against a running API. It has not been run on a physical device, push delivery has not been tested against a real Firebase project, and there is no iOS build (this environment has no macOS).
- Production readiness:
  - per-page titles, descriptions, canonical URLs and noindex rules;
  - Open Graph image and web manifest;
  - generated robots.txt and an API sitemap;
  - privacy notice and terms pages, as drafts pending legal review;
  - self-hosted fonts (no third-party requests);
  - static-host security headers;
  - health and readiness probes reporting the release;
  - optional Sentry error reports with personal data removed (tested with scrubbing tests, not against a live Sentry account);
  - Docker image;
  - preflight, index-check and backup/restore scripts;
  - production smoke test. See [docs/deployment](docs/deployment/DEPLOYMENT.md)

Not yet built (later phases):

- Two-factor authentication
- Legal review of the privacy notice and terms (drafts describing the real data practices are at `/privacy` and `/terms`, marked as under review until `VITE_LEGAL_APPROVED=true`)
- Self-service account deletion and reactivation (administrators can delete accounts)
- Cloud media storage tested against a live account (a Cloudinary driver exists but has only been tested with a stubbed API; there is no S3 driver)
- Expert verification of the seeded content (all of it is flagged for review)
- Email notifications (community notifications and announcements are in-app only; vendor review decisions are not notified)
- Editing the permission matrix at runtime (it is defined in code and reviewed like other code)
- Upload of vendor identity documents (needs private storage)
- Analytics
- Audio recording and upload for translations (playback of an attached file works; nothing has audio yet)
- Translations of the 11 new allergy phrases, and review of all seeded translations by assigned language reviewers
- Editing questions and answers in the UI (the API supports it)
