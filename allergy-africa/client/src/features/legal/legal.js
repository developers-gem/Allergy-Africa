/**
 * Operator details for the privacy policy and terms & conditions, set at build time (client/.env):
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

const contactEmailLine = () =>
  LEGAL.email ? `**${LEGAL.email}** (or use the [feedback form](/feedback))` : "our [feedback form](/feedback)";

export function privacyText({ guestHistoryDays = 30 } = {}) {
  const postalLine = LEGAL.address ? `\n- **Postal address**: ${LEGAL.address}` : "";
  return `Allergy Africa ("we", "our", or "us") provides a mobile application (Android and iOS) and web platform for exploring African dishes, ingredients, allergen information, multilingual phrases, food vendors, AI-assisted allergen checks, and community Q&A.

This Privacy Policy explains what personal data we collect, how we use and protect it, how long we keep it, and how you can access or delete it.

## 1. Who We Are

Allergy Africa is operated by **${LEGAL.entity}**, which is the data controller responsible for your personal data.

- **Contact email**: ${contactEmailLine()}${postalLine}
- **Deletion / feedback form**: [Feedback & account request form](/feedback)

## 2. Information We Collect and Why We Use It

The Allergy Africa mobile app and website connect to the same backend service, so your account and saved data work across both.

- **Account details**: Your email address, display name, password (stored only as a one-way cryptographic hash), and—if you choose to add them—a profile photo, country, and short bio. We use this information to create and secure your account, authenticate you, and display your name on community posts.
- **Your allergy profile (optional)**:
  - **Allergens you avoid**: Used to highlight potential allergen risks and filter dishes for you.
  - **Health details (separate explicit consent required)**: Only if you turn on consent in **Account → My allergy profile**, we store your self-reported reaction severity, reaction notes per allergen, whether you carry an adrenaline auto-injector, and emergency notes. You can withdraw consent and delete these health details at any time—turning off consent and saving immediately deletes them while keeping your allergen list.
- **AI allergen checks**: The dish name, meal description, ingredient list, or local name you submit is sent to our AI provider to generate an informational analysis. Your allergy profile is never sent to the AI provider (and neither are your health details). For signed-in members, checks are saved in your AI check history until you delete them or your account is deleted.
- **Community posts, vendor listings, and feedback**: Questions, answers, feedback, and business/dish allergen disclosures you submit. Community Q&A posts and approved vendor listings are publicly visible.
- **Security and session records**: For each signed-in device, we record session details (such as device/client type, IP address, and sign-in timestamps) so you can view and revoke active sessions (including **Sign out on all devices**) and so we can detect misuse.
- **Push notification tokens (opt-in)**: If you enable notifications in **Account → Notifications**, we register your device's push notification token to deliver alerts for community activity and inbox updates. Signing out unregisters this token.
- **Staff accountability logs**: Administrative actions—such as content moderation decisions, role changes, and audited staff access to personal data—are logged for security and accountability.

We don't sell personal data, show third-party advertising, or use advertising trackers.

## 3. Mobile Device Permissions

The mobile app only requests device permissions when you use the corresponding feature:

- **Camera and Photo Library (optional)**: Requested only when you choose to take or select a profile photo (JPEG, PNG, or WebP, up to 2 MB; uploaded photos are re-encoded on our server, stripping EXIF/location metadata).
- **Notifications (optional)**: Requested only if you choose to turn on push notifications in your account settings.
- **Internet Access**: Required to connect to the Allergy Africa API for live browsing, sign-in, posting, and AI checks.

## 4. Local Device Storage, Offline Mode, and Security

- **Authentication tokens**: On the web, we use one cookie: a secure, HttpOnly sign-in cookie that keeps you signed in (strictly necessary and not used for tracking), alongside browser storage for your preferred language and any guest "foods to avoid" list. In the mobile app, your short-lived access token is held in memory only, and your refresh token is stored using platform-encrypted secure storage (\`flutter_secure_storage\`: iOS Keychain and Android Keystore) with Android device backups disabled so credentials are not copied to another device.
- **Offline cache and food guide**: Public pages you visit (dishes, ingredients, allergens, phrases, vendors, community posts) and the optional one-tap **Use offline** food-guide download are stored locally on your phone so you can search and filter dishes without a connection. Your allergen avoid list is also cached locally to power offline dish filtering.
- **Protection of health details**: Your consented allergy profile health details (reaction severity, reaction notes, adrenaline status, and emergency notes) are never stored in the offline cache on your phone.
- **Private cache cleanup**: Private account caches on your device (saved items, AI check history, and vendor dashboard drafts) are automatically deleted when you sign out or when your session ends.

## 5. Who We Share Data With

We only share data with service providers necessary to operate Allergy Africa, under agreements that restrict their use of your data:

- Hosting and database providers (where the application and database are hosted);
- AI provider (receives only the query text submitted in AI checks and community AI tools—never your allergy profile);
- Email provider (sends email verification, password reset, email change, and account notices);
- Image storage provider (stores uploaded profile and listing images);
- Push notification services (Google Firebase Cloud Messaging and Apple Push Notification service, only if you opt in to push notifications);
- Error-monitoring service, if enabled (receives technical crash/error diagnostics with your name, email, IP address, and input text scrubbed).

Some service providers may process data outside your country. Where required by law, we put appropriate transfer safeguards in place.

## 6. Data Retention Policy

We keep personal data only for as long as needed to provide the service, protect user safety, and meet security and legal obligations:

- **Account profile & credentials**: *While your account is active* — Erased and anonymised upon account deletion.
- **Allergy profile (allergen list)**: *While your account is active, or until deleted* — Never sent to the AI provider.
- **Allergy profile health details**: *Only while consent is active* — Immediately deleted if consent is withdrawn, profile is deleted, or account is deleted. Never cached offline.
- **Saved dishes, ingredients & vendors**: *While your account is active, or until removed* — Erased upon account deletion; wiped from mobile device cache on sign-out.
- **AI check history (signed-in members)**: *Until deleted by you or upon account deletion* — Does not store your allergy profile.
- **AI check history (guests without an account)**: *${guestHistoryDays} days* — Automatically deleted after ${guestHistoryDays} days (subject to server configuration).
- **AI usage & cost logs (no query text)**: *Up to 12 months* — Used for cost monitoring, rate limiting, and abuse prevention.
- **In-app notifications**: *180 days* — Automatically aged out or erased on account deletion.
- **Push notification device tokens**: *While notifications are enabled and signed in* — Unregistered when you turn off notifications or sign out.
- **Sessions & refresh tokens**: *Up to 30 days per session (max 10 active sessions)* — Revoked immediately on sign-out, "Sign out on all devices", password reset, deactivation, or suspension.
- **Email verification & change tokens**: *24 hours (single-use)* — Invalidated upon use or replacement.
- **Password reset tokens**: *60 minutes (72 hours for staff-invited accounts; single-use)* — Stored only as a cryptographic hash.
- **Community Q&A posts**: *While the service operates* — Attributed to "Deleted member" if the author's account is deleted.
- **Vendor listings**: *While active/published* — Must be removed or transferred before an owner's account can be deleted.
- **Security & staff audit logs**: *As long as required for security and accountability* — Access restricted to authorised administrators.
- **Mobile offline cache**: *Until updated, cleared, or app uninstall* — Public guide data only; private caches are cleared on sign-out.

## 7. Data Deletion Policy and How to Delete Your Data

### A. Deleting Specific Data Yourself

- **Health details**: In the mobile app, go to **Account → My allergy profile**, switch off **"Store my reaction details and emergency notes"**, and tap **Save profile** to delete all stored reaction and emergency details immediately. To delete your entire allergy profile, use **Account → Allergy profile** on the website.
- **Saved items & AI check history**: Unsave items anytime in the app, and delete individual AI history records via **Account → AI history** on the website.
- **Device sessions, push tokens & local cache**: Tap **Sign out** (or **Sign out on all devices**) in **Account** to revoke sessions, unregister your push token, and wipe private cached data from your phone. Uninstalling the app removes all remaining local offline downloads.
- **Vendor drafts**: Unsubmitted drafts can be deleted under **Account → My businesses**.

### B. Requesting Full Account Deletion

Because Allergy Africa uses a shared web/mobile account system and accounts owning vendor listings require ownership checks, full permanent account deletion is processed by an administrator upon request:

1. ${LEGAL.email ? `Email **${LEGAL.email}** from your registered email address with the subject **"Account Deletion Request"** (or submit a request via the [feedback form](/feedback)).` : `Submit a request with the subject **"Account Deletion Request"** via the [feedback form](/feedback) using your registered email address.`}
2. If you own any vendor listings, delete drafts or let us know whether published listings should be removed or transferred first (accounts with active vendor listings cannot be deleted until those listings are resolved).
3. We will verify your request and complete permanent deletion within 14 to 30 days.

*(Note: If you deactivate your account on the website, all sessions are ended and sign-in is blocked immediately, whereas full deletion permanently erases your personal data as listed below.)*

### C. What Happens When Your Account Is Deleted

- **Permanently erased**: Your email address (replaced with an unidentifiable placeholder), display name (replaced with "Deleted member"), profile photo, bio, country, region, allergy profile (allergens and health details), saved items, saved discussions, AI check history, notifications, push tokens, active sessions, and pending email tokens.
- **Anonymised**: Community questions and answers remain visible for community continuity, shown only as written by "Deleted member".
- **Delinked**: AI usage metrics (without query text) and submitted feedback are detached from your identity and kept only in non-identifying form. Security and audit records retain non-identifying system references where required for accountability.

## 8. Your Privacy Rights

Depending on where you live—including under the Nigeria Data Protection Act (NDPA), South Africa's Protection of Personal Information Act (POPIA), Kenya's Data Protection Act, or the UK/EU GDPR—you may have the right to:

- Access the personal data we hold about you;
- Correct inaccurate personal data;
- Request deletion of your personal data;
- Object to or restrict certain processing;
- Withdraw consent at any time (without affecting prior lawful processing);
- Lodge a complaint with your national data protection authority.

You can manage most settings directly in your account. For any privacy request, ${contactLine()}.

## 9. Children's Privacy

Allergy Africa is not intended for children under 13 to use independently. A parent or guardian may use the app to look up food and allergen information for a child.

## 10. Changes to This Privacy Policy

We may update this Privacy Policy when our features or legal obligations change. When we do, we will update the "Last updated" date at the top of this page.`;
}

export function termsText() {
  return `Allergy Africa ("we", "our", or "us") provides a mobile application (Android and iOS) and web platform for exploring African dishes, ingredients, allergen information, multilingual phrases, food vendors, AI-assisted allergen checks, and community Q&A.

## 1. About These Terms

These Terms & Conditions govern your use of the Allergy Africa web platform and mobile applications, operated by **${LEGAL.entity}**. By creating an account or using Allergy Africa, you agree to these terms. If you do not agree, please do not use the service.

For questions about these terms, ${contactLine()}.

## 2. Educational Information, Not Medical Advice

Allergy Africa provides general, educational information about ingredients and allergens commonly found in African dishes. It is **not medical advice** and does not replace a doctor, allergist, or dietitian.

- **No dish is ever confirmed safe.** Recipes, brands, preparation methods, and kitchens vary. A dish showing no allergen, a filter match, or an AI check that finds none does not mean the dish is free of it. Always ask the person who prepared the food, check product labels, and carry any medication you have been prescribed.
- **AI answers can be wrong.** AI allergen checks and community AI tools are generated automatically and may miss ingredients, local variations, or cross-contact risks. They are not reviewed by a medical professional.
- **Community answers and vendor listings.** Community Q&A posts reflect members' own experiences and opinions, and vendor listings (including ingredient and allergen disclosures) are provided by the businesses themselves. Moderation or approval of a vendor listing does not verify every claim or mean the vendor's food is free of any allergen.
- **Offline cache limitations.** When using the mobile app's offline food-guide download, dish and vendor details reflect the last synced version and may not include recent updates or corrections.
- **Emergencies.** Allergy profile health details and emergency notes are stored only as a personal reference and do not provide medical monitoring or emergency dispatch. In an emergency, call your local emergency number straight away.

To the fullest extent permitted by law, we are not liable for allergic reactions, illness, or other harm resulting from relying on information on the website or mobile app. Nothing in these terms limits liability that cannot be limited by law.

## 3. Eligibility and Your Account

- **Age requirement**: Allergy Africa is not intended for independent use by children under 13. A parent or guardian may use the platform to look up allergen information for a child.
- **Shared web and mobile account**: Your account works across both the website and mobile app. Keep your password confidential and notify us immediately if you suspect unauthorised access.
- **Sessions and security**: You are responsible for activity under your account. You can review active devices and end sessions anytime via **Account → Sessions** or **Sign out on all devices**.
- **Accurate vendor information**: If you register a business or submit dish disclosures, you must provide accurate, up-to-date information and promptly update disclosures when recipes or ingredients change.

## 4. Acceptable Use and User Content

- **Your ownership**: You keep ownership of the questions, answers, comments, feedback, photos, and vendor listings you submit. You grant us a worldwide, non-exclusive licence to store, display, distribute, and moderate that content on Allergy Africa, including retaining anonymised Q&A contributions (attributed to **"Deleted member"**) after account deletion.
- **Prohibited content and conduct**: You must not post anything unlawful, abusive, fraudulent, or misleading about food allergens, nor share another person's personal or health information without permission. Never claim that any dish, ingredient, or vendor product is **"allergen-free"** or **"safe"** for others.
- **Moderation and enforcement**: We may screen, hold, edit for safety clarity, hide, or remove content—and suspend or terminate accounts—that violate these rules or pose a safety risk.

## 5. Deactivation and Account Deletion

- You can **deactivate** your account from your account settings on the website, which immediately ends all active sessions and blocks sign-in.
- You can request **permanent account deletion** by following the process in our [Privacy Policy](/privacy) (or via ${contactEmailLine()}). Accounts that own active vendor listings must remove or transfer those listings before permanent deletion can be completed.

## 6. Intellectual Property and Platform Availability

- The Allergy Africa name, design, software, curated knowledge-base structure, and editorial content (excluding user-submitted posts and vendor listings) belong to **${LEGAL.entity}** or its licensors and are protected by applicable intellectual property laws.
- We may update, modify, pause, or discontinue any feature (including AI checks, offline sync, or mobile app versions) at any time without liability.

## 7. Changes to These Terms

We may update these Terms & Conditions when our features or legal obligations change, and we will update the "Last updated" date at the top of this page. Continued use of Allergy Africa after changes take effect means you accept the updated terms.

## 8. Privacy

How we collect, store, share, and delete personal data is described in our [Privacy Policy](/privacy).`;
}
