# Environment variable guide

All configuration comes from environment variables:

- **API:** validated when the server starts (`server/src/config/env.js`). In production it refuses to start with an unsafe value, and the error names the variable.
- **Web client:** read at **build time** (`VITE_*`). Every one of these is public, because it ends up in JavaScript that anyone can download.

**Secrets**

- Values marked 🔒 are secrets. Keep them only in the API platform's secret store, or in a password manager for the people who need them.
- Never put them:
  - in the repository or in `.env` files committed to it (these are git-ignored);
  - in `VITE_*` variables;
  - in tickets, chat, screenshots or documentation.
- Give each environment (staging, production) its **own** values.
- Rotate a value immediately if it may have leaked. See [Rotating secrets](#rotating-secrets).

Templates: `server/.env.example` and `client/.env.example`, for local development.

## API server (run time)

### Core

| Variable | Required | Production value | Notes |
| --- | --- | --- | --- |
| `NODE_ENV` | yes | `production` | Switches on the production safety checks, Secure cookies and rate limits |
| `PORT` | no | set by the platform | Default 4000 |
| `MONGODB_URI` 🔒 | yes | `mongodb+srv://allergyafrica-api:…@….mongodb.net/allergy-africa?retryWrites=true&w=majority` | Atlas user with `readWrite` on this database only. Must be a replica set (Atlas always is) |
| `RELEASE` | recommended | the commit SHA or tag | Shown by `/api/v1/health`, logged at start-up, attached to error reports. The Docker image sets it from `--build-arg RELEASE` |
| `LOG_LEVEL` | no | `info` | `debug` only briefly, when investigating |
| `TRUST_PROXY_HOPS` | no | `1` | Number of reverse proxies in front of the API. Use `2` if a CDN proxies `api.` in front of the platform's load balancer. A wrong value breaks rate limiting by IP |

### Web origins and sign-in

| Variable | Required | Production value | Notes |
| --- | --- | --- | --- |
| `APP_URL` | yes | `https://www.allergyafrica.example` | The site's public origin: links in emails and sitemap URLs. Must be HTTPS |
| `CORS_ORIGINS` | yes | `https://www.allergyafrica.example` | Comma-separated browser origins allowed to call the API. HTTPS only; no wildcards. Add the apex if you serve the site there too |
| `JWT_ACCESS_SECRET` 🔒 | yes | 48+ random bytes, e.g. `openssl rand -base64 48` | Signs 15-minute access tokens. Placeholder-looking values are refused. Changing it signs everyone out within 15 minutes; refresh sessions continue |
| `JWT_ACCESS_TTL` | no | `15m` | |
| `REFRESH_TOKEN_TTL_DAYS` | no | `30` | Sign-in sessions; each refresh rotates the token |
| `COOKIE_SECURE` | no | leave unset | Defaults to `true` in production; `false` is refused |
| `RATE_LIMIT_ENABLED` | no | leave unset | Defaults to on in production; `false` is refused |
| `REQUIRE_EMAIL_VERIFICATION` | no | `true` | Members must confirm their email before posting or listing a business |

### Email

| Variable | Required | Production value | Notes |
| --- | --- | --- | --- |
| `EMAIL_TRANSPORT` | yes | `smtp` | `log` (prints emails to the log) is refused in production |
| `SMTP_URL` 🔒 | yes | `smtps://USER:PASSWORD@smtp.provider.example:465` | Includes the SMTP password. URL-encode special characters in the user name and password |
| `EMAIL_FROM` | yes | `AllergyAfrica <no-reply@allergyafrica.example>` | An address on the domain verified with your provider (SPF and DKIM) |

### Image storage

| Variable | Required | Production value | Notes |
| --- | --- | --- | --- |
| `STORAGE_DRIVER` | yes | `cloudinary` | `local` needs `UPLOAD_DIR` on a persistent volume, and only works with one instance |
| `CLOUDINARY_CLOUD_NAME` | with cloudinary | your cloud name | |
| `CLOUDINARY_API_KEY` | with cloudinary | | |
| `CLOUDINARY_API_SECRET` 🔒 | with cloudinary | | |
| `CLOUDINARY_FOLDER` | no | `allergy-africa` | Prefix for all uploads |
| `UPLOAD_DIR` | with local | e.g. `/data/uploads` | Absolute path on a persistent volume |
| `MEDIA_BASE_URL` | no | `/api/v1/media` | Local driver only |

### AI

| Variable | Required | Production value | Notes |
| --- | --- | --- | --- |
| `AI_PROVIDER` | no | `lovable` or `openai_compatible` | |
| `AI_GATEWAY_BASE_URL` | with `openai_compatible` | e.g. `https://openrouter.ai/api/v1` | HTTPS only. Defaults to the Lovable gateway for `lovable` |
| `AI_GATEWAY_API_KEY` 🔒 | to enable AI | a production-only key with a provider spending limit | Leave empty to run without AI (the checker says AI is unavailable) |
| `AI_MODEL` | with a key | a model with strict JSON-schema output | Re-run `npm run ai:eval -w server` after any change |
| `AI_TIMEOUT_MS` | no | `45000` | |
| `AI_MAX_OUTPUT_TOKENS` | no | `6000` | Caps the cost of each request |
| `AI_PRICE_INPUT_PER_MILLION`, `AI_PRICE_OUTPUT_PER_MILLION` | with `openai_compatible` | your model's prices | Without them, costs are recorded as unknown and the daily cap cannot apply |
| `AI_PRICE_CURRENCY` | no | `USD` | |
| `AI_DAILY_COST_LIMIT` | **yes in practice** | your daily budget, e.g. `20` | AI calls stop once this has been spent in the last 24 hours. A super admin can override it in Platform settings. `0` means no cap, and the server warns about that at start-up |
| `AI_RATE_LIMIT_GUEST_PER_HOUR` | no | `10` | Per IP address |
| `AI_RATE_LIMIT_USER_PER_HOUR` | no | `40` | Per account |
| `AI_GUEST_HISTORY_DAYS` | no | `30` | Retention of guests' saved checks. The privacy notice shows this value |
| `AI_USAGE_LOG_DAYS` | no | `365` | Retention of AI usage and cost records (no question text) |

### Monitoring

| Variable | Required | Production value | Notes |
| --- | --- | --- | --- |
| `SENTRY_DSN` | recommended | the Node project's DSN | Server error reports, with personal data removed. Blank disables reporting |
| `SENTRY_ENVIRONMENT` | no | `production` | Defaults to `NODE_ENV` |

### Push notifications (mobile app)

All three or none. Blank turns push off; in-app notifications still work.

| Variable | Required | Production value | Notes |
| --- | --- | --- | --- |
| `FCM_PROJECT_ID` | no | your Firebase project ID | |
| `FCM_CLIENT_EMAIL` | no | the service account's email | Service account with the *Firebase Cloud Messaging API Admin* role |
| `FCM_PRIVATE_KEY` | no | the service account's private key | **Secret.** Keep it in the host's secret store, never in Git. `\n` escapes on one line are accepted |

The mobile app needs the matching Firebase app identifiers at build time (`--dart-define=FIREBASE_…`, see [mobile/README.md](../../mobile/README.md#push-notifications)). Those are client identifiers, not secrets.

## Web client (build time)

These are public, so **never put a secret in a `VITE_*` variable**. They are set in the static host's build settings and take effect at the next build.

| Variable | Required | Production value | Notes |
| --- | --- | --- | --- |
| `VITE_SITE_URL` | yes (the build fails without it) | `https://www.allergyafrica.example` | Origin only, with no trailing slash. Used for canonical links, link previews and robots.txt |
| `VITE_API_URL` | yes | `https://api.allergyafrica.example/api/v1` | Also added to the CSP `connect-src` and `img-src` |
| `VITE_LEGAL_ENTITY` | yes (the build fails without it) | legal name of the operator | Named as data controller in the privacy notice |
| `VITE_LEGAL_CONTACT_EMAIL` | yes (the build fails without it) | `privacy@allergyafrica.example` | A monitored mailbox for data-protection requests |
| `VITE_LEGAL_ADDRESS` | recommended | postal address | Some laws require one |
| `VITE_LEGAL_UPDATED` | recommended | `YYYY-MM-DD` | Shown as "Last updated" |
| `VITE_LEGAL_APPROVED` | — | `true` only after legal review | Until then, the legal pages say they are under review |
| `VITE_SENTRY_DSN` | recommended | the browser project's DSN | DSNs are designed to be public. Its host is added to the CSP |
| `VITE_RELEASE` | recommended | commit SHA | Matches the source maps uploaded to Sentry |
| `VITE_ALLOW_INCOMPLETE_LEGAL` | never in production | — | Lets automated tests build without legal details |
| `DEV_API_PROXY_TARGET` | development only | — | Where `vite dev` and `vite preview` forward `/api` |

## Scripts that read the same variables

These run with the API's variables: in a one-off job, or in the container from `/app/server`.

| Script | Purpose |
| --- | --- |
| `npm run preflight -w server [-- --email-to you@…]` | Checks configuration, database, indexes, data, the super admin, SMTP, storage and AI settings. Prints no secrets |
| `npm run seed -w server` | Inserts missing reference data and runs data migrations. Safe to re-run |
| `npm run db:indexes -w server [-- --apply]` | Verifies, or builds, the declared indexes |
| `npm run db:backup -w server`, `npm run db:restore -w server` | See [DATABASE-BACKUP.md](DATABASE-BACKUP.md) |
| `npm run set-role -w server -- <email> <role>` | See [ADMIN-SETUP.md](ADMIN-SETUP.md) |
| `npm run ai:eval -w server` | Live AI evaluation. Calls the model, so it costs a little |

## Rotating secrets

| Secret | How to rotate | Effect on users |
| --- | --- | --- |
| `JWT_ACCESS_SECRET` | Set a new random value and redeploy | Access tokens become invalid; browsers refresh them silently. No one is signed out |
| Session compromise (all users) | A super admin signs out users in Administration → Users, or for everyone: run `db.sessions.deleteMany({})` and `db.refreshtokens.deleteMany({})` in Atlas | Everyone signs in again |
| `MONGODB_URI` password | In Atlas, add a new password to the database user (or create a second user), update the secret, redeploy, then remove the old one | None |
| `SMTP_URL` | Create a new SMTP credential, update, redeploy, revoke the old one | None |
| `CLOUDINARY_API_SECRET` | Generate a new API key pair in Cloudinary, update, redeploy, deactivate the old one | None |
| `AI_GATEWAY_API_KEY` | Create a new key, update, redeploy, revoke the old one | None |
| Sentry DSN | Revoke the client key in Sentry and create a new one; rebuild the client | None |

After any rotation, run preflight.

If a secret was committed to Git, rotating it is mandatory. Removing it from history does not make it safe again.
