/**
 * Operator details for the privacy notice and terms, set at build time (client/.env):
 *   VITE_LEGAL_ENTITY         the organisation responsible for the service (data controller)
 *   VITE_LEGAL_CONTACT_EMAIL  privacy and legal contact
 *   VITE_LEGAL_ADDRESS        postal address (optional)
 *   VITE_LEGAL_UPDATED        date the texts were last changed, e.g. 2027-01-15
 *   VITE_LEGAL_APPROVED       "true" once a lawyer has reviewed the texts for the countries you serve
 *
 * The texts describe what this software actually does with data. They are a starting point drafted
 * from the code, not legal advice: until VITE_LEGAL_APPROVED=true the pages say they are under review.
 */
const env = import.meta.env;

export const LEGAL = Object.freeze({
  entity: env.VITE_LEGAL_ENTITY || "the operator of AllergyAfrica",
  email: env.VITE_LEGAL_CONTACT_EMAIL || "",
  address: env.VITE_LEGAL_ADDRESS || "",
  updated: env.VITE_LEGAL_UPDATED || "",
  approved: env.VITE_LEGAL_APPROVED === "true",
});

export const contactLine = () =>
  LEGAL.email ? `email **${LEGAL.email}**${LEGAL.address ? ` or write to ${LEGAL.address}` : ""}` : "use the [feedback form](/feedback)";

export function privacyText({ guestHistoryDays = 30 } = {}) {
  return `## Who we are

AllergyAfrica is run by ${LEGAL.entity}, which is responsible for your personal data (the "data controller"). For any privacy question or request, ${contactLine()}.

## What we collect and why

- **Account details**: your email address, display name, password (stored only as a one-way hash) and, if you add them, a profile photo, country and short bio. Used to run your account and show your name on posts.
- **Your allergy profile** (optional): the allergens you avoid, how severe your reactions are, and, only if you give separate consent, health details such as reaction notes, emergency notes and whether you carry adrenaline. Used only to highlight dishes and ingredients for you. You can withdraw consent and delete these details at any time in your account.
- **AI allergen checks**: the dish or question you type is sent to our AI provider to be analysed. Your allergy profile is never sent with it. The question and answer are stored only if you choose to save them: signed-in members keep saved checks until they delete them; checks saved without an account are deleted after ${guestHistoryDays} days.
- **Community posts, vendor listings and feedback**: what you choose to publish or send us. Community posts and approved vendor listings are public.
- **Security records**: for each signed-in device we keep the browser type, IP address and sign-in times, so you can see and end your sessions and so we can detect misuse. Sessions expire when you sign out or after a period of inactivity.
- **Records of staff actions**: actions such as moderation decisions, role changes and staff access to personal data are logged for accountability.

We don't sell personal data, show advertising or use advertising trackers.

## Cookies and local storage

We use one cookie: a secure, HTTP-only sign-in cookie that keeps you signed in. It is strictly necessary and is not used for tracking. Your browser also stores, on your device only, your preferred language and any "foods to avoid" list you set without an account.

## Who we share data with

Only service providers that help us run AllergyAfrica, under contracts that restrict their use of the data:

- hosting and database providers (where the service and its data are stored);
- our AI provider (receives the text of AI checks and community AI suggestions);
- our email provider (sends account and notification emails);
- our image storage provider (stores uploaded photos);
- an error-monitoring service, if enabled (receives technical error reports without your name, email, IP address or what you typed).

Some of these providers process data outside your country. Where the law requires it, we use appropriate safeguards for these transfers.

## How long we keep data

- Account data: while your account exists. When an account is deleted, its email, name, profile, allergy profile, saved items, AI check history and notifications are erased. Community posts stay visible, shown as written by "Deleted member".
- Guest AI checks: ${guestHistoryDays} days. AI usage records without the question text: up to 12 months, for cost and abuse monitoring.
- Notifications: 180 days. Security and staff-action records: as long as needed for security and accountability.

## Your rights

Depending on where you live (for example under Nigeria's Data Protection Act, South Africa's POPIA, Kenya's Data Protection Act or the GDPR), you can ask to access, correct or delete your personal data, object to or restrict its use, and withdraw consent. You can edit or delete most of your data yourself in your account. To have your account deleted, or for any other request, ${contactLine()}. You can also complain to your national data protection authority.

## Children

AllergyAfrica is not intended for children under 13 to use on their own. A parent or guardian may use it to look up information for a child.

## Changes

We will update this notice when our practices change, and show the date of the latest version at the top of this page.`;
}

export function termsText() {
  return `## About these terms

These terms apply to your use of AllergyAfrica, run by ${LEGAL.entity}. By using the site you agree to them. Questions: ${contactLine()}.

## Educational information, not medical advice

AllergyAfrica provides general, educational information about ingredients and allergens commonly found in African dishes. It is **not medical advice** and does not replace a doctor, allergist or dietitian.

- **No dish is ever confirmed safe.** Recipes, brands and kitchens vary. A dish showing no allergen, or an AI check that finds none, does not mean the dish is free of it. Always ask the person who prepared the food, check labels, and carry any medication you have been prescribed.
- **AI answers can be wrong.** AI allergen checks are generated automatically and may miss ingredients or allergens. They are not reviewed by a medical professional.
- **Community answers** are members' own experiences and opinions, and **vendor listings** are provided by the businesses. We moderate them but cannot verify everything they say. An approved vendor listing does not mean the vendor's food is free of any allergen.
- In an emergency, call your local emergency number straight away.

To the extent the law allows, we are not liable for reactions or other harm resulting from relying on information on the site. Nothing in these terms limits liability that cannot be limited by law.

## Your account

Keep your password private and tell us if you think someone else has used your account. You are responsible for what is posted from it. You must give accurate information when registering a vendor listing.

## What you post

You keep ownership of what you post. You give us permission to display, store and moderate it on AllergyAfrica, including after your account is deleted (shown as "Deleted member"). Don't post anything unlawful, misleading about allergens, abusive, or that includes other people's personal or health information. Never claim that a dish or product is "safe" or "allergen-free" for others. We may hide or remove content and suspend accounts that break these rules.

## Changes and availability

We may change or pause features, and update these terms. We will show the date of the latest version at the top of this page. Continued use after a change means you accept the updated terms.

## Privacy

How we handle personal data is described in our [privacy notice](/privacy).`;
}
