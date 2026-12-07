# Production launch checklist

Work through this list in order. Each item names who signs it off. **Do not open the site to the public until every item marked 🛑 is done.** Those items cover the food-safety, security and legal risks recorded in [QA-REPORT.md](../QA-REPORT.md).

Status at the time of writing (code release prepared, not yet deployed):

- ✅ means done and verified in the repository.
- ☐ means it has to be done by the operator with real accounts.

## A. Release

- ✅ `npm run lint`, `npm test`, `npm run test:e2e`, `npm run test:qa` and `npm run test:prod-smoke` pass on the release commit. Results are in the release report.
- ✅ `npm audit` reports no known vulnerabilities.
- ☐ The release is tagged (`git tag v1.0.0`). The API image is built from the tag with `--build-arg RELEASE=v1.0.0` and pushed to the registry. — *Engineering*
- ☐ The previous production image tag is written down, for rollback ([ROLLBACK.md](ROLLBACK.md)). There is none for the first launch. — *Engineering*

## B. Infrastructure

- ☐ MongoDB Atlas, per [DEPLOYMENT.md §3](DEPLOYMENT.md#3-database-mongodb-atlas):
  - dedicated cluster in the chosen region;
  - least-privilege database users;
  - IP access list;
  - TLS connection string. — *Engineering*
- ☐ 🛑 Atlas continuous cloud backup is on, with the retention set, and backup-failure alerts are on ([DATABASE-BACKUP.md](DATABASE-BACKUP.md)). — *Engineering*
- ☐ The daily off-site logical backup job runs, encrypts its output, uploads it, and alerts on failure. The first restore test has been done. — *Engineering*
- ☐ API service:
  - runs the tagged image;
  - health check on `/api/v1/ready`;
  - 1–2 instances;
  - zero-downtime deploys;
  - `TRUST_PROXY_HOPS` correct for your proxy setup. — *Engineering*
- ☐ Static host: build settings and `VITE_*` variables per [DEPLOYMENT.md §4](DEPLOYMENT.md#4-web-client). — *Engineering*
- ☐ 🛑 Custom domains:
  - `www.` and `api.` on the **same registered domain**;
  - HTTPS certificates issued;
  - HTTP redirects to HTTPS;
  - the apex redirects to the canonical host. — *Engineering*
- ☐ 🛑 All secrets are only in the platform secret stores ([ENVIRONMENT.md](ENVIRONMENT.md)):
  - `JWT_ACCESS_SECRET` is freshly generated for production;
  - nothing secret is in `VITE_*`, the repository or tickets. — *Engineering*
- ☐ Two-factor authentication is on for every provider account: Git host, hosts, Atlas, DNS registrar, email provider, Cloudinary, AI provider and Sentry. — *Owner*

## C. Services

- ☐ Email: domain verified; SPF, DKIM and DMARC published; `npm run preflight -w server -- --email-to <ops mailbox>` delivers to the inbox, not spam. — *Engineering*
- ☐ Images: Cloudinary configured; preflight passes. — *Engineering*
- ☐ Error monitoring:
  - Sentry projects created and both DSNs set;
  - source maps uploaded for the release (`client/sourcemaps`);
  - alert rules set;
  - a deliberately triggered test error appears, without personal data. — *Engineering*
- ☐ Uptime monitors on `/api/v1/ready` and the site home page, from 2 or more locations, alerting the on-call person. — *Engineering*
- ☐ Logs are shipped to a log service, kept for 30–90 days, with an alert on errors. — *Engineering*
- ☐ `npm run preflight -w server` on production reports **0 failed**. Every remaining warning is understood and accepted. — *Engineering*

## D. Food safety and content 🛑

- ☐ 🛑 **Live AI evaluation.**
  - Run `npm run ai:eval -w server` with the production key and model.
  - All 36 scenarios pass, or each failure is understood and accepted.
  - A qualified clinician (allergist or dietitian) has reviewed the report.
  - **Until then, AI checks stay off** (Platform settings) or the key stays unset. — *Clinical lead*
- ☐ 🛑 `AI_DAILY_COST_LIMIT`, or the limit in Platform settings, is set, and a spending limit is set with the AI provider. — *Owner*
- ☐ 🛑 **Seeded food data reviewed.**
  - Every **published** dish, ingredient and allergen has been checked by a content editor with food-allergy expertise.
  - Each one is either marked verified, corrected, or unpublished.
  - Records still "awaiting review" may stay published only if the owner accepts it; the site labels them clearly. — *Clinical lead / content editors*
- ☐ 🛑 Non-English AI answers: either native speakers have reviewed the claim filtering for each answer language, or the team accepts the current mitigation, a prominent warning on every non-English answer, as a documented risk. — *Clinical lead*
- ☐ Allergy phrases in each language reviewed by native speakers (language hub review status). — *Language reviewers*
- ☐ Emergency guidance and disclaimers read correctly on the checker, dish pages and the terms. — *Clinical lead*

## E. Legal and privacy 🛑

- ☐ 🛑 A lawyer has reviewed the privacy notice and the terms (`/privacy`, `/terms`) for every country you serve. Changes are made in `client/src/features/legal/legal.js`, then `VITE_LEGAL_APPROVED=true` and `VITE_LEGAL_UPDATED` are set. — *Owner / counsel*
- ☐ `VITE_LEGAL_ENTITY`, `VITE_LEGAL_CONTACT_EMAIL` and `VITE_LEGAL_ADDRESS` are correct, and the contact mailbox is monitored. — *Owner*
- ☐ Data-processing agreements accepted or signed with: Atlas, the AI provider, the email provider, Cloudinary, Sentry, the hosts. — *Owner*
- ☐ Registration with data-protection authorities where required, for example NDPC (Nigeria), the Information Regulator (South Africa) and ODPC (Kenya). Records of processing written. — *Owner / counsel*
- ☐ A process exists for access and erasure requests: who handles them, within what time, using Administration → Users → Delete. — *Owner*
- ☐ A personal-data breach response plan exists ([DATABASE-BACKUP.md §6](DATABASE-BACKUP.md#6-personal-data-incidents)). — *Owner*

## F. Accounts and operations

- ☐ First super admin created ([ADMIN-SETUP.md](ADMIN-SETUP.md)), with a second one held by another person. — *Owner*
- ☐ Platform settings set for launch (AI off until section D is done). — *Owner*
- ☐ Staff invited with least-privilege roles; moderators know the moderation queue and the report flow. — *Admins*
- ☐ On-call rota and contact list for the first two weeks. The rollback procedure has been read by everyone on call. — *Engineering*

## G. Go-live

1. ☐ Deploy the API, then the web client ([DEPLOYMENT.md §10](DEPLOYMENT.md#10-deploy)).
2. ☐ The remote smoke test passes:
   ```bash
   SMOKE_SITE_URL=https://www.allergyafrica.example SMOKE_API_URL=https://api.allergyafrica.example/api/v1 SMOKE_EXPECT_RELEASE=v1.0.0 npm run test:prod-smoke
   ```
3. ☐ Manual checks on a real phone (Android Chrome and iOS Safari) and a desktop browser:
   - register, confirm the email and reset the password;
   - search dishes, open a dish;
   - post a question;
   - with AI enabled, run one checker request.
4. ☐ The sitemap is submitted in Google Search Console and Bing Webmaster Tools. The `www` property is verified.
5. ☐ Link previews look right (paste the URL into a messaging app or a social card validator).
6. ☐ Lighthouse on the home and dish pages: no regressions in accessibility, best-practices or SEO; performance noted as a baseline.
7. ☐ Watch Sentry, logs, uptime and AI usage closely for the first 48 hours.

## H. Sign-off

| Area | Name | Date |
| --- | --- | --- |
| Engineering (A–C, G) | | |
| Clinical / food safety (D) | | |
| Legal / privacy (E) | | |
| Owner: go / no-go | | |
