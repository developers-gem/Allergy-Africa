# Admin account setup

No API endpoint can create the first super administrator. Only a super admin can grant administrator roles.

So the first one is created from the command line, by someone with access to the production database. Every later staff account is invited from the admin area.

## 1. Create the first super administrator

1. **Register normally**:
   - Use a mailbox the operator controls long-term, for example `ops@allergyafrica.example`, not a personal address.
   - Go to `https://www.allergyafrica.example/register` and choose a strong, unique passphrase, kept in the team's password manager.
   - Confirm the email address with the link that arrives. This also proves SMTP works.
2. **Grant the role**:
   - Run the command on a machine or one-off job that has the production `MONGODB_URI`.
   - The connection string is a secret. Don't paste it into a shared terminal history; use the platform's secret injection or an environment file outside the repository.
   - The command also bumps the account's token version, so any session holding the old role stops working.
   ```bash
   # From a checkout of the deployed release:
   cd server
   npm run set-role -- ops@allergyafrica.example super_admin

   # Or inside the API container (platform shell / one-off job):
   node scripts/set-role.js ops@allergyafrica.example super_admin
   ```
   - Expected output: `ops@allergyafrica.example is now super_admin. They need to sign in again.`
   - The change is written to the audit log as **"Role set from the command line"**.
3. **Sign in again.** The **Admin** link appears in the header, and `/admin` shows the dashboard.
4. **Check:** `npm run preflight -w server` now reports `PASS Super administrator — 1 active`.

### Recommendations

- **Keep two** active super admins, held by two different people, so that losing one account never locks you out. Use super admin accounts only for administration, not for everyday posting.
- **There is no two-factor sign-in yet** (see [QA-REPORT.md](../QA-REPORT.md)). Until there is:
  - use long, unique passphrases from a password manager;
  - sign out on shared devices;
  - review **Account → Devices** regularly.
- **Restrict `set-role`.** Use it only to bootstrap or recover, and only from a trusted machine. It bypasses the rank rules, so anyone with database credentials can use it. That is one more reason to keep `MONGODB_URI` tightly held.

## 2. Configure the platform

Sign in as super admin and open **Administration → Platform settings**:

| Setting | Launch value | Notes |
| --- | --- | --- |
| New sign-ups | On | |
| Vendor registration | On, or off until moderators are trained | |
| Community posting | On, or off until moderators are in place | Posts are screened, and safety claims are held for a moderator |
| AI checks | **Off** until the live AI evaluation has been reviewed by a clinician | See [DEPLOYMENT.md](DEPLOYMENT.md#7-ai) |
| AI daily cost limit | Your budget, or leave it to the server's `AI_DAILY_COST_LIMIT` | `0` means no limit. Don't use it in production |
| Announcement | Optional, e.g. "AllergyAfrica is new: tell us what's missing" | Links must be paths on this site |

Every change is audited with the old and new values.

## 3. Invite staff

Go to **Administration → Users → Invite an account**. Enter the email address, name, role and preferred language.

- **No password is set or shown.** The person receives an email with a link to choose their own password. The link is valid for 72 hours and works once; it can be resent from the user list.
- **Rank rules:** you can only grant roles below your own, and only super admins grant `admin` or `super_admin`.

Give each person **the least powerful role that fits**:

| Role | For | Can |
| --- | --- | --- |
| `content_editor` | Dietitians and food experts | Edit, verify and publish dishes, ingredients, allergens and articles; check vendors' allergen statements; edit translations |
| `language_reviewer` | Native speakers | Add translations and phrases; review the languages they are assigned to |
| `moderator` | Community team | Moderate questions and answers, handle reports, approve vendor listings, triage feedback |
| `admin` | Operations leads | Everything above, plus users, roles below admin, AI usage and history, announcements, audit log; settings read-only |
| `super_admin` | One or two owners | Everything, plus platform settings, granting admin roles and deleting accounts (data erasure) |

**Roles & permissions** in the admin area shows the full permission matrix. The matrix is fixed in code, so changing it means a reviewed code change.

### Before launch

1. **Content editors** review every **published** dish, ingredient and allergen that is marked "awaiting review": everything in the seed data. This is part of the [launch checklist](LAUNCH-CHECKLIST.md).
2. **Language reviewers** review the allergy phrases for each language they are assigned to.

## 4. Recovering access

| Situation | Fix |
| --- | --- |
| A super admin forgot the password | **Forgot password** on the sign-in page; the reset link is emailed |
| The only super admin's mailbox is lost | Register a new account with an operator mailbox, then run `set-role … super_admin` for it (section 1). Afterwards, deactivate the old account from Administration → Users |
| An admin account may be compromised | Another super admin suspends it in Administration → Users, which ends all its sessions immediately. Then check **Audit log** for that account's actions, and rotate any secrets it could see |
| No super admin is left | Use `set-role` from a trusted machine with database access, as in section 1 |

## 5. Offboarding staff

When someone leaves:

1. Change their role to `user` in **Administration → Users**. Their staff access stops at once: tokens carrying the old role are rejected, and they stay signed in as an ordinary member. To also end every session, use **Sign out everywhere** on their account, or suspend the account.
2. Review the audit log for their recent actions.
3. Remove them from the hosting, Atlas, email, Cloudinary, AI provider and Sentry accounts, and rotate any shared secrets they knew (see [ENVIRONMENT.md](ENVIRONMENT.md#rotating-secrets)).
