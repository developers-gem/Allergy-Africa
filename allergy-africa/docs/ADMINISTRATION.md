# Administration

The staff area at `/admin`. It has its own layout (Allergy Africa header, sidebar, mobile menu) and is separate from the public site.

Code:

- Server: `server/src/modules/admin/` (shared staff routes in `platform.routes.js`; admin-only routes in `admin.routes.js`), `server/src/modules/platform/`, `server/src/modules/feedback/`, `server/src/modules/notifications/announcement.*`, `server/src/modules/ai/ai.admin.service.js`, `server/src/lib/csv.js`, `server/src/lib/dateRange.js`
- Client: `client/src/features/admin/`, `client/src/features/feedback/`, `client/src/components/layout/SiteBanner.jsx`

## Access control

- **The server decides everything.** Every `/api/v1/admin/*` route checks a permission from `server/src/config/permissions.js` on every request, using the user and role loaded from the database. Calling the API directly gives the same answer as using the UI: `401` without a valid session, `403` without the permission.
- The client hides links and pages the user can't use (`ADMIN_NAV` in `adminNav.js`; `adminGuarded` in `router.jsx`). This is only for convenience. A hidden page's API still refuses the request.
- Opening `/admin` needs at least one staff permission. Anyone else sees *Access denied*.
- Rank rules for accounts (see [AUTHENTICATION.md](AUTHENTICATION.md)):
  - Nobody can act on their own account through the admin API.
  - Admins manage only accounts ranked below them.
  - Only super admins grant admin roles, act on admins, delete accounts and change platform settings.
- Every change is written to the audit log. So are personal-data views, AI-check views and CSV exports.

### Roles and their admin sections

| Section | Route | Permission | Roles |
| --- | --- | --- | --- |
| Dashboard | `/admin` | Any staff permission. Each block has its own permission (below) | All staff |
| Users | `/admin/users` | `user:manage`. Deleting needs `user:delete` | admin, super_admin (delete: super_admin) |
| Roles & permissions | `/admin/roles` | `user:manage` | admin, super_admin |
| Dishes, ingredients, allergens, educational content, cuisines | `/admin/content/:type` | `content:write`. Publishing needs `content:publish`; deleting needs `content:delete` | content_editor, admin, super_admin |
| Languages & translations, allergy phrases | `/admin/languages` | `translation:write`, `translation:verify`, `language:manage` | language_reviewer, content_editor, admin, super_admin |
| Vendors, verification queue | `/admin/vendors` | `vendor:verify`, `vendor:verify_claims`, `vendor:manage_any` | moderator, content_editor, admin, super_admin |
| Community moderation, Q&A moderation | `/admin/community` | `moderation:manage` | moderator, admin, super_admin |
| AI analysis history | `/admin/ai/analyses` | `ai:view`. Deleting needs `ai:manage` | admin, super_admin |
| AI usage & cost | `/admin/ai` | `ai:view` | admin, super_admin |
| All reports | `/admin/reports` | `moderation:manage` (community) or `vendor:verify` (vendors) | moderator, admin, super_admin |
| User feedback | `/admin/feedback` | `feedback:manage` | moderator, admin, super_admin |
| Notifications (announcements) | `/admin/announcements` | `notification:send` | admin, super_admin |
| Audit log | `/admin/audit` | `audit:view` | admin, super_admin |
| Platform settings | `/admin/settings` | `settings:view` to read, `system:configure` to change | admin (read only), super_admin |

**Roles & permissions** shows each role, how many accounts hold it, whether you can grant it, and the full permission matrix. Roles are assigned per account in *Users*.

The matrix itself is fixed in code. It is not editable at runtime, so a change to who-can-do-what goes through code review and tests, like any other change.

## Dashboard

Every figure is counted from MongoDB when the page loads. Nothing is cached or hard-coded.

- The period is a from/to pair of UTC days (default: the last 30 days; at most 366 days).
- "Total" figures count everything stored now. "In this period" figures count records created in the period.

| Block | Shown with | Figures |
| --- | --- | --- |
| Users | `user:manage` | Registered users (not deleted), confirmed emails, **active users** (active status and a sign-in or a used session in the last 30 days), new registrations, suspended/deactivated |
| Food knowledge | `content:write` | Dishes, ingredients, allergens and articles: total, published and expert-verified |
| AI checker | `ai:view` | AI analyses in the period and stored now, requests, failures, tokens, **cost** (where the provider reports prices), helpful / not-helpful feedback |
| Vendors | any vendor staff permission | Total vendors, listed publicly, **verified** (business identity checked; this is not an allergen-safety label), **pending approvals**, identity requests, new vendors |
| Community and reports | `moderation:manage` / `moderation:manage` or `vendor:verify` / `feedback:manage` | Community questions, answers, posts awaiting approval, **reported content** (open, high priority), new user feedback |
| Translation verification | `translation:write` | Translations by status (unreviewed, approved, needs revision, rejected), native-speaker verified, languages |
| Daily activity | per block | Registrations, AI analyses, AI cost, questions, reports and feedback per day, as a bar chart with a table view |

*Daily report (CSV)* (`analytics:view`) exports the daily figures for the chosen period.

## Capabilities by section

| Section | Create | View | Edit | Delete | Approve / reject | Suspend / restore | Bulk | Export |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Users | Invite an account | ✓ | Role | ✓ (super admin) | | ✓ | Suspend, restore, sign out (≤100) | ✓ |
| Food knowledge | ✓ | ✓ | ✓ | ✓ | Publish, review, flag | Archive / restore | Status (≤100) | ✓ |
| Languages & translations | ✓ | ✓ | ✓ | ✓ | Review, native-speaker verification | | | |
| Vendors | | ✓ | ✓ | | Approve, reject, identity, dish checks | ✓ | | ✓ |
| Community | | ✓ | Moderator edits | Remove | ✓ | Hide / restore, member standing | Approve, reject, hide, restore (≤50) | Questions |
| Reports | | ✓ (all sources) | Resolve on the source page | | | | | ✓ |
| AI analyses | | ✓ (audited) | | ✓ (with reason) | | | | ✓ (metadata only) |
| AI usage & cost | | ✓ | | | | | | ✓ |
| User feedback | (public form) | ✓ | Status, notes | ✓ | | | Status (≤100) | ✓ |
| Announcements | ✓ | ✓ | | Withdraw | | | | |
| Audit log | | ✓ | | | | | | ✓ |
| Platform settings | | ✓ | ✓ (super admin) | | | | | |

Every list has search or filters, pagination and date filters where dates matter. Filters are kept in the URL, so a filtered view can be bookmarked or shared with a colleague.

Consequential actions ask for confirmation in a dialog:

- Suspending an account and deleting an AI check also ask for a reason.
- Rejecting or hiding posts asks for a reason, which the author sees.
- Deleting an account asks for a reason **and** for the person's email address to be typed.

Bulk actions run the single-record rules for each item, so they can't be used to get round a rule. Items that fail are skipped and listed with the reason (for example "you can only manage accounts ranked below yours").

### Users

- **Invite an account.** Staff enter an email, name, role (only roles they may grant) and preferred language.
  - No password is set or shown. The person gets an email with a link to choose their own password, valid for 72 hours and usable once.
  - The account is marked *Invited, not signed in yet* until they sign in, and the invitation can be resent.
  - Audited as `admin.user_created` / `admin.invite_resent`.
- **Delete an account** (super admin only). The account is anonymised and erased, and the record is kept so that audit entries stay meaningful:
  - Erased: the email (replaced with `deleted-<id>@deleted.invalid`), name ("Deleted member"), profile, avatar, allergy profile, saved items, saved discussions, AI check history, notifications and pending email tokens. Every session is ended.
  - Kept, but no longer linked to the person: AI usage records and site feedback.
  - Community posts stay, shown as "Deleted member".
  - Refused (`409`) while the person owns vendor listings. Those must be removed or transferred first.
  - Audited as `admin.user_deleted` with the reason.
  - Deleted accounts are hidden from the user list unless filtered for, can't sign in, and can't be managed further.
- Users can be filtered by role, status, email confirmation and join date, and sorted (newest, oldest, last sign-in, name).

### AI analysis history

- The list shows a 100-character excerpt of what was asked, the identified dish, the allergens found, and flags (emergency shown, prompt injection suspected, feedback).
- Opening an analysis shows the full text and answer, the model and prompt version, and the request's tokens, cost and latency. **Each view is recorded** as `admin.ai_analysis_viewed`.
- Members' allergy profiles are never stored with an analysis, so staff never see them here.
- The CSV export contains metadata only. It never includes what people typed or the AI's answer.

### Reports

*All reports* merges community reports (posts and members) and vendor reports (listings, dishes and reviews), newest first. It shows only the sources the viewer may handle. Each report links to the page where it is resolved, so decisions keep using the existing moderation tools and logs.

### User feedback

The public form at `/feedback` (linked in every page footer) is open to guests and members.

- Categories: something isn't working, content mistake, allergen information looks wrong, translation, suggestion, accessibility, account, other.
- Guests may leave an email address for a reply. Members' account emails are shown to staff.
- The page field accepts only a path on this site, never a full URL.
- The form tells people that it isn't monitored around the clock, and to get medical help during an allergic reaction.

Staff set the status (new, in review, resolved, dismissed), keep private notes, act in bulk, delete and export.

### Notifications and announcements

- Staff with `notification:send` send an in-app notification to all active members, to members with chosen roles, or to chosen members.
- The number of recipients is counted on the server and shown in the confirmation dialog before anything is sent.
- Members who turned *Announcements* off in their notification settings are not included.
- An announcement can be **withdrawn**. This deletes it from every inbox, including ones already read, and keeps the record marked *withdrawn*.
- Audited as `notification.announcement_sent` / `notification.announcement_withdrawn`.
- Email delivery is not implemented; notifications are in-app only.

### Platform settings

| Setting | Effect (enforced by the server) |
| --- | --- |
| New sign-ups | Off: `POST /auth/register` returns `403 REGISTRATION_CLOSED`. Staff can still invite accounts |
| Vendor registrations | Off: registering a business returns `403 VENDOR_REGISTRATION_CLOSED`. Staff with `vendor:manage_any` are not blocked. Existing listings are unchanged |
| Community posting | Off: asking, answering, commenting, editing and sharing AI suggestions return `403 COMMUNITY_POSTING_PAUSED`. Reading, saving, voting and reporting still work. Moderators can still post |
| AI features | Off: the AI checker and community AI tools return `503 AI_DISABLED`, and the checker page says the AI is switched off. The food database keeps working |
| AI spending limit | Daily cost limit over the last 24 hours. Empty means use the server's `AI_DAILY_COST_LIMIT`; 0 means no limit |
| Site banner | A message (information or warning style, with an optional link to a page on this site) at the top of every public page. Visitors can dismiss it for their session |

- Settings are one MongoDB document, cached for 5 seconds per server process, so a change takes effect within a few seconds.
- Saving sends the version the editor loaded. If someone else saved in between, the server answers `409` and nothing is overwritten.
- Every change is audited as `platform.settings_updated`, with the old and new value of each field.
- `GET /settings/public` gives the public part (banner and open/closed switches) to the site.

### Audit log

- Filter by area, event, account (by or about) and date. Newest first.
- Entries can't be edited or deleted through any API.
- The CSV export includes IP addresses. Exporting is itself audited.

## CSV exports

- Exports apply the same filters as the list on screen. Every export route checks the list's permission.
- At most 10,000 rows per file. If there are more, the response says so (`X-Export-Truncated: true`) and the UI asks you to narrow the filters.
- Files are UTF-8 with a byte-order mark, so spreadsheet apps read African-language characters correctly.
- Cells that start with `=`, `+`, `-`, `@`, tab or carriage return (except plain numbers) are prefixed with `'`. This prevents formula injection when a file is opened in a spreadsheet.
- Every export is audited as `admin.data_exported`, with the dataset, the filters and the row count.
- Exports never contain passwords, tokens, allergy profiles or the text of AI checks.

| Dataset | Route |
| --- | --- |
| Users | `GET /admin/users/export.csv` |
| Audit log | `GET /admin/audit-logs/export.csv` |
| Daily report | `GET /admin/dashboard/report.csv` |
| Reports | `GET /admin/reports/export.csv` |
| User feedback | `GET /admin/feedback/export.csv` |
| Food knowledge | `GET /admin/content/:type/export.csv` |
| Vendors | `GET /admin/vendors/export.csv` |
| Community questions | `GET /admin/community/questions/export.csv` |
| AI analyses (metadata) | `GET /admin/ai/analyses/export.csv` |
| AI requests and cost | `GET /admin/ai/usage/export.csv` |

## API

All routes are under `/api/v1` and documented in the OpenAPI spec (`/api/v1/docs`, tags *Admin*, *Platform*, *Content admin*, *AI*). A test fails if a route is missing from the spec.

| Route | Purpose |
| --- | --- |
| `GET /admin/dashboard?from&to` | Dashboard figures, filtered by the viewer's permissions |
| `GET /admin/users` (`q`, `role`, `status`, `verified`, `from`, `to`, `sort`) | User list |
| `POST /admin/users` | Invite an account |
| `POST /admin/users/bulk` | `{ids, action: suspend \| restore \| revoke_sessions, reason}` |
| `POST /admin/users/:id/resend-invite` | Resend the invitation |
| `DELETE /admin/users/:id` | `{confirmEmail, reason}`. Super admin only |
| `GET /admin/roles` | Roles, member counts, matrix |
| `GET /admin/audit-logs` (`action`, `prefix`, `user`, `from`, `to`), `GET /admin/audit-logs/actions` | Audit log |
| `GET /admin/reports` (`source`, `status`, `priority`, `from`, `to`) | All reports |
| `GET /admin/feedback`, `PATCH`/`DELETE /admin/feedback/:id`, `POST /admin/feedback/bulk` | User feedback |
| `GET`/`POST /admin/announcements`, `POST /admin/announcements/preview`, `DELETE /admin/announcements/:id` | Announcements |
| `GET`/`PUT /admin/settings` | Platform settings |
| `GET /admin/ai/analyses`, `GET`/`DELETE /admin/ai/analyses/:id` | AI analysis history |
| `POST /admin/content/:type/bulk-status`, `POST /admin/community/bulk` | Bulk status and moderation |
| `GET /settings/public`, `POST /feedback` | Public: banner and switches; feedback form |

## Tests

- `server/tests/admin-platform.test.js` covers:
  - Dashboard figures against seeded records, and each block's permission.
  - Invite, bulk actions, deletion and the rank rules.
  - Settings enforcement and version conflicts; feedback; announcements and withdrawal; reports by source.
  - Content and community bulk actions; AI analysis views and deletion.
  - CSV escaping and the export audit; direct API calls without the permission.
- `client/src/features/admin/admin.test.jsx` covers the confirmation dialog, read-only versus editable settings, the navigation permissions and the public feedback form.
- The end-to-end smoke test (`npm run test:e2e`) covers:
  - The dashboard, inviting an account and setting its password from the emailed link, and the users CSV export.
  - The all-reports list, feedback from the public form to *Resolved*, and an announcement reaching the member.
  - The site banner switched on and off, and the AI analysis view being audited.

## Limitations

- The permission matrix is defined in code, not editable in the UI.
- Announcements and notifications are in-app only. There is no email delivery.
- Exports are capped at 10,000 rows per file.
- Deleted members' community posts are kept and shown as "Deleted member". Their text is not erased.
- Accounts that own vendor listings can't be deleted until the listings are removed.
- There is no CSV export and no bulk action for translations. Translations are reviewed one at a time in *Languages*.
- AI cost figures are only as complete as the provider's price reporting. The live model has not been tested (no API key available).
- The all-reports list merges sources in memory. Very deep pages (thousands of open reports) get slower; filtering by source keeps pages fast.
