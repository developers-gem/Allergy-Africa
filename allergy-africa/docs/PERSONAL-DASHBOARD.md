# Personal dashboard

The signed-in member's own area at `/account`: profile, language and location, allergy profile, saved dishes, ingredients and vendors, AI check history, community activity, notification preferences and account settings. The allergy profile also personalises AI checks and food pages.

Code: `server/src/modules/personal/`, `client/src/features/account/`, `client/src/features/personal/`.

## Screens

| Route | What it shows |
| --- | --- |
| `/account` | Dashboard: name, role, email status, preferred language, location, allergy profile chips; counts of saved dishes, ingredients, favourite vendors, AI checks, questions, answers, saved discussions and unread notifications (each links to its list); recent AI checks and recent questions |
| `/account/profile` | Display name, bio, preferred language, country (optional), region/state/city (optional, ≤80 characters, no links), profile image |
| `/account/allergies` | Allergy profile (below) |
| `/account/saved` | Tabs for saved dishes, saved ingredients and favourite vendors, with profile matches highlighted and *Remove* buttons |
| `/account/ai-history` | Previous AI checks; open or delete each one (existing, Phase 5) |
| `/account/community` | Your questions and answers, and saved discussions |
| `/account/notifications` | Notification preferences (the same settings as on `/notifications`) |
| `/account/security`, `/account/sessions`, `/account/deactivate` | Account settings: password and email, devices, deactivation (existing, Phase 3) |

Dish, ingredient and vendor pages have a *Save dish* / *Save ingredient* / *Add to favourites* button. Guests see *Sign in to save*.

The layout is responsive. On narrow screens the account navigation becomes a horizontal, scrollable list above the content.

## Allergy profile

The profile is **what the member tells us. It is not a diagnosis.** It is never filled in or changed automatically, whether from searches, AI checks, saved items or anything else. Only the member can change it, through `PUT` or `DELETE /users/me/allergy-profile`.

| Part | Consent needed | Notes |
| --- | --- | --- |
| Allergens avoided (≤20) | No | Kept in sync with `User.allergenProfile`, so older code that reads it still works |
| Reaction severity per allergen (`not_specified`, `mild`, `moderate`, `severe`) | Yes | Self-reported. Used only to make warnings more prominent. Nothing is inferred from it |
| Reaction notes per allergen (≤300 characters) | Yes | |
| Whether they carry an adrenaline auto-injector (yes / no / prefer not to say) | Yes | |
| Emergency notes (≤500 characters) | Yes | |

Consent:

- Sending health details without `healthDetailsConsent: true` returns `422 CONSENT_REQUIRED`.
- Saving with `healthDetailsConsent: false` deletes all health details and keeps the allergen list. This is audited as `user.health_details_withdrawn`.
- The time consent was given is stored (`healthDetailsConsentAt`).

Deleting the profile (`DELETE`) removes the allergens and every health detail. This is audited as `user.allergy_profile_deleted`. AI check history is separate and is deleted under *AI checks*.

The device-only "I avoid" filter (local storage, also used by guests) stays separate. The profile page has a button that copies the profile's allergens into it, so nothing changes silently.

Existing members need no migration. A member with `User.allergenProfile` but no `AllergyProfile` record sees those allergens as their profile, without severity.

## Personalised warnings

**AI checks.** When a signed-in member checks a dish with *Compare the answer with my allergy profile* ticked (`useProfile`, on by default), the server compares the stored analysis with the profile after the model has answered. `compareAnalysis` in `personal.match.js` does this.

- The profile is **never sent to the model** and **never stored in the check history**.
- Viewing a check from history repeats the comparison with the **current** profile, marked `basis: "current_profile"`. This means a deleted or changed profile is never shown from old data.
- Guests and members without a profile get `personal: null`.

| Level | When | Shown as |
| --- | --- | --- |
| `high` | A profile allergen was found with high likelihood | Red alert (`role="alert"`): "Very likely contains Peanut, which is in your allergy profile." |
| `possible` | A profile allergen may be present | Warning: "May contain …" |
| `unclear` | Likelihood unknown | Warning: "It isn't clear whether this contains … Ask the cook." |
| `none_found` | No profile allergen was detected | Info: "We found nothing linking this to … **That does not make it safe for you**: confirm every ingredient with the cook." |

- Severe reactions the member recorded add: "You noted severe reactions to …. Keep any emergency plan your doctor gave you to hand."
- Every comparison carries the notice that the profile is not a diagnosis, the check is not medical advice, and no match does not mean safe.
- The comparison never says a dish is safe.

**Browsing.** Saved dishes and ingredients list the profile allergens they contain or may contain (`profileMatches`). Favourite vendors use the directory's existing "avoid" highlighting with the profile's allergens.

## Saved items

- `SavedItem {user, type: dish | ingredient | vendor, target}`, unique per member, type and target.
- Only published dishes and ingredients, and approved vendors, can be saved (`404` otherwise).
- An item that is later unpublished or suspended stays in the list as *no longer available*, so it can still be removed. Its details are not shown.

## Privacy and access

- Every `/users/me/*` route on this page needs a signed-in member with `profile:manage_own`. The member is always taken from the access token, never from the URL or body, so one member can never read or change another's data.
- Responses are sent with `Cache-Control: no-store`.
- Health details are never public and never appear on community profiles, vendor pages or AI prompts.
- **Administrators:** `POST /admin/users/:id/personal-data` with a `reason` (5–300 characters).
  - Requires `user:manage` and follows the admin rank rules: admins see only members ranked below them; only super admins can see admins.
  - Returns the profile (with health details), location, saved counts and the number of AI checks. It does not return the contents of AI checks.
  - Every view is audited as `admin.personal_data_viewed` with the reason, and the entry appears in the audit log.
  - In `/admin/users`, *Personal data* asks for the reason before showing anything.
  - Moderators and content editors have no access.

## API

All routes are under `/api/v1` and documented in the OpenAPI spec (tag *Personal dashboard*).

| Route | Purpose |
| --- | --- |
| `GET /users/me/dashboard` | Dashboard summary |
| `GET/PUT/DELETE /users/me/allergy-profile` | Read, replace, delete the allergy profile |
| `GET /users/me/saved?type=&page=` | Saved items of one type, with profile matches |
| `GET /users/me/saved/ids?type=` | IDs of saved items (≤500 per type), to show button state |
| `PUT/DELETE /users/me/saved/:type/:id` | Save or remove (idempotent) |
| `PATCH /users/me` | Now also takes `country` (ISO 3166 alpha-2 or `null`) and `region` |
| `POST /ai/analyze` | Now takes `useProfile` and returns `personal` |
| `GET /ai/history/:id` | `result.personal` is computed from the current profile |
| `POST /admin/users/:id/personal-data` | Administrator view, with reason; audited |

## Limitations

- No self-service data export yet. Members can view, edit and delete everything here, but cannot download it.
- Notification preferences cover in-app notifications only. There is no email delivery yet.
- Severity is self-reported and only changes how warnings are worded and ordered. The app gives no medical guidance based on it.
- The personalised comparison is only as good as the AI's allergen detection and the food database. When nothing matches, the app says so plainly, and does not say the dish is safe.
- The AI part has been tested with a stand-in gateway only, not a live model (no API key available).
