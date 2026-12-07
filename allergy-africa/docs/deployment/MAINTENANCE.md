# Post-launch maintenance

Routine work that keeps AllergyAfrica safe, secure and affordable once it is live, followed by the improvements to plan next.

## Routine

### Daily during the first two weeks, then weekly

- **Sentry:** go through new issues and assign each one. Every server 5xx has a request ID that leads to the log entry.
- **Administration → AI usage:**
  - spend against the daily cap;
  - failure rate (timeouts, bad output);
  - the share of answers where safety claims were removed;
  - readers' 👍/👎 feedback on answers.
- **Moderation:**
  - community queue and reports (Administration → Community);
  - vendor reports;
  - user feedback.

  Aim to handle reports about allergen information within one working day.
- **Logs:** error rate and rate-limit hits (429s). A sudden rise in 429s can mean abuse, or `TRUST_PROXY_HOPS` set wrongly after an infrastructure change.

### Weekly

- Check that the off-site backup job ran and that the newest backup file is a plausible size.
- Atlas Performance Advisor: slow queries and suggested indexes. Add a suggested index in the model, not by hand, so the code and the database stay in sync. Then deploy and run `npm run db:indexes`.
- Uptime monitor report: any outages, and their cause.

### Monthly

- **Dependencies:**
  1. Run `npm audit` and `npm outdated`.
  2. Apply security fixes straight away, and minor updates monthly. Enabling Dependabot or Renovate is recommended.
  3. Run the full test suite (`npm test`, `test:e2e`, `test:qa`, `test:prod-smoke`) before deploying.
  4. Rebuild the Docker image so it picks up base-image security patches (`node:22-bookworm-slim`).
- **Content:**
  - Review the verification queue: dishes, ingredients and allergens still "awaiting review".
  - Review translations flagged by readers and community answers flagged as myths or safety claims.
- **Access review:**
  - Staff roles in Administration → Roles & permissions: remove people who no longer need access.
  - Provider accounts (hosts, Atlas, email, Cloudinary, AI, Sentry, DNS): the same review.
- **Costs:**
  - AI spend per day and per model, compared with the budget;
  - Atlas tier usage;
  - email volume;
  - Cloudinary storage and bandwidth.

### Quarterly

- **Restore test** ([DATABASE-BACKUP.md §4](DATABASE-BACKUP.md#4-test-restores-quarterly)) and **rollback rehearsal** on staging ([ROLLBACK.md](ROLLBACK.md#rehearse)).
- **Re-run the AI evaluation** (`npm run ai:eval -w server`) with the production model. Have a clinician review any change in results. Always do this before:
  - changing `AI_MODEL`;
  - changing the provider;
  - changing the prompt (`promptVersion` in the AI module).
- **Rotate long-lived credentials:**
  - SMTP;
  - Cloudinary;
  - the AI key;
  - the Atlas database user password.
  
  See [ENVIRONMENT.md](ENVIRONMENT.md#rotating-secrets).
- **Privacy:**
  - Check that retention matches the privacy notice: guest AI checks (`AI_GUEST_HISTORY_DAYS`), usage logs (`AI_USAGE_LOG_DAYS`) and backup lifecycle rules.
  - Check that data-subject requests were answered on time.
- **Accessibility and search:**
  - Run `npm run test:qa` and Lighthouse on key pages.
  - Check Search Console for crawl errors and for pages marked as soft 404s.

### Yearly

- Legal review of the privacy notice and terms: laws and data practices change. Update `VITE_LEGAL_UPDATED` whenever the texts change.
- Renew provider agreements (DPAs) and check data-protection registrations.
- Penetration test, or an external security review, before major releases or once a year.
- Move to the next Node.js LTS release before the current one reaches end of life (Node 22 ends in April 2027). Update the `engines` field, the Dockerfile and CI.

## Changing things safely

| Change | Steps |
| --- | --- |
| A new environment variable | Add it to `server/src/config/env.js`, both `.env.example` files and [ENVIRONMENT.md](ENVIRONMENT.md). Set it on the platform **before** deploying the code that needs it |
| A new index on a large collection | Build it before the release that uses it (`npm run db:indexes -- --apply` against production, or create it in Atlas). Atlas builds indexes without blocking reads and writes |
| A data migration | Make it idempotent and add it to the seed migrations (`server/seed/index.js`). Test it on a restored copy of production (`db:restore --to …`). Take a backup right before running it |
| AI model or prompt | Run the evaluation, get clinical review, then roll out with AI usage watched closely for 48 hours |
| New third-party service | Check that it is needed, update the CSP (`client/build/deployFiles.js`) and the privacy notice's list of providers, and sign a DPA |
| Permissions | Change `server/src/config/permissions.js` and the matrix in [ADMINISTRATION.md](../ADMINISTRATION.md); `rbac.test.js` and `security-audit.test.js` must pass |

## Recommended next improvements

These are in priority order. Items 1–4 come from the open risks in [QA-REPORT.md](../QA-REPORT.md).

1. **Two-factor sign-in (TOTP) for staff accounts**, then optional for members. Staff can see personal data and change platform settings.
2. **Shared rate-limit store** (Redis, or the MongoDB store for `express-rate-limit`) before running more than two API instances. Without it, each instance counts separately.
3. **Language-specific safety-claim filters.** Patterns reviewed by native speakers for each answer language, or an English back-translation that is checked before the answer is shown. Until then, non-English answers carry a warning.
4. **Firefox and Safari in CI.** Add Playwright `firefox` and `webkit` projects to the e2e and QA suites. Test with screen readers (NVDA, VoiceOver, TalkBack).
5. **Pre-rendering for search engines.**
   - Today the site is a single-page app. Google renders it, but other crawlers and link previews see only the site-wide title and description.
   - Pre-render public pages: dishes, ingredients, allergens, articles.
   - Or add per-page Open Graph tags through a small edge function.
6. **Self-service data export and account deletion** for members. Today deletion goes through the operator, as stated in the privacy notice.
7. **Load test** (for example k6) on staging: browsing, search and AI under expected peak traffic. Then tune instance size and Atlas tier.
8. **Search index.** Move dish and ingredient search from regular-expression scans to Atlas Search once the catalogue passes about 100,000 records.
9. **HTTP caching for public reference data.** A short `Cache-Control` plus CDN caching on `/dishes`, `/ingredients` and `/allergens` responses.
10. **Status page and incident communication**, for example a hosted status page linked from the footer.
