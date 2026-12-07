# Community Q&A

Members ask and answer questions about African dishes, ingredients and allergens, in the language they want answers in. Answers are shared experience. The module is designed so that nothing in it presents a food as safe, and so that AI text is always labelled.

Code: `server/src/modules/community/`, `server/src/modules/notifications/`, `client/src/features/community/`, `client/src/features/notifications/`, `client/src/features/admin/community/`.

## Safety rules

1. **No "safe" claims without a moderator.** Every question, answer and comment is screened (`community.screen.js`). Sentences that call a food safe or allergen-free, repeat a known dangerous allergy myth (e.g. "cooking removes the allergen", "a little bit is fine"), or contain links are **held for approval** (status `pending`). Hedged claims ("probably no crayfish", "I think they never add peanuts") are **highlighted** to readers as unverified, not held. Negated and cautionary sentences ("it is not safe to assume…", "nothing is guaranteed") are not flagged.
2. **Highlights mean "check this", not "this is correct".** A post with no highlights is not described as accurate anywhere. The pre-posting check says so explicitly.
3. **AI text is always labelled.** AI answers carry an "AI-generated · not medical advice" label, the notice below, the model name and the member who shared them. AI answers can't be edited (by the member or a moderator), so text can never be shown as AI output after a person changed it. Translations are labelled "AI translation".
4. **Misinformation warnings are public.** A report for *dangerous allergy misinformation* immediately puts a warning on the post ("A reader reported this… Don't rely on it."). Moderators can replace it with their own public note, or clear it.

AI answer notice (shown with every AI answer):

> This answer was written by AI. It is general information for education only, it is not medical advice and it has not been checked by a doctor, allergist or our team. Recipes vary by cook: always confirm ingredients with the cook and follow your own allergy plan.

The screening is English-only. Posts in other languages are not screened, so moderators should rely on reports for them.

## What members can do

| Action | Who | Notes |
| --- | --- | --- |
| Read discussions, profiles | Anyone | Only `published` posts, plus your own posts in any state. Moderators see everything except deleted posts |
| Ask, answer, comment | Signed in, `community:post`, confirmed email | Suspended members get `403 COMMUNITY_SUSPENDED`; members on pre-moderation have every post held |
| Edit, delete own posts | Author | Editing a rejected post sends it back for approval (`resubmitted`). Editing re-runs the screening. AI answers can only be deleted |
| Mark an answer helpful | Signed in, not the author | One vote per member; own answers can't be voted on |
| Save a discussion | Signed in (also while suspended) | Saved discussions appear under *Saved*; savers are notified of new answers |
| Report | Signed in | Questions, answers, comments or members. One open report per member per item (`409 ALREADY_REPORTED`) |
| AI tools | Signed in (explain also for guests, database only) | See below |

A question has a title, optional details, a topic (`dish`, `ingredient`, `allergen`, `eating_out`, `cooking`, `general`), the language for answers, and optional links to a dish, an ingredient and up to five allergens in the food database.

### Lists

`/community` filters by search text, language, topic, allergen, dish and ingredient (all kept in the URL), with views: *Latest*, *Trending*, *Recently active*, *Unanswered*, *Most helpful*, *Saved* and *My posts*, 10 per page.

*Trending* ranks discussions active in the last 30 days by `(1 + 3·answers + 2·helpful votes + comments + 2·saves + 0.05·views) / (hours since posted + 2)^1.3`.

### Profiles

`/community/members/:id` shows the member's name, staff badge, bio (≤300 characters, links not allowed; edited under *Account → Profile*), join date, counts of published questions, answers, comments and helpful votes received, and their published questions and answers.

### Notifications

In-app at `/notifications`, with an unread count in the navigation, and as push notifications in the mobile app (no email yet). Kept for 180 days.

| Type | When | Can be turned off |
| --- | --- | --- |
| `question_answered` | Someone answers your question (says when it was an AI answer) | Yes |
| `answer_commented` | Someone comments on your answer | Yes |
| `answer_liked` | Someone marks your answer helpful (collapsed: "4 people found your answer helpful") | Yes |
| `saved_question_answered` | A discussion you saved gets an answer | Yes |
| `moderation` | Your post was held, approved, not approved, removed, restored, edited, locked or flagged | No |
| `report_update` | A moderator closed your report | No |
| `community_standing` | Your posting restrictions changed | No |
| `announcement` | Staff sent an announcement (*Administration → Notifications*); withdrawn announcements disappear | Yes |

Moderators act for the team: moderation notifications don't name them.

#### Push notifications (mobile app)

- The app registers its Firebase Cloud Messaging token with `PUT /notifications/push-devices` (`{token, platform}`) when the member turns push on, and removes it with `DELETE /notifications/push-devices` before signing out. At most 10 devices per account.
- Each device is tied to the **session** that registered it. Pushes go only to devices whose session is still live, so signing out, "sign out everywhere", a password change or reset, and suspension all stop pushes. Tokens that FCM reports as invalid are deleted.
- Every notification above is pushed when it is created, and so are announcements, except types the member turned off. "Marked helpful" likes are not pushed.
- A push carries only a short text (for example the question title) and the IDs needed to open it. It never carries allergy profile or health details.
- The API sends through FCM HTTP v1 with a service account (`FCM_PROJECT_ID`, `FCM_CLIENT_EMAIL`, `FCM_PRIVATE_KEY`; see [deployment/ENVIRONMENT.md](deployment/ENVIRONMENT.md)). Without them push is off: devices are still accepted, the API answers `pushConfigured: false`, and the app says so.

## AI assistance

All AI calls go through the AI engine's gateway, budget checks and usage log (`ai.service.js`, operations `suggest_answer`, `explain_term`, `translate_post`, `review_claims`). Every AI output passes `removeSafetyClaims` (sentences saying a food is safe are removed, and the reader is told) and link stripping.

| Tool | What it does |
| --- | --- |
| **Suggest an answer** | Generates an answer grounded in the food database (references listed). Only the requester sees it; it is kept for 24 hours and can be shared once into the discussion as an AI answer. One AI answer per discussion. AI answers are in English when the question's language isn't supported for AI, and say so |
| **Explain a food word** | Database matches (ingredients and dishes, with allergen relations and review status) for everyone; an AI explanation for signed-in members |
| **Translate** | Translates a question or answer into another hub language. Faithful translation (links stripped, nothing else changed); cached per text version |
| **Check for uncertain safety claims** | Before posting: the screening, plus (when AI is available) an AI review. Only excerpts that appear verbatim in the draft are returned, so the AI can't invent quotes |

The AI tools are hidden when AI is not configured; the screening still works.

## Moderation

Moderators (`moderation:manage`: moderator, admin, super admin) work in `/admin/community`.

### Post states

```
pending ──approve──▶ published ──hide (reason)──▶ hidden
   │                    ▲                          │
   ├──reject (reason)──▶ rejected ──restore────────┤
   │                    ▲  └─ author edits → pending (resubmitted)
   └──hide (reason)─────┘          restore ◀───────┘
author delete ──▶ deleted (any state; never shown)
```

Held posts record why: `safety_claim`, `dangerous_myth`, `links`, `premoderated`, `reports`, `resubmitted`. Discussions can also be **locked** (no new answers or comments) and unlocked.

- **Queue:** waiting for approval, safety flags, removed, not approved; by questions, answers or comments; oldest first, with open-report counts.
- **Post page:** the post with highlights, hold reasons, approve / reject / remove / restore / lock, **edit with a reason** (the previous text is kept as a revision; the author is told), **flag as possible misinformation** (public note required) or clear the warning, the reports on it, its edit history and the author's standing.
- **Reports:** high priority first (dangerous misinformation, harmful advice, harassment, hate), then oldest. Moderators mark reports in review, resolved or dismissed, with the action taken; notes are required to close one. Acting on a post closes its open reports and tells the reporters.
- **Automatic hold:** when three different members report a post by a non-staff author, it goes back to `pending` (`reports`).
- **Members:** restricted members, or search everyone. A member's record shows counts, removed posts, reports about their posts and moderation history.
- **Community standing:** *active*, *posts need approval* (pre-moderation) or *suspended from posting*, optionally until a date, with a reason the member sees. Suspended members can still read and save. Moderators can only restrict members ranked below them, and never themselves. This is separate from **account suspension** (no sign-in), which stays with admins in `/admin/users`.
- **Moderation log:** every decision is an audit entry named `community.*` (`post_held`, `auto_held`, `approved`, `rejected`, `hidden`, `restored`, `edited`, `locked`, `unlocked`, `safety_flagged`, `safety_cleared`, `report_updated`, `standing_changed`), readable by moderators without `audit:view`.

Moderators' own posts are never held (flags are still shown). The author-delete route is owner-only; moderators remove posts with *hide*.

- **Bulk decisions:** the queue can approve, reject, hide or restore up to 50 posts of one type at once (`POST /admin/community/bulk`). Each post goes through the same checks as a single decision; rejecting and hiding need a reason. Posts that don't fit are skipped and listed.
- **Export:** `GET /admin/community/questions/export.csv` (status, counts and dates; no answer text). See [ADMINISTRATION.md](ADMINISTRATION.md#csv-exports).
- **Posting pause:** a super administrator can switch *Community posting* off in platform settings. Asking, answering, commenting, editing and sharing AI suggestions then return `403 COMMUNITY_POSTING_PAUSED`; reading, saving, voting and reporting still work, and moderators can still post.

## API

All under `/api/v1` (documented in the OpenAPI spec at `/api/v1/docs`).

| Area | Routes |
| --- | --- |
| Discussions | `GET/POST /questions`, `GET/PATCH/DELETE /questions/:id`, `POST /questions/:id/answers`, `PUT/DELETE /questions/:id/save`, `POST /questions/:id/ai-suggestion`, `POST /questions/:id/ai-suggestions/:suggestionId/share` |
| Answers and comments | `PATCH/DELETE /answers/:id`, `PUT/DELETE /answers/:id/like`, `POST /answers/:id/comments`, `PATCH/DELETE /comments/:id` |
| Community | `POST /community/reports`, `GET /community/reports/mine`, `GET /community/users/:id`, `GET /community/users/:id/activity`, `POST /community/screen`, `POST /community/ai/explain`, `POST /community/ai/translate`, `POST /community/ai/review` |
| Notifications | `GET /notifications`, `GET /notifications/unread-count`, `POST /notifications/read`, `GET/PUT /notifications/preferences`, `DELETE /notifications/:id` |
| Moderation | `GET /admin/community/summary`, `GET /admin/community/queue`, `GET/PATCH /admin/community/posts/:type/:id`, `POST …/moderate`, `POST …/safety`, `GET/PATCH /admin/community/reports[/:id]`, `GET /admin/community/members[/:id]`, `PUT /admin/community/members/:id/standing`, `GET /admin/community/log` |

Writes are rate-limited (`writes`), AI routes use the AI limiter and the AI budget.

## Data model

`Question`, `Answer` (origin `human` or `ai`), `Comment` share: status, screening flags, moderation (hold reasons, reason, editor), safety flag. Also `AnswerLike` (unique per member), `SavedQuestion`, `CommunityReport` (partial unique index: one open report per reporter and item), `PostRevision`, `AiSuggestion` (24-hour TTL), `PostTranslation` (cached by text hash), `Notification` (180-day TTL). Users gain `bio`, `community` (standing) and `mutedNotifications`.

### Migration

`npm run seed` migrates questions and answers created before Phase 8: `open` → `published`, `closed` → `published` and locked, visible answers → `published`. Existing posts are screened and highlighted but not held retroactively. Counters are recalculated. Safe to run repeatedly.

## Limitations

- Screening is English-only and pattern-based: it will miss some claims and highlight some harmless sentences. It supports moderators; it does not replace them.
- Notifications are in-app only.
- No "accepted answer" marking.
- At most 50 comments are shown per answer.
- The AI tools have been tested with a fake gateway only; they have not been run against a live model (no key available).
