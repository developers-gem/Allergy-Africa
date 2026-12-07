# API documentation

The AllergyAfrica REST API serves the web client and can be used by other clients. This page covers the conventions. The full reference is the OpenAPI 3 document:

| Where | What |
| --- | --- |
| `https://api.allergyafrica.example/api/v1/docs` | Interactive explorer (Swagger UI) on the running API |
| `https://api.allergyafrica.example/api/v1/docs/openapi.json` | The OpenAPI document, served live |
| [`docs/api/openapi.json`](../api/openapi.json) | The same document, exported for this release (`npm run openapi:export -w server`): 214 paths, 275 operations |

`server/tests/openapi.test.js` checks the document against the real routes. `server/tests/security-audit.test.js` uses it to check that every protected operation refuses guests and that every admin operation refuses members. If you add a route, document it, or those tests fail.

## Base URL and versioning

- All endpoints are under `/api/v1`.
- Breaking changes go to `/api/v2`. Adding fields or endpoints is not a breaking change, so clients must ignore fields they don't know.

## Authentication

| Mechanism | Used for |
| --- | --- |
| `Authorization: Bearer <access token>` | Every signed-in request. Tokens are JWTs that last 15 minutes. The web client keeps them in memory only |
| `aa_refresh` cookie (`HttpOnly`, `Secure`, `SameSite=Strict`, path `/api/v1/auth`) | Web only. `POST /auth/refresh`, which returns a new access token and rotates the cookie, plus `/auth/logout`. These cookie endpoints also require the header `X-Requested-With: XMLHttpRequest` (CSRF protection) |
| Refresh token in the JSON body | Mobile app only. `POST /auth/mobile/register`, `/auth/mobile/login` and `/auth/mobile/refresh` return `{ data: { user, accessToken, refreshToken } }` and set no cookie; `/auth/mobile/refresh` and `/auth/mobile/logout` take `{ refreshToken }`. The app keeps the refresh token in the iOS Keychain / Android Keystore |

How sessions behave:

- **Sign-in:** `POST /auth/register` and `POST /auth/login` return `{ data: { user, accessToken } }` and set the cookie.
- **After a 401:** refresh once, then retry.
- **Reused refresh token:** the session is ended, because reuse means the token was stolen.
- **Instant invalidation:** a role change, suspension, password change or "sign out everywhere" invalidates existing tokens immediately. The server checks the account on every request.

Browsers can call the API only from the origins in `CORS_ORIGINS`, with `credentials: "include"`.

**One backend for web and mobile.** The mobile endpoints use the same accounts, sessions, rotation, reuse detection, rate limits and revocation as the web. A session started in the app shows up under *Account → Devices* on the website, and "sign out everywhere" ends it. Native apps send no `Origin` header, so they need no `CORS_ORIGINS` entry; a Flutter **web** build of the app does.

Details: [AUTHENTICATION.md](../AUTHENTICATION.md).

## Permissions

- **Every permission check happens on the server.** Hiding a button in the client is only a convenience.
- Endpoints under `/admin/…` need a staff permission. The role-to-permission matrix is in [ADMINISTRATION.md](../ADMINISTRATION.md) and in `server/src/config/permissions.js`.
- Responses:
  - `401` means not signed in, or the token is invalid or expired.
  - `403` means signed in but not allowed.
  - `404` is returned for records you may not see, so their existence isn't revealed.

## Requests

- JSON bodies (`Content-Type: application/json`), up to 100 kB. Image uploads use `multipart/form-data`.
- Every input is validated against a strict schema.
  - Unknown fields are rejected, and so are keys starting with `$` or containing `.`.
  - Fields the caller may not set (role, status) are refused.
- **Lists:** `?page=1&limit=20`, with `limit` at most 100. Some lists also take `sort` (for example `-createdAt,name`, allowed fields only), `q`, and filters documented per endpoint.

## Responses

```jsonc
// Single record
{ "data": { … } }
// List
{ "data": [ … ], "meta": { "page": 1, "limit": 20, "total": 134, "totalPages": 7 } }
// Error (every error has this shape)
{ "error": { "code": "VALIDATION_ERROR", "message": "…", "details": [ { "location": "body", "path": "email", "message": "…" } ], "requestId": "…" } }
```

Every response has an `X-Request-Id` header, and every error body repeats it. Quote it when reporting a problem: it finds the matching entry in the server log.

**Common error codes**

| Status | Codes |
| --- | --- |
| 400 | `VALIDATION_ERROR`, `BAD_REQUEST` |
| 401 | `UNAUTHORIZED`, `TOKEN_EXPIRED`, `TOKEN_INVALID`, `REFRESH_TOKEN_REUSED` |
| 403 | `FORBIDDEN`, `CORS_ORIGIN_DENIED`, `REGISTRATION_CLOSED`, `EMAIL_NOT_VERIFIED` |
| 404 | `NOT_FOUND`, `ROUTE_NOT_FOUND` |
| 409 | `CONFLICT`, `DUPLICATE`, `VERSION_CONFLICT` (someone else saved first: reload and retry) |
| 413 | `PAYLOAD_TOO_LARGE` |
| 423 | `ACCOUNT_LOCKED`: temporarily locked after failed sign-ins |
| 429 | `RATE_LIMITED`, with a `Retry-After` header |
| 502 / 503 / 504 | `AI_NOT_CONFIGURED`, `AI_DISABLED`, `AI_BUDGET_EXCEEDED`, `AI_UNAVAILABLE`, `AI_TIMEOUT`, `AI_BAD_OUTPUT`; `/ready` answers 503 while the database is unreachable |

Unexpected errors return 500 with a generic message. Stack traces and internal details never reach clients.

## Rate limits

Limits are counted per client IP address, or per account once signed in. The `RateLimit` and `RateLimit-Policy` headers (IETF draft-7) show what remains.

| Scope | Limit |
| --- | --- |
| Everything under `/api` | 600 per 15 minutes per IP address |
| Sign-in | 20 per 15 minutes per IP address, plus a per-account limit; accounts lock after 5 wrong passwords |
| Registration | 10 per hour per IP address |
| Email-sending endpoints | 10 per hour per IP address and 3 per hour per email address |
| AI requests | 10 per hour for guests (per IP address) and 40 per hour per account; configurable |
| Uploads | 20 per hour |
| Other writes | 120 per hour |

## Endpoint groups

**Public** operations need no sign-in, although some behave differently when you are signed in.

| Group | Operations | Public | Examples |
| --- | ---: | ---: | --- |
| System | 3 | 3 | `GET /health`, `GET /ready`, `GET /sitemap.xml` |
| Auth | 15 | 10 | `POST /auth/register`, `/auth/login`, `/auth/refresh`, `/auth/mobile/login`, `/auth/mobile/refresh`, `/auth/verify-email`, `/auth/forgot-password` |
| Account | 10 | 0 | `GET/PATCH /users/me`, avatar, password, email, sessions, deactivation |
| Personal dashboard | 8 | 0 | `GET /users/me/dashboard`, allergy profile, saved items |
| Dishes, ingredients, allergens, cuisines, articles, reference | 12 | 12 | `GET /dishes?q=&allergen=&country=`, `GET /dishes/{slug}` |
| Languages | 6 | 6 | `GET /languages`, `GET /languages/{code}`, phrases, dish and ingredient names |
| AI | 12 | 1 | `POST /ai/analyze` (guests allowed), AI history, community AI help |
| Community | 20 | 5 | Questions, answers, comments, votes, reports |
| Notifications | 6 | 0 | List, unread count, preferences |
| Vendors | 8 | 4 | Public directory, feedback, reports |
| Vendor dashboard | 20 | 0 | Owners manage listings, dishes and photos |
| Platform | 2 | 1 | `GET /settings/public`, `POST /feedback` |
| Admin, content admin, language admin, vendor admin, community moderation | 150 | 0 | Staff areas. Each needs specific permissions |

### AI output contract

`POST /ai/analyze` returns allergens with a likelihood and a source:

- `database` means the allergen was found in the reference data;
- `ai_inferred` means the model inferred it.

The response also contains:

- warnings: a fixed list that is always included, plus warnings specific to the answer;
- the database records used;
- a disclaimer;
- metadata: model, prompt version and latency.

**The API never states that a dish is safe.** The server removes any such claim from AI text and reports how many were removed in `meta.safetyClaimsRemoved`. Answers in languages other than English carry an extra warning, because the automatic filter can't fully read them. Clients must show the warnings and the disclaimer.

## Health and operations

| Endpoint | Use | Response |
| --- | --- | --- |
| `GET /api/v1/health` | Liveness and restart probe. Cheap; makes no database call | `{ status: "ok", uptime, version, release }` |
| `GET /api/v1/ready` | Load balancer and uptime monitoring. Pings the database with a 2-second limit | `200 { status: "ready", database: true, ai, release }`, or `503` when not ready |
| `GET /api/v1/sitemap.xml` | Search engines. Lists the public pages under `APP_URL`, cached for 1 hour | XML |
