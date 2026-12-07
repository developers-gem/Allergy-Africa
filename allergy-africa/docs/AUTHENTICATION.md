# Authentication & user management

This document covers how accounts, sessions and permissions work in Allergy Africa (Phase 3). Code lives in `server/src/modules/{auth,users,admin,audit}`, `server/src/middleware/{auth,rateLimit}.js` and `client/src/features/{auth,account,admin}`.

## Roles

| Role | Who | Can additionally… |
| --- | --- | --- |
| Guest (not signed in) | Anyone | Browse dishes, allergens, languages, vendors and Q&A; use the AI checker (rate-limited per IP) |
| `user` | Registered members | Manage their profile; keep and delete their AI check history; ask, answer, comment, vote, save and report in the community (after confirming their email); register businesses in the vendor directory and manage them from `/vendor-dashboard` (after confirming their email) |
| `vendor` | Businesses | Same vendor dashboard as `user` (ownership is checked on every route); the role marks business accounts |
| `content_editor` | Content team | Create, edit, publish and review food-knowledge content (`/admin/content`); add and edit translations; review translations in languages they are assigned to (`/admin/languages`); check vendors' dish ingredient and allergen statements (`vendor:verify_claims`, `/admin/vendors`) |
| `language_reviewer` | Translators and language reviewers | Add and edit translations and allergy phrases; review translations in languages they are assigned to, and record native-speaker verification if assigned as a native speaker (see [LANGUAGE-HUB.md](LANGUAGE-HUB.md)) |
| `moderator` | Community team | Handle user feedback (`feedback:manage`, `/admin/feedback`) and the combined report list (`/admin/reports`). Moderate the community (`moderation:manage`, `/admin/community`): approve, reject, remove, restore, edit with a reason, lock, flag misinformation, handle reports, and put members below them on pre-moderation or suspend them from posting; approve, reject and suspend vendor listings, verify business identity, triage vendor reports and moderate vendor feedback (`vendor:verify`) |
| `admin` | Staff | Everything above, plus manage users below admin, edit any vendor listing and manage featured vendors (`vendor:manage_any`), check dish statements (`vendor:verify_claims`), permanently delete food-knowledge records, view the audit log and AI usage, cost and feedback (`ai:view`, `/admin/ai`), manage languages, dialects and language reviewers (`language:manage`), see and delete stored AI checks (`ai:manage`, views audited), invite accounts, send announcements (`notification:send`), view the dashboard's daily report (`analytics:view`) and read platform settings (`settings:view`). See [ADMINISTRATION.md](ADMINISTRATION.md) |
| `super_admin` | Owners | Everything, including granting and removing admin roles (`user:assign_privileged_role`), deleting accounts (`user:delete`) and changing platform settings (`system:configure`) |

The permission matrix is `server/src/config/permissions.js`. Routes check **permissions** (`authorizePermission("user:manage")`) or, for whole areas, **roles** (`authorizeRole("admin", "super_admin")`). Ownership is checked in services (`canModify`). The client receives the user's `permissions` array only to decide what to show; the server enforces every check.

### Middleware

| Middleware | Purpose |
| --- | --- |
| `authenticateUser` | Requires a valid access token. Loads the user and session from the database on every request, so suspensions, role changes and revoked sessions take effect immediately |
| `optionalAuthentication` | Same, but guests continue as `req.user = null`. An *invalid* token still fails, rather than silently becoming a guest |
| `authorizeRole(...roles)` | Allows only the listed roles. Unknown role names throw at startup |
| `authorizePermission(permission)` | Checks the permission matrix |
| `authorizeAnyPermission(...permissions)` | Allows any one of the listed permissions (used for pages shared by several staff roles; each block or action then checks its own permission) |
| `requireVerifiedEmail` | Blocks content creation until the email is confirmed (`REQUIRE_EMAIL_VERIFICATION`) |
| `rateLimit(config, options)` / `createRateLimiters` | Rate limiting with the API's error format (see below) |

### Community standing and account suspension

These are separate. **Community standing** (`user.community`: active, pre-moderated or suspended from posting, optionally until a date) is set by moderators, only for members ranked below them; a suspended member can still sign in, read and save. **Account suspension** (`user.status`, no sign-in) is set only by admins in `/admin/users`. See [COMMUNITY.md](COMMUNITY.md).

### Admin hierarchy rules

- Viewing a member's private personal data (allergy profile, reaction details, location) needs `user:manage`, follows the rules below, requires a written reason and is audited each time (`admin.personal_data_viewed`). See [PERSONAL-DASHBOARD.md](PERSONAL-DASHBOARD.md).
- Nobody can change their own role or status through the admin API.
- An admin can manage only users ranked strictly below them (user, vendor, content editor, moderator).
- Only a super admin can grant `admin` or `super_admin`, or act on another admin.
- The last active super admin cannot deactivate their own account.
- Only a super admin can delete an account. Deletion anonymises the record and erases personal data (see [ADMINISTRATION.md](ADMINISTRATION.md#users)); a deleted, suspended or deactivated account cannot sign in.
- Staff can create an account by invitation: no password is set; the person chooses one through an emailed link valid for 72 hours (`RESET_PASSWORD` token).
- When *New sign-ups* is switched off in platform settings, `POST /auth/register` returns `403 REGISTRATION_CLOSED`.
- A role change, suspension or admin sign-out increments the user's `tokenVersion`, so their existing access tokens stop working at once.

The first super admin is created from the command line, because no API can safely do it. The account must already exist:

```bash
npm run set-role -w server -- owner@example.com super_admin
```

## Tokens and sessions

| | Access token | Refresh token |
| --- | --- | --- |
| Format | JWT (HS256), claims `sub`, `role`, `tv` (token version), `sid` (session), `jti` | 32 random bytes (base64url) |
| Lifetime | `JWT_ACCESS_TTL`, default 15 min | `REFRESH_TOKEN_TTL_DAYS`, default 30 days (per session) |
| Client storage | Memory only (never localStorage) | Web: `aa_refresh` cookie: `HttpOnly; SameSite=Strict; Path=/api/v1/auth; Secure` in production. Mobile app: iOS Keychain / Android Keystore-backed secure storage |
| Server storage | None | SHA-256 hash only (`RefreshToken.tokenHash`) |

- **Sessions.** Each sign-in creates a `Session` (one per device or browser) with its user agent, IP and last-used time. Every access token carries its session id. A request is accepted only if the session is live, the user is active and `tokenVersion` matches.
- **Rotation.** Every `POST /auth/refresh` revokes the presented token and issues a new one.
- **Reuse detection.** Presenting an already-rotated token is treated as theft, and the whole session is revoked. One exception: within 30 seconds of a rotation (`REFRESH_REUSE_GRACE_MS`), if the old token's successor has not been used yet, the request continues from the successor. This covers responses the browser never received (fast reloads, closed tabs) and two tabs refreshing at once. Concurrent refreshes are serialised by a conditional update, so there is only ever one live token per session.
- **Revocation:**
  - sign out (this session);
  - sign out everywhere;
  - sign out one device, or all other devices, from *Account → Devices*;
  - password change (other sessions);
  - password reset, deactivation, suspension, or an admin signing the user out (all sessions).
  - Each user has at most 10 active sessions; beyond that, the least recently used is revoked.
- **CSRF.** The cookie is only sent to `/api/v1/auth` with `SameSite=Strict`. The cookie endpoints also require `X-Requested-With: XMLHttpRequest`, which cross-site forms cannot send, plus an allowed `Origin`. All other endpoints use bearer tokens, which browsers never attach automatically.

## Passwords

- bcrypt with cost 12.
- Rules: 10 or more characters, at most 72 bytes (bcrypt ignores anything longer, so longer input is rejected rather than silently truncated), not one of the most common passwords, and at least 4 distinct characters.
- Sign-in errors never say whether the email or the password was wrong. Unknown emails are compared against a dummy hash so response timing matches.
- Account status (suspended or deactivated) is revealed only after the correct password.

## Email flows

All emailed links carry a single-use token: 32 random bytes, stored only as a SHA-256 hash, and consumed atomically. Issuing a new link invalidates earlier unused links for the same purpose.

| Flow | Link | Lifetime | Notes |
| --- | --- | --- | --- |
| Verify email | `/verify-email?token=` | 24 h | Sent on registration; can be resent (3 per hour). Unverified users can browse and use AI, but not post |
| Reset password | `/reset-password?token=` | 60 min | `POST /auth/forgot-password` always answers 202 and sends in the background, so the response doesn't reveal whether an account exists. A reset signs out every session, clears lockouts and emails a notice |
| Change email | `/confirm-email?token=` | 24 h | Requires the current password. The link goes to the *new* address and a notice to the old one. Nothing changes until it is confirmed |

The web pages redeem tokens with `POST` (link scanners that only `GET` the page can't use them up) and remove the token from the address bar.

**Email transport.** `EMAIL_TRANSPORT=smtp` with `SMTP_URL` sends real email through any SMTP provider. `EMAIL_TRANSPORT=log` (development only) writes messages and their links to the server log. The server refuses to start with `log` in production.

## Profile images

- `PUT /users/me/avatar`: multipart field `avatar`, JPEG, PNG or WebP, at most 2 MB.
- The server ignores the declared MIME type and decodes the file with sharp, rejecting anything that isn't a real JPEG, PNG or WebP image.
- Every upload is re-encoded to a 256×256 WebP. This strips EXIF data (including GPS location) and neutralises polyglot files.
- Each upload gets a new key, and the previous file is deleted.
- Storage: `STORAGE_DRIVER=local` keeps files in `server/uploads` (or `UPLOAD_DIR`), served at `/api/v1/media`. `STORAGE_DRIVER=cloudinary` uses signed Cloudinary Upload API requests.

## Brute-force protection and rate limits

| Limit | Key | Allowance |
| --- | --- | --- |
| Account lockout | account | 5 wrong passwords → locked 15 min (`423`, `Retry-After`) |
| Sign-in | IP | 20 / 15 min |
| Sign-in | target email (failed attempts only) | 10 / 15 min, so attacks spread across many IPs are still limited |
| Registration | IP | 10 / hour |
| Forgot password | IP, and target email | 10 / hour, and 3 / hour |
| Token redemption (verify/reset/confirm) | IP | 20 / 15 min |
| Password, email change, deactivation | account | 10 / 15 min |
| Avatar uploads | account | 20 / hour |
| AI checker | guests by IP / users by account | `AI_RATE_LIMIT_GUEST_PER_HOUR` (10) / `AI_RATE_LIMIT_USER_PER_HOUR` (40) |
| Everything under /api | IP | 600 / 15 min |

Counters are kept in process memory. With more than one API instance, configure a shared store (such as Redis) for `express-rate-limit`. `RATE_LIMIT_ENABLED=false` turns limits off; tests do this by default.

## Logging and audit

- The pino logger redacts the `Authorization` and `Cookie` headers, `Set-Cookie`, and any `password`, `currentPassword`, `newPassword`, `token`, `refreshToken`, `accessToken`, `tokenHash` or `apiKey` fields. Request bodies are never logged.
- A test signs in, fails a sign-in, refreshes and calls `/me` with trace-level logging, then asserts that no password or token appears in the output.
- The audit log (`AuditLog` collection; *Administration → Audit log*) records:
  - registration, sign-in, lockout, sign out everywhere, refresh-token reuse;
  - email verification, password reset requests and resets;
  - password and email changes, deactivation, device sign-outs;
  - role and status changes and admin sign-outs, including role changes made with the CLI;
  - accounts invited and deleted by staff, bulk actions, personal-data and AI-check views, CSV exports, settings changes, announcements and feedback handling (see [ADMINISTRATION.md](ADMINISTRATION.md)).

### Mobile app sessions

The Flutter app ([`mobile/`](../mobile)) uses the same API, accounts and sessions as the website. A native app cannot hold an httpOnly cookie across launches, so it uses four endpoints that carry the refresh token in the JSON body instead:

| Endpoint | Body | Returns |
| --- | --- | --- |
| `POST /auth/mobile/register` | `{ email, password, displayName }` | `201 { data: { user, accessToken, refreshToken } }` |
| `POST /auth/mobile/login` | `{ email, password }` | `200 { data: { user, accessToken, refreshToken } }` |
| `POST /auth/mobile/refresh` | `{ refreshToken }` | `200 { data: { user, accessToken, refreshToken } }` (rotated) |
| `POST /auth/mobile/logout` | `{ refreshToken }` | `204` |

- They call the same service functions as the cookie endpoints. Sessions, rotation, the 30-second reuse grace window, reuse detection, the 10-session cap and every revocation path apply unchanged.
- No cookie is set or read, so there is no ambient credential and no CSRF guard is needed. Responses are `Cache-Control: no-store`.
- Register and login have the same rate limits as the web. Refresh has no sign-in limiter, because every app refreshes about every 15 minutes and many phones share a carrier IP.
- The app keeps the access token in memory and the refresh token in `flutter_secure_storage`. On a 401 it refreshes once, with concurrent requests sharing that one refresh so they cannot trip reuse detection, and retries. If the refresh is rejected, it deletes the stored token and shows the sign-in screen.
- Tests: `server/tests/mobile-auth.test.js` (API), `mobile/test/api_client_test.dart` (client), and `mobile/test/live/live_api_test.dart` (the app's client against a running API).

## API summary

```
POST /auth/register · /auth/login · /auth/refresh · /auth/logout · /auth/logout-all
POST /auth/mobile/register · /auth/mobile/login · /auth/mobile/refresh · /auth/mobile/logout   (mobile app; token in body)
GET  /auth/me
POST /auth/verify-email · /auth/resend-verification · /auth/forgot-password · /auth/reset-password · /auth/confirm-email-change

GET|PATCH /users/me              PUT|DELETE /users/me/avatar
POST /users/me/password · /users/me/email · /users/me/deactivate
GET  /users/me/sessions          POST /users/me/sessions/revoke-others     DELETE /users/me/sessions/:id

GET  /admin/users · /admin/users/:id · /admin/users/export.csv · /admin/roles · /admin/audit-logs · /admin/audit-logs/export.csv
POST /admin/users (invite) · /admin/users/bulk · /admin/users/:id/resend-invite     DELETE /admin/users/:id (super admin)
PATCH /admin/users/:id/role · /admin/users/:id/status     POST /admin/users/:id/revoke-sessions
POST /admin/users/:id/personal-data   (reason required; audited as admin.personal_data_viewed)
```

Full request and response schemas are at `/api/v1/docs`.

## Known limitations

- **Registration reveals whether an email is registered** (`409 EMAIL_TAKEN`). This is a deliberate usability trade-off; sign-in and password reset do not leak this.
- **Account lockout can be triggered by someone else** who knows the email (temporary denial of service for 15 minutes). The per-email rate limit is not a full fix.
- **No two-factor authentication yet.**
- **Rate-limit counters are per process** (see above).
- **Deactivated accounts** can only be restored by an admin. Self-service reactivation and self-service deletion are not implemented; a super admin can delete an account (data erasure).
