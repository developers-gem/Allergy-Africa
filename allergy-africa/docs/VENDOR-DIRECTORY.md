# African food vendor directory

The directory lists restaurants, food markets, home cooks, catering businesses and food producers. Vendors describe their dishes, ingredients and allergens themselves; our staff review the listings before they are published.

Three rules shape the design:

1. **Business identity and food claims are verified separately.** Verifying who runs a business says nothing about the food. Checking a dish's ingredient and allergen statement says nothing about who runs the business. The two use different fields, different permissions, different staff screens and different public labels, and each label carries a notice saying what it does *not* mean.
2. **Nothing is labelled allergen-safe.** Public data never includes a "safe" flag. A dish with no declared allergens is shown as "The vendor lists none. That is their statement, not a guarantee". A dish without allergen information is shown as "Not provided". Even a checked dish carries the notice that a check is not a guarantee.
3. **Vendors can't make safety claims either.** Names, descriptions and notes that say "nut-free", "allergen-free", "safe for people with allergies", "100% free from" and similar are rejected with an explanation (`vendor.claims.js`, English only).

## Vendor types

`restaurant`, `food_market`, `home_cook`, `caterer`, `food_producer` (`server/src/modules/vendors/vendor.constants.js`).

## Listing lifecycle

```
draft ──submit──▶ pending ──approve──▶ approved
  ▲                 │  ╲                 │
  │                 │   reject ▶ rejected │ suspend (reason)
  └── withdraw ─────┘            │       ▼
       (pending or approved)     │   suspended ──reinstate──▶ approved
  ◀────────── resubmit ──────────┘
```

- Only `approved` listings appear in the directory and on public pages. Owners and staff see a preview of any status.
- **Submission** requires the vendor to accept a declaration (`vendor-terms.v1`, stored with the time) and a complete listing: a country, a description of at least 30 characters, at least one contact method, at least one available dish, and allergens declared for every available dish. Otherwise the API returns `422 LISTING_INCOMPLETE` with the missing items, which the dashboard shows as a checklist.
- Rejecting and suspending need a reason, which the vendor sees on their dashboard. A suspended listing can only be reinstated by staff.
- Edits to an approved listing go live straight away. Allergen edits reset any staff check of that dish (see below).
- Every decision is written to the audit log (`vendor.*` actions).

## Business identity verification

The owner can request a check, giving the registered name, registration number and authority, a contact person and their role, and notes. **Documents are not uploaded**, because uploaded files are served publicly; staff contact the vendor if they need to see papers.

Staff with `vendor:verify` mark the identity `verified` (method: business registration, documents seen, site visit, phone call, other) or `rejected` (with a reason). Renaming a verified or pending business sends the identity back to `pending` with a staff note.

Public label: "✓ Business identity verified" or "Business identity not verified", plus the notice *"Identity verification checks who runs the business. It does not check the food, ingredients or allergen information."*

## Dishes, ingredients and allergens

Each dish has: name, section, description, price, availability, photo, an optional link to a dish in the food knowledge base, ingredients (free text with an optional link to a knowledge-base ingredient), whether the ingredient list is complete, the allergen declaration (`declared` or `not_provided`), allergens (`contains` or `may_contain`), allergen notes and cross-contact notes. The listing itself also describes the kitchen: allergens handled, shared equipment and cross-contact notes.

**Knowledge gaps.** When a dish or ingredient is linked to the knowledge base, the public page lists allergens our database associates with it that the vendor did *not* declare, as "Ask about these too". This prompts a question; it never overrides or completes the vendor's statement.

**Dish checks (`claims`).** Each dish is `vendor_declared` (default), `verified` or `disputed`.

- Staff with `vendor:verify_claims` (content editors and admins) mark a declared dish as checked, recording the method (recipe review, kitchen visit, product labels, lab test, other) and date.
- Any staff member with a vendor permission can mark a dish `disputed`, with a public note, for example after a report.
- Any change by the vendor to the dish's name, linked dish, ingredients, ingredient completeness, declaration, allergens or notes resets it to `vendor_declared` and flags it "changed after a previous check" for staff.
- Vendors can ask for a check of a declared dish on an approved listing.

Public label: "Vendor's own information, not checked", "Checked by Allergy Africa (date), by (method)", or "Reported as possibly inaccurate", plus the notice *"A checked dish means our team reviewed the vendor's ingredient and allergen statement on the date shown. It is not a guarantee and does not make the dish safe for anyone."*

## Search and filters

`GET /api/v1/vendors` (and the `/vendors` page, which keeps filters in the URL):

| Parameter | Filter |
| --- | --- |
| `q` | Text search over name, tagline, description, city, area, cuisines and dish names |
| `dish` | Dish name |
| `type` | Vendor type |
| `country` | ISO country code. All 250 countries are accepted (African countries listed first) so diaspora businesses can be listed |
| `city` | City (case- and accent-insensitive) |
| `avoid` | Comma-separated allergen slugs. Each card then summarises its dishes by status: declared contains, declared may contain, usually contains according to our database, not provided, not declared. None of these means "safe" |
| `hideDeclaring` | With `avoid`: leave out dishes the vendor declares as containing (or maybe containing) one of them, and vendors with no other available dish. The remaining dishes are *not* confirmed free of them, and the page says so |
| `identity` | `verified` or `not_verified` |
| `claims=checked` | Vendors with at least one checked dish |
| `featured=true` | Currently featured vendors |
| `sort` | `recommended` (featured, then vendors with checked dishes, then recently updated), `name`, `updated` |

`GET /api/v1/vendors/facets?country=` returns the countries, cities and types that have published listings, with counts.

## Feedback and reports

- Signed-in users can leave one piece of feedback per vendor (general, allergy experience or a question). Owners can't review their own business. The vendor can post one public response and edit or remove it. Moderators can hide and restore feedback, with a reason.
- Anyone signed in can report a listing or a dish: allergic reaction (high priority), incorrect allergens, incorrect ingredients, incorrect details, closed, impersonation, inappropriate, other. One open report per person per target. Staff triage reports (`open`, `in_review`, `resolved`, `dismissed`), record the action taken, and must add notes to close.

## Featured vendors

Admins (`vendor:manage_any`) can feature an approved listing, optionally until a date, with a note. The public label says "Featured" with the title "Chosen by our team to showcase. Not an allergen endorsement."

## Permissions

| Permission | Roles | Allows |
| --- | --- | --- |
| `vendor:create_listing` | all signed-in users (email must be confirmed) | Register a business and manage it from `/vendor-dashboard` |
| `vendor:verify` | moderator, admin, super_admin | Approve, reject, suspend and reinstate listings; verify identity; triage reports; moderate feedback; dispute dishes; staff notes |
| `vendor:verify_claims` | content_editor, admin, super_admin | Mark dishes checked or reset checks; dispute dishes |
| `vendor:manage_any` | admin, super_admin | Feature vendors; use the dashboard routes on any listing |

Ownership is checked on the server for every dashboard route. The owner's email address is only included in staff responses for `vendor:verify`.

## API

| Area | Base path | Notes |
| --- | --- | --- |
| Public directory | `/api/v1/vendors` | `GET /`, `GET /facets`, `GET /:slug` (`?avoid=`), feedback (`GET/POST /:slug/feedback`, `PUT/DELETE /feedback/:id`), `POST /:slug/reports` |
| Vendor dashboard | `/api/v1/vendor-dashboard/vendors` | Register, list, read, update, delete; `submit`, `withdraw`, `identity`; dishes (create, update, delete, request a check, photo); images (upload, alt text, set cover, delete); feedback and responses |
| Staff | `/api/v1/admin/vendors` | `summary`, queues, `listing`, `identity`, dish `claims`, `featured`, `notes`, reports, feedback moderation |

Full request and response schemas are in the OpenAPI document (`/api/v1/docs`). Updates use optimistic concurrency: send the `version` you loaded; a stale version returns `409 VERSION_CONFLICT`.

Limits: 10 businesses per owner, 10 photos per business, 150 dishes per business, 8 MB per photo (re-encoded to WebP, location data removed). The first photo is the cover.

## Web pages

- `/vendors`: directory with filters; `/vendors/:slug`: listing with opening hours, contact and links, kitchen practices, "What has been checked", dishes grouped by section, feedback and a report form.
- `/vendor-dashboard`: the owner's businesses; `/vendor-dashboard/:id`: tabs for status (checklist, declaration, submit or withdraw, identity request, delete), business details, dishes and allergens, photos, and feedback.
- `/admin/vendors`: staff queues (waiting for review, identity checks, dish check requests, changed after a check, disputed, featured, suspended, all); `/admin/vendors/:id`: review screen; `/admin/vendors/reports`: reports.

## Migrating existing listings

`npm run seed` runs `migrateVendors()`, which is safe to repeat. Listings from earlier phases were published immediately and had no allergen declaration, so the migration:

- converts the old `kind` to `type`, and the country name to an ISO code;
- moves the old free-text contact into contact notes;
- puts active listings into the review queue (`pending`), or `draft` when the country isn't recognised; hidden listings become drafts;
- turns the old "verified" flag into a *pending* identity check, because it never recorded what had been verified;
- marks dishes with an empty allergen list as "not provided" rather than "none", and moves dish notes to allergen notes.

Nothing is auto-approved.

## Known limitations

- No email notifications for review decisions; outcomes appear on the vendor's dashboard.
- No upload of identity documents (storage is public).
- Safety-claim screening recognises English phrases only.
- A featured listing whose "until" date has passed still sorts first under "recommended" until an admin stops featuring it; the `featured=true` filter does check the date.
- The `hideDeclaring` filter uses a `distinct` query that may need an index or precomputed field at large scale.
- Opening hours are shown as entered; there is no "open now", because listings have no time zone.
