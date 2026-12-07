# African Language Hub

This document covers the language hub (Phase 6): the public directory at `/languages`, the administration area at `/admin/languages`, and how the hub connects to the AI checker and community Q&A.

Code locations:

- Server: `server/src/modules/languages`
- Client, public pages: `client/src/features/languages`
- Client, administration: `client/src/features/admin/languages`
- Tests: `server/tests/languages.test.js`, `client/src/features/languages/languages.test.jsx`, `client/src/features/admin/languages/TranslationItem.test.jsx` and the hub steps of `scripts/e2e-smoke.mjs`

> **Translations in the hub are not medical advice.** Every translation has a visible review status. AI-generated text is labelled *AI-generated, not reviewed* until an assigned language reviewer approves it. Approval means a reviewer checked the language. It does not mean a food is safe, and the UI says so beside every phrase list.

## Languages

The seed keeps every language from the prototype together with its existing translations:

| Code | Language | Initial language requested for Phase 6 |
| --- | --- | --- |
| `yo` | Yoruba | Yes |
| `ha` | Hausa | Yes |
| `ig` | Igbo | Yes |
| `sw` | Swahili | Yes |
| `tw` | Twi | Yes |
| `am` | Amharic | Yes |
| `wo` | Wolof | No, kept from the prototype |
| `zu` | Zulu | No, kept from the prototype |
| `en` | English | Source language for phrases; fallback for AI answers |

Administrators can add more languages in the UI. No code change is needed.

## Data model

### Language (`language.model.js`)

| Field | Purpose |
| --- | --- |
| `code` | BCP-47 code, unique |
| `name`, `nativeName`, `alternateNames` | Display and search |
| `family`, `script`, `direction` | Language family, script, and `ltr` or `rtl` (applied as `dir` in the UI) |
| `countries` (ISO codes), `regions` (Africa's regions), `areas` (free-text places) | Geography and the region filter |
| `flags.hub`, `flags.aiAnswers` | Whether the language is shown in the hub, and whether the AI checker may answer in it |
| `aiPromptHint` | Optional guidance for the model when it answers in this language |
| `reviewers[]` | `{user, nativeSpeaker, dialects[], notes, addedBy, addedAt}`: who may review this language |
| `order`, `isActive`, `notes`, `searchText` | Ordering, soft deactivation, editorial notes, and the search index |

### Dialect (`dialect.model.js`)

Fields:

- `language` and `slug`: the slug is unique within the language
- `name`, `nativeName`, `alternateNames`
- `countries`, `regions`, `areas`
- `notes`, `order`, `isActive`
- `source`: `original_listing` (from the prototype's dialect list) or `editor`

The seed holds 35 dialects. They are the prototype's dialect names with countries added. **Their alternate names and geography still need review by a linguist.**

### AllergyPhrase (`allergyPhrase.model.js`)

The English source of a phrase:

- `key`, `english`
- `category`: `declare`, `request`, `ask` or `emergency`
- `allergens`: allergen slugs, used to pick the phrases relevant to an AI answer
- `context`, `order`, `isActive`

The seed has the prototype's 4 phrases and 11 new English-only phrases: shellfish, fish, milk, egg, sesame, wheat, no groundnut, clean pot, ask about seasoning, ask about oil, and emergency injector. **No translations were invented for the new phrases.** They show as missing until a translator adds them.

### Translation (`translation.model.js`)

One phrase in one language, and optionally one dialect. It is identified by `entityType: "phrase"`, `key`, `language` and `dialect`; the unique index is `entity_key_language_dialect`. Each record holds:

- `text` and `backTranslation`
- the review fields described below

### DishTranslation (`dishTranslation.model.js`)

A dish's `name` or `description` in a language and dialect. It is the source of truth for a dish's language-tagged names; `Dish.localNames` is rebuilt from it (see "Dish names" below).

### Ingredient translations

Ingredient names in African languages are kept in the existing `IngredientSynonym` collection, because the dish search and the AI checker's grounding already match on it. The hub shows the kinds `local_name`, `translation` and `alternative_spelling`.

Phase 6 added these fields to synonyms:

- `dialect`
- `backTranslation`
- the review fields described below

There is one store per kind of text, so no translation exists in two places.

### Review fields (`translation.review.js`)

Translations, dish translations and ingredient synonyms all carry the same fields:

| Field | Values |
| --- | --- |
| `origin` | `human`, `community`, `imported` (from the prototype or a file), `ai_generated` |
| `aiModel` | The model that wrote AI-generated text |
| `textBy` | Who wrote the current text. That person cannot approve it |
| `review.status` | `unreviewed`, `approved`, `needs_revision`, `rejected` |
| `review.by`, `review.at`, `review.notes` | The last review |
| `review.nativeSpeaker` | `{verified, by, at}`: native-speaker verification |
| `audio` | `{url, key, contentType, durationSeconds, speaker}`: future extension (see below) |

The public **label** comes from these fields:

| Label | Shown as | When |
| --- | --- | --- |
| `native_speaker_verified` | Checked by a native speaker | Approved, with native-speaker verification |
| `approved` | Reviewed | Approved by an assigned reviewer |
| `ai_generated_unreviewed` | AI-generated, not reviewed | Origin is `ai_generated` and the text is not approved |
| `unreviewed` | Not yet reviewed | Any other unreviewed text |
| `needs_revision` | Needs changes | A reviewer asked for changes |
| `rejected` | Hidden from the public | — |

Changing the text, the back-translation or the dialect sends a translation back to `unreviewed` and clears native-speaker verification. Editing a phrase's English does the same for all of that phrase's translations; the response reports how many were sent back.

Rejected text is kept for administrators only. It is left out of public pages, dish and ingredient search terms (`content/recompute.js`) and AI grounding (`ai/ai.grounding.js`).

## Permissions and review rules

Every check below is made on the server. The client uses the `permissions` array only to decide what to show.

| Permission | Roles | Allows |
| --- | --- | --- |
| `translation:write` | `language_reviewer`, `content_editor`, `admin`, `super_admin` | Open the language admin area; add and edit phrases and translations; request AI drafts |
| `translation:verify` | Same roles | Review translations, **only in languages where the user is an assigned reviewer** |
| `language:manage` | `admin`, `super_admin` | Add and edit languages and dialects, assign reviewers, delete phrases, translations and dialects |

`language_reviewer` is a new role at the same rank as `content_editor`. Admins grant it under **Admin → Users**.

When a reviewer approves, requests changes, rejects or reopens a translation, the server checks that:

1. The user has `translation:verify` and appears in `Language.reviewers` for that language. Admins are not exempt; they must assign themselves.
2. Native-speaker verification is recorded only by reviewers whose assignment has `nativeSpeaker: true`.
3. Nobody approves text they wrote (`textBy`). Another reviewer must approve it.
4. **Request changes** and **Reject** include a note of at least 3 characters.
5. The submitted `version` matches the record. Otherwise the server answers `409 VERSION_CONFLICT`, so one reviewer cannot overwrite another's change unnoticed.

Every write is recorded in the audit log as a `language.*` action.

Ingredient names added through the hub need the `content:publish` permission to go live:

- With it, the synonym is created as `published`.
- Without it, the synonym is created as `in_review` and waits for the content team.

Food-expert verification of the ingredient (the `verification` field from Phase 4) stays separate from language review.

## Public features

| Feature | Where |
| --- | --- |
| Language directory with native names, families, countries, regions, dialect counts and reviewed-translation coverage | `/languages` |
| Search by language (name, native name, alternate names, countries) | `/languages?q=` |
| Search by dialect (the matching dialects are shown on each card) | `/languages?q=fante`, `GET /dialects?q=` |
| Filter by region of Africa | `/languages?region=` |
| Language page: allergy phrases, ingredient names, dish names, about (geography, dialects, script) | `/languages/:code` |
| Choose a dialect: shows that dialect's translations first, then general ones | Dialect selector on the language page |
| Native-language display: correct `lang` and `dir` attributes, so screen readers and fonts handle the script | Every translation |
| Click-to-copy | Copy buttons on phrases, ingredient names and dish names |
| Show to cook | A full-screen view of a phrase with the English beneath it, for showing a phone to a cook |
| Review status on every translation | Status badge on each translation |
| Disclaimer | "Not medical advice" note beside every phrase list |
| A phrase in all languages | `GET /phrases/:key` |
| Audio | Plays when a translation has an audio file (see below) |

### Selected language

The user's choice is remembered as follows:

- **Use Yoruba on Allergy Africa** on a language page stores the choice (`usePreferredLanguage`). Guests keep it in local storage; signed-in users also have it saved to their profile (`PATCH /users/me`, `preferredLanguage`).
- The AI checker uses the choice as its default answer and input language, as long as the language is enabled for AI answers; otherwise it shows a note. `/checker?lang=yo` also works.
- Community Q&A uses it as the default language for new questions. The question list can be filtered by language (`/community?language=yo`) and links to that language's phrases.

## Connection to the AI checker and community Q&A

All of these are in `server/src/modules/ai`:

- **Glossary.** `approvedGlossary(code)` collects approved phrase, ingredient and dish translations in the answer language. They are passed to the model as "REVIEWED <LANGUAGE> TERMS", with an instruction to prefer them. Unreviewed and AI-generated text is never included.
- **Phrases in answers.** For a non-English answer, `phrasesForAnswer` adds `languagePhrases` to the result. These are hub phrases for the allergens the user avoids, plus the emergency phrase when that is relevant. Each carries its review label. The result page shows them under "Phrases from our language hub", with their status and the disclaimer.
- **AI-written explanations.** These are marked "AI-generated, not reviewed by a language reviewer".
- **Q&A suggestions.** `suggestAnswer` returns `aiGenerated: true` and the `requestedLanguage`. The question card labels the suggestion "AI-generated suggestion", with its caveats.
- **AI drafts of missing phrases.** `POST /admin/languages/:code/ai-drafts` (`draftPhraseTranslations`) drafts up to 20 missing phrase translations at a time:
  - They are stored with `origin: ai_generated`, status `unreviewed` and the model name.
  - Links are stripped, and an empty answer is skipped rather than stored.
  - The prompt version is `translate.v1.0`. Usage and cost are logged in `AiUsageLog` as `translate_phrases`.
  - Drafts are only ever made for **phrases**. The hub never generates ingredient or dish names with AI.
  - Without a configured gateway, the endpoint answers `503 AI_NOT_CONFIGURED`.

## API

Public endpoints:

| Method and path | Returns |
| --- | --- |
| `GET /languages?flag=hub\|aiAnswers&q=&region=&country=` | Directory, including `matchedDialects` and `coverage` |
| `GET /languages/:code?dialect=` | Language, dialects and phrases with labels |
| `GET /languages/:code/ingredients?q=&page=&limit=` | Ingredient names in the language |
| `GET /languages/:code/dishes?q=&page=&limit=` | Dish names and descriptions in the language |
| `GET /dialects?q=&language=` | Dialect search |
| `GET /phrases/:key` | One phrase in every language |

Administration endpoints, all under `/admin/languages`:

| Method and path | Permission |
| --- | --- |
| `GET /` (with coverage), `GET /:code` (dialects, reviewers, coverage) | `translation:write` |
| `POST /`, `PUT /:code` | `language:manage` |
| `POST /:code/dialects`, `PUT /dialects/:id`, `DELETE /dialects/:id` (refused while translations use it) | `language:manage` |
| `GET /reviewer-candidates?q=`, `PUT /:code/reviewers/:userId`, `DELETE /:code/reviewers/:userId` | `language:manage` |
| `GET /phrases`, `POST /phrases`, `PUT /phrases/:key` | `translation:write` |
| `DELETE /phrases/:key` (refused while it has translations) | `language:manage` |
| `GET /:code/translations?kind=phrase\|ingredient\|dish&state=missing\|unreviewed\|ai_generated\|needs_revision\|approved\|native_verified\|rejected&q=` | `translation:write` |
| `POST /translations`, `PUT /translations/:kind/:id` | `translation:write` |
| `POST /translations/:kind/:id/review` (`approve`, `request_changes`, `reject`, `reopen`) | `translation:verify` plus a reviewer assignment |
| `DELETE /translations/:kind/:id` | `language:manage` |
| `POST /:code/ai-drafts` | `translation:write`, AI rate limit |

The full schemas are documented in the OpenAPI document at `/api/v1/docs`.

## Administration interface

The administration area is at `/admin/languages`.

- **Language list:** coverage for each language (reviewed, unreviewed, AI-generated, missing) and an **Add language** button.
- **Language page, Translations tab:**
  - Pick the kind (phrases, ingredients or dishes) and a state, which includes **Missing**.
  - Add missing translations in place, edit text and back-translation, and change dialect.
  - Review actions: **Approve**, **Approve as native speaker**, **Request changes**, **Reject** and **Reopen**.
  - Request AI drafts for missing phrases.
- **Language page, Dialects tab:** add, edit, deactivate and delete dialects.
- **Language page, Reviewers tab:** assign users as reviewers, mark them as native speakers, limit them to dialects, add notes, and see each reviewer's review counts.
- **Language page, Settings tab:** names, geography, script and direction, hub and AI-answer flags, AI prompt hint, and order.
- **Phrases:** the English phrase list (`/admin/languages/phrases`): add, edit, deactivate and delete phrases, and set their allergens and category.

## Dish names

The dish CMS and the hub edit the same names, kept in step by `language.sync.js`:

- Editing a dish's local names in the dish CMS creates, updates or removes the matching `DishTranslation` records. A changed name is sent back for review.
- Editing a dish translation in the hub rebuilds `Dish.localNames` and the dish's search terms. This changes the dish's version, so an editor who has the dish open gets a version conflict rather than overwriting the change.
- Deleting a dish deletes its translations.

## Migration of existing databases

`migrateLanguageHub` (`language.migrate.js`) runs at the start of `npm run seed`. It is idempotent: a second run changes nothing. On a database seeded before Phase 6, it:

1. Moves a language's `regions` text into `areas`, adds countries and regions, and turns dialect name strings into Dialect records.
2. Moves the old `phrases` collection into `allergyphrases` and drops the old collection.
3. Gives each translation the review fields:
   - legacy `machine` status becomes `ai_generated`; everything else becomes `imported`;
   - everything starts as `unreviewed`; a legacy "reviewed" or "verified" status is recorded in a note, not trusted.
   - The old unique index is replaced.
4. Marks ingredient synonyms without an author as `ai_generated` ("Phase 4 migration (AI-assisted)"). This is honest: those names were drafted with AI help in Phase 4.
5. Copies dishes' language-tagged local names into `DishTranslation`.

## Audio (future extension)

Audio is partly in place:

- **Built:** the `audio` field exists on every translation, the API returns it, and the phrase card plays it with a standard `<audio>` control.
- **Not built:** recording and upload. Nothing in the seed has audio.

A later phase needs:

- an upload endpoint, using the existing storage driver with audio MIME checks and a size limit;
- recording consent from the speaker, and the speaker's name;
- review of recordings by an assigned reviewer, the same way as text.

## Known limitations

- The 11 new phrases have no translations yet. They need human translators, or AI drafts followed by review.
- All seeded and migrated translations are `unreviewed`. Nothing in the seed is approved, so the glossary sent to the AI is empty until reviewers approve terms.
- Dialect alternate names and geography need review by a linguist.
- AI drafting has been tested only with a test double. It has not been run against the live model, because no key is available.
- The AI checker's removal of "safe" claims works on English text only. In other languages it relies on the prompt and on the fixed warnings.
- Dialect search covers names, alternate names and places. It does not match on spelling variants it has not been given.
