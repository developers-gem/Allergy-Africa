# Production-readiness audit and QA report

Date: 2026-12-05. Scope: the whole repository (server, client, scripts, seed data, configuration).

## Verdict

**Not production-ready.** All automated checks pass, and every critical or high-severity issue that could be fixed in code during this audit has been fixed. Some **critical food-safety and high-severity items remain open**, because they need outside access or human review that code changes cannot supply (see [Remaining risks](#remaining-risks)):

- **No live AI model has ever been evaluated.** The AI allergen checker, the core food-safety feature, has only been tested with stand-in gateways. No API key was available.
- **Safety-claim filtering for AI answers in African languages is partial.** The server's "this food is safe" filter recognises English wording only. Non-English answers now carry a prominent warning, but a reviewed filter per language is still needed.
- **None of the seeded food data has been verified by an expert.** It is all labelled as awaiting review.
- **There is no privacy policy or terms of use.** The service handles health-related data; legal text is needed for the countries it targets.

## Update (2026-12-06): deployment preparation

The deployment preparation changed the status of these items. The [deployment guides](deployment/DEPLOYMENT.md) have the details. The verdict above still stands: the open food-safety and legal items need people, not code.

| Item | Was | Now |
| --- | --- | --- |
| Privacy policy and terms | Missing | **Draft pages** at `/privacy` and `/terms`, written from the code's real data practices and linked from the footer, registration and the checker. They are marked "under review" until a lawyer approves them (`VITE_LEGAL_APPROVED`). Legal review is still required |
| Static-host security headers | Template only | The build generates `_headers` (CSP derived from the API and Sentry origins, HSTS, nosniff, frame-ancestors, Permissions-Policy, immutable asset caching) and `_redirects`. The production smoke test serves the build with them and confirms no CSP violations |
| Source maps | `hidden`, but still in `dist/` | Moved to `client/sourcemaps/` after the build, so they are never deployed |
| Google Fonts | Loaded from Google | Fonts are bundled (no third-party requests, stricter CSP) |
| Error tracking and uptime | None | Optional Sentry on the API and the browser, with request bodies, cookies, auth headers, query strings, IP addresses and user details removed (unit-tested). `/health` reports version and release; `/ready` pings the database |
| SEO | Static title only | Per-page titles, descriptions, canonical URLs, `noindex` on private and not-found pages, robots.txt, an API sitemap, Open Graph image |
| Public settings cache | 30 s in browsers | `no-cache`, so a banner or switch change shows at once. The stale cache had made an end-to-end step fail intermittently |
| Proxy hops | Fixed at 1 | `TRUST_PROXY_HOPS` |
| Backups | Atlas only | Plus a tested logical backup and restore (`db:backup`, `db:restore`) and an index check (`db:indexes`) |
| Production rehearsal | None | `npm run test:prod-smoke`: 27 checks in production mode, run against both Node and the Docker image |

**Still open:**

- live AI evaluation and clinical review;
- non-English claim filtering;
- expert review of seeded content;
- legal review;
- 2FA;
- shared rate-limit store;
- Firefox and Safari testing;
- live SMTP, Cloudinary and Sentry accounts;
- load testing.

## Test results

| Suite | Command | Result |
| --- | --- | --- |
| Server unit, API integration, auth, permission, MongoDB, AI, vendor, community and admin tests | `npm test` (server) | **254 / 254 passed** (18 files) |
| Frontend component tests | `npm test` (client) | **87 / 87 passed** (21 files) |
| End-to-end critical journeys (real MongoDB, API, production build, Chromium) | `npm run test:e2e` | **41 / 41 passed** |
| Browser QA audit (accessibility, layout, links, states) | `npm run test:qa` | **10 / 10 checks passed**: 56 pages on 4 viewports, 262 links checked |
| Lint (server and client) | `npm run lint` | **0 errors, 0 warnings** |
| Production build | `npm run build` | **Passes**, with no chunk-size warnings |
| Dependency audit (production and development) | `npm audit` | **0 vulnerabilities** |

**Failed tests: none in the final run.**

During the audit, the new checks found the following failures. Each was fixed and re-run:

- 3 browser-QA failures: colour contrast, keyboard-inaccessible scroll regions, and the header overflowing on tablets.
- 3 failures in the new security suite. All three were problems in the test, not in the application: the wrong scope for cookie-authenticated logout, and an incomplete test fixture.

### Coverage by area

| Area | Where | What is covered |
| --- | --- | --- |
| Frontend components | `client/src/**/*.test.jsx` (87) | Auth screens and guards, navigation, AI checker and result (never a "safe" state; switched-off and not-configured states), dishes, vendors, community, languages, personal dashboard, admin dialogs, settings and navigation permissions, feedback form, Markdown safety, error states |
| Backend units | `unit.test.js`, `ai-scenarios.test.js` | Dish allergen computation (never drops declared allergens), reference data, permissions, text helpers, environment validation including the new production guards, 36 AI grounding and screening scenarios |
| API integration | every server test file (Supertest against the real app and an in-memory MongoDB replica set) | All modules |
| Authentication | `auth.test.js` (26), `users.test.js` (11), `ratelimit.test.js` (5) | Registration, bcrypt hashing, email verification, lockout, token expiry and forgery, refresh rotation with reuse detection and race handling, CSRF guard on cookie routes, Secure cookies, password reset, sessions, log redaction |
| Roles and permissions | `rbac.test.js` (12), **`security-audit.test.js` (12, new)** | Permission matrix; roles read from the database, not the token; rank rules; **sweeps of all 267 documented API operations** (below) |
| MongoDB validation | **`security-audit.test.js`** (new), `content-admin.test.js` | Model-level enums, required fields, unique indexes; concurrency (version conflicts) |
| AI integration | `ai.test.js` (21), `ai-scenarios.test.js` (37), community and language AI tests | Gateway errors and timeouts, schema validation, grounding, safety-claim removal (**now including English mixed into local-language answers**), link stripping, emergency guidance, prompt injection, cost and usage logging, rate limits, spending cap, switch-off |
| Vendor workflow | `vendors.test.js` (12), e2e | Registration → review → approval; identity verification kept separate from allergen claims; "allergen-safe" wording rejected; reports, feedback, images, version conflicts |
| Community workflow | `community.test.js` (21), e2e | Screening and holding of safety claims and myths, moderation, reports, auto-hold, member standing, notifications, AI answers labelled as AI |
| Admin functionality | `admin-platform.test.js` (14), `content-admin.test.js` (15), `languages.test.js` (15), e2e | Dashboard figures, invites, bulk actions, deletion and erasure, settings enforcement, exports, announcements, audit |
| End-to-end journeys | `scripts/e2e-smoke.mjs` (41 steps) | Browse and search, AI check, register, verify email, reset password, profile and allergy profile, saved items, vendor listing, community post, moderation, CMS, language review, admin dashboard, invite, export, feedback, announcements, settings, access denied for members, deactivation, mobile navigation, no console errors |

## Security review

| Control | Status | Evidence |
| --- | --- | --- |
| JWT security | ✅ | HS256 only (algorithm pinned), issuer and audience checked, 15-minute access tokens bound to a session, `tokenVersion` revokes all of a user's tokens. The access token is kept in memory only. Secret ≥ 32 characters; **production now refuses placeholder or low-entropy secrets** |
| Refresh token rotation | ✅ | Random tokens stored as SHA-256 hashes; rotated on every use; reuse of an old token revokes the session and is audited; a short grace window covers lost responses; conditional update stops concurrent refreshes forking a session; at most 10 sessions per user |
| Password security | ✅ | bcrypt cost 12, 10–72 bytes, constant-time dummy hash for unknown emails, lockout after 5 failures, reset signs out every session. *Recommended:* check passwords against known breaches |
| Rate limiting | ✅ ⚠️ | Global, sign-in (per IP and per account), registration, email, token redemption, uploads, writes and AI (guests lower). **Production now refuses `RATE_LIMIT_ENABLED=false`.** Counters are kept in each process's memory: with more than one API instance, a shared store is needed |
| Input validation | ✅ | Every route validates input with strict zod schemas. A search found no handler that reads `req.body`, `req.query` or `req.params` directly |
| NoSQL injection | ✅ | Strict schemas turn input into primitives; `$`, `.` and `__proto__` keys are stripped from bodies; simple query parser; `strictQuery`. **New sweep:** operator payloads sent to every route never caused a 5xx, and operator sign-in attempts return 400 |
| XSS | ✅ | React escaping; no `dangerouslySetInnerHTML`; the Markdown renderer never outputs raw HTML or unsafe links (tested); vendor links must be HTTPS; site paths validated for feedback and announcement links; CSV formula injection neutralised |
| CSRF | ✅ | The API uses bearer tokens. The refresh cookie is `HttpOnly`, `SameSite=Strict` and scoped to its path. Cookie routes also need a custom header (tested) |
| CORS | ✅ | Allow-list of origins with credentials. **Production now requires HTTPS origins only, with no wildcards** |
| Secure headers | ✅ ⚠️ | Helmet on the API (CSP, HSTS, `nosniff`, frame protection, `x-powered-by` removed; tested). The **client's static host must add its own headers** (template below) |
| File uploads | ✅ | Type checked from content (spoofed types rejected), size limits, re-encoded to WebP without metadata, sizes capped, upload rate limit, served with `nosniff` |
| Authorization | ✅ | **New sweep over all 267 documented operations:** guests get 401 on all 224 bearer-authenticated ones; forged `alg:none` tokens are rejected; plain members get 403 on every `/admin` route. Object-level checks stop members reading or deleting other members' AI checks; privileged fields are refused (mass assignment) |
| Secret management | ✅ | No secrets in the repository or its git history (searched); `.env` files are git-ignored; secrets come only from the environment; no secrets in client code (`VITE_API_URL` only). **Production source maps are no longer referenced from shipped files** |
| Data privacy | ✅ ⚠️ | Allergy profile never sent to the AI or stored with checks; health details need consent; personal-data views by staff are reasoned and audited; exports exclude health data and AI text; account deletion erases data; logs are redacted. **New:** the checker now says that text is sent to an AI provider and stored only if the box is ticked. *Open:* no privacy policy or terms |
| Audit logging | ✅ | Authentication events, role and status changes, personal-data and AI-check views, deletions, exports, settings, moderation, content and vendor decisions; entries can't be edited through any API |

### Fixed during this audit

| Severity | Issue | Fix |
| --- | --- | --- |
| High | A production server would start with insecure overrides: `COOKIE_SECURE=false`, `RATE_LIMIT_ENABLED=false`, HTTP or wildcard CORS origins, an HTTP `APP_URL`, a placeholder JWT secret, or local uploads without a persistent directory | `config/env.js` refuses all of them in production; unit test added |
| High (food safety) | AI answers in non-English languages skipped the "safe" claim filter completely | The filter now runs on every answer (it catches English mixed into local-language text). Every non-English answer carries a high-severity `unfiltered_language` warning telling the reader to ignore any "safe" statement. Test added |
| High (accessibility) | Secondary buttons and badges had 2.19:1 text contrast (WCAG needs 4.5:1); warning notices on coloured headers were 3.7:1; dish-card local names 4.19:1; admin info pills 4.15:1 | Theme token, notice and pill colours corrected. axe now reports **0 violations at any severity** on all 56 pages |
| High (mobile) | The header navigation overflowed the screen on tablets (768 px) on every public page | The mobile menu now shows below 1024 px |
| Medium (accessibility) | Wide admin tables could not be scrolled with the keyboard | Scroll regions are focusable and labelled |
| Medium (privacy) | Members and guests were not told that checker text goes to an external AI provider | Notice added to the checker; the configured guest retention is shown |
| Medium (performance) | No index for staff AI-analysis lists, user sorting and date filters, "active users", new vendors, or the audit log's event-plus-date filter (collection scans and in-memory sorts as data grows) | Indexes added: `AiAnalysis.createdAt`, `User.createdAt`, `User.lastLoginAt`, `Vendor.createdAt`, `AuditLog.action+createdAt` |
| Medium (performance) | 540 kB main JavaScript chunk; production source maps publicly referenced | Libraries split into cacheable vendor chunks (largest 69 kB gzipped; app entry 27 kB gzipped); source maps are `hidden` |
| Medium (cost) | Production AI with no daily spending limit gave no warning | Startup warning |
| Moderate (dev only) | `vitest`/`tinypool` advisories (rated critical, but in the test runner only, never shipped) | Upgraded to vitest 5; `npm audit` is clean |
| Low | Some list images loaded eagerly | `loading="lazy"` and `decoding="async"` added |

## Performance review

| Item | Status | Notes |
| --- | --- | --- |
| Database indexes | ✅ | Every model was reviewed (indexes listed by script); gaps fixed above. TTL indexes expire guest AI checks, usage logs, notifications, tokens and sessions |
| Pagination | ✅ | Every list route is paginated (at most 100 per page); exports capped at 10,000 rows |
| Query optimisation | ✅ ⚠️ | Projections and `lean()` throughout. Text search uses case-insensitive regular expressions, which scan the collection: fine at current size, but switch to Atlas Search or text indexes beyond ~100k records. Each dashboard load runs about 20 count and aggregate queries: add short caching if it gets slow |
| API responses | ✅ | Compact list items (excerpts, not full text); `no-store` on private data; 100 kB body limit |
| Image optimisation | ✅ | Uploads re-encoded to WebP (dish photos ≤ 1600 px, avatars 256 px), metadata stripped, served `immutable` for a year; lazy loading |
| Frontend code splitting | ✅ | Every page is lazy-loaded; libraries in vendor chunks; initial download about 165 kB gzipped |
| Caching | ✅ ⚠️ | React Query caching on the client; media cached for a year; public settings revalidated on each load (changed on 2026-12-06; was 30 s); settings document cached 5 s on the server. *Recommended:* short `Cache-Control` on public reference data (dishes, ingredients) behind a CDN |
| AI request limits | ✅ | Per-hour limits (guests 10, members 40), 4,000-character input, output-token cap, timeout, daily cost cap (environment or settings), on/off switch |
| Load testing | ❌ | Not done. Run a load test (e.g. k6) against staging before launch |

## User-interface checks

| Item | Status | Notes |
| --- | --- | --- |
| Mobile responsiveness | ✅ | No horizontal scrolling on any of 56 pages at 360 px (Android), 390 px (iPhone), 768 px (tablet) and 1280 px; mobile menu tested in e2e |
| Accessibility | ✅ | axe-core WCAG 2.0/2.1 A and AA: 0 violations (desktop and iPhone). Labelled form fields, keyboard-trapped dialogs with Escape, skip link, `aria-busy` loading, `role="alert"` for urgent warnings. *Not done:* testing with a real screen reader (NVDA, VoiceOver, TalkBack) |
| Broken links | ✅ | 262 internal links found while visiting every page as guest, member and admin were opened; none led to a not-found page |
| Empty states | ✅ | Lists show an explanation when empty (checked for dish search and community search; empty states exist on every list page) |
| Error states | ✅ | API failure shows the message, request reference and *Try again*; offline shows a readable message; a JSON 404 and the not-found page exist; console clean in every run |
| Browser compatibility | ⚠️ | Tested in Chromium (desktop, Android and iOS-sized emulation). **Firefox and Safari/WebKit were not available in this environment.** The build targets Vite's "baseline widely available" set (Chrome/Edge 107+, Firefox 104+, Safari 16+). Older Android WebViews, common in some target markets, are not supported by this target |
| Production build | ✅ | Builds cleanly; API refuses to start with unsafe production configuration |

## Remaining risks

| Severity | Risk | What is needed |
| --- | --- | --- |
| **Critical (food safety)** | The AI checker has never been run against a real model. Answer quality, actual cost and latency, and how often safety rules have to correct the model are unknown | Provide a gateway key and run `npm run ai:eval -w server` (36 scenarios), then review the answers with an allergist or dietitian before launch |
| **High (food safety)** | Free text in non-English AI answers can't be fully checked for "safe" claims (now mitigated with a warning on every such answer) | Native speakers to review claim patterns for each answer language, or require an English back-translation of the free text and check that, before enabling those languages publicly |
| **High (food safety)** | All seeded dishes, ingredients and translations are unverified (shown as awaiting review) | Expert verification of at least the published dishes and allergens; native-speaker review of the allergy phrases |
| **High (legal/privacy)** | No privacy policy, terms of use or cookie notice; health-related data in scope of Nigeria's NDPA, South Africa's POPIA, Kenya's Data Protection Act and the GDPR | Legal text; a data-processing agreement with the AI provider; data-protection registrations where required |
| High | No two-factor authentication for staff accounts, which can view personal data and change platform settings | Add TOTP 2FA, at least for admin and super admin |
| Medium | Firefox and Safari not tested; no screen-reader testing | Run the e2e and QA suites in Firefox and WebKit (Playwright supports both); manual screen-reader pass |
| Medium | Rate-limit counters are in memory, so limits don't hold across several instances | Redis store, or run a single instance |
| Medium | The client's static host has no security headers by default | Configure the headers below on the host or CDN |
| Medium | Email (SMTP) and Cloudinary have only been tested with stand-ins | Smoke-test on staging with real accounts |
| Medium | No load test; regex search scans collections | Load test on staging; search index when data grows |
| Low | Moderate-impact Lighthouse items (font loading, preconnect) not measured | Run Lighthouse on staging |
| Low | No error tracking or uptime monitoring | Add Sentry or similar (hidden source maps are already generated) and uptime checks on `/api/v1/health` and `/api/v1/ready` |

## Recommendations before launch

1. **AI.** Run the live AI evaluation and have the results reviewed clinically. Until then, keep *AI features* switched off in Platform settings, or restrict them to staff.
2. **Non-English answers.** Enable non-English answer languages only after claim patterns for each language (or the back-translation check) are reviewed.
3. **Content.** Verify the published food data through the CMS review workflow.
4. **Legal.** Publish a privacy policy and terms of use, and link them from the footer, registration and the checker.
5. **Staff accounts.** Add 2FA for staff. Use the set-role command only from a secured host.
6. **Client headers.** Configure these on the client host (replace the API origin):
   ```
   Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: https://res.cloudinary.com https://api.example.org; connect-src 'self' https://api.example.org; frame-ancestors 'none'; base-uri 'self'; form-action 'self'
   Strict-Transport-Security: max-age=31536000; includeSubDomains
   X-Content-Type-Options: nosniff
   Referrer-Policy: strict-origin-when-cross-origin
   Permissions-Policy: camera=(), microphone=(), geolocation=()
   ```
   Don't deploy the `.map` files publicly. Upload them to your error tracker instead.
7. **Staging.** Run `npm run test:e2e` and `npm run test:qa` in CI on every change; add Firefox and WebKit projects.
8. **Spending.** Set `AI_DAILY_COST_LIMIT`, or the limit in Platform settings, before AI is enabled.
9. **Scaling.** For more than one API instance, add a shared rate-limit store, and serve uploads from Cloudinary rather than local disk.

## Changes made during the audit

- **Server, security and safety:**
  - `config/env.js`: production guards.
  - `modules/ai/ai.postprocess.js`: claim filter on all languages and the `unfiltered_language` warning.
  - `modules/ai/ai.controller.js`: guest retention added to the AI status response.
  - `server.js`: AI spending-limit warning.
- **Server, indexes:** `ai.model.js`, `user.model.js`, `vendor.model.js`, `audit.model.js`.
- **Server, tests:**
  - New `tests/security-audit.test.js` (12 tests).
  - New tests in `unit.test.js` and `ai.test.js`; updated AI status expectation.
- **Client, accessibility and layout:**
  - `styles.css` (secondary text colour), `Notice.jsx`, `DishCard.jsx`, `admin/ui/styles.js`.
  - Scrollable tables in six admin pages and the AI analysis page.
  - `SiteNav.jsx`: tablet breakpoint.
- **Client, privacy and performance:**
  - `AllergenChecker.jsx`: privacy notice and configured retention; new checker test.
  - Lazy images; `vite.config.js` (vendor chunks, hidden source maps).
- **Tooling:**
  - New `scripts/qa-audit.mjs` (`npm run test:qa`); `axe-core` added as a dev dependency.
  - vitest upgraded to 5; `.gitignore` entry for `qa-report.json`.
- **Docs:** this report; README.
