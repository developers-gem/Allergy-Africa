# Rollback procedure

Use this when a release causes errors, broken pages, wrong food information, or a security problem. **Roll back first and investigate afterwards.** A rollback takes minutes; a fix under pressure takes longer and risks more.

## Decide

Roll back if any of these is true after a deploy:

- `/api/v1/ready` fails, or the error rate in Sentry or the logs is clearly above the pre-deploy baseline.
- A core journey is broken: browsing dishes, sign-in, registration, the checker, or the admin area.
- Food-safety content is shown wrongly: allergens missing from a dish, or a warning or disclaimer missing.
- A security or privacy regression: data visible to the wrong people, a missing permission check, or secrets in logs.
- The remote smoke test fails.

Tell the team in the incident channel: what you saw, the time (UTC), and "rolling back to <previous release>".

## Keep these ready before every deploy

- **API:** the previous image tag, for example `allergy-africa-api:v1.0.3`. Platforms that keep previous deploys also offer *Rollback / Redeploy previous*.
- **Web client:** the previous deployment in the static host's dashboard. Cloudflare Pages, Netlify and Vercel keep every deployment and can restore one instantly.
- **Database:** the time of the deploy (UTC). Atlas point-in-time restore can return to any moment within the window.
- **Release notes:** whether this release changed the database. That covers new seed or migration steps, new unique indexes, and changed document shapes.

## 1. Mitigate immediately (optional, seconds)

Use **Administration → Platform settings** (super admin) to switch off the affected area while you roll back:

| Problem area | Switch off |
| --- | --- |
| AI checks | **AI checks** |
| Posting | **Community posting** |
| Sign-ups | **New sign-ups** |
| Vendor listings | **Vendor registration** |

Optionally, show an announcement banner: "Some features are paused while we fix a problem."

## 2. Roll back the web client (about 1 minute)

1. In the static host, **restore the previous deployment**. Alternatively, rebuild the previous Git tag with the same `VITE_*` variables.
2. Check that `https://www.allergyafrica.example/` loads, and that the page source references the old asset hashes.

Already-open tabs that ask for a page chunk which no longer exists reload themselves once (built-in stale-chunk recovery). Users don't need to do anything.

## 3. Roll back the API (about 2–5 minutes)

1. Redeploy the **previous image tag**, or use the platform's rollback to the previous deploy, with the **same environment variables**.
2. Wait for the health check. Then confirm the release:
   ```bash
   curl -s https://api.allergyafrica.example/api/v1/health
   # {"data":{"status":"ok",…,"release":"v1.0.3"}}
   curl -s https://api.allergyafrica.example/api/v1/ready
   ```
3. Run the remote smoke test against the old release:
   ```bash
   SMOKE_SITE_URL=https://www.allergyafrica.example SMOKE_API_URL=https://api.allergyafrica.example/api/v1 SMOKE_EXPECT_RELEASE=v1.0.3 npm run test:prod-smoke
   ```

If the release changed both the API contract and the client, roll back the **client first**, then the API. That is the reverse of the deploy order, so each step pairs an old client with an API that still supports it.

## 4. Database

Most releases don't need a database rollback.

| What the release did | What to do |
| --- | --- |
| Code only | Nothing |
| Added indexes | Nothing. Extra indexes don't affect the old release. Drop them later if they're unwanted (`npm run db:indexes` lists indexes that aren't in the code) |
| Ran the seed or migrations that **added** fields or records | Usually nothing: the old release ignores fields it doesn't know. Check the release notes |
| Changed or removed data in a way the old release can't read, or corrupted data | Restore with point-in-time restore to just **before the deploy**, into a new cluster, then switch over ([DATABASE-BACKUP.md §3a](DATABASE-BACKUP.md#3a-point-in-time-restore-with-atlas-for-incidents)). Writes made since then (new accounts, posts) are lost, so record the window |

**Never run `npm run seed -- --reset` as a rollback.** It overwrites editors' work.

## 5. Configuration rollback

If the incident came from a changed environment variable rather than code:

1. Restore the previous value in the platform's secret or variable store, and redeploy or restart.
2. Run `npm run preflight -w server` (in the container: `node scripts/preflight.js`).

The API refuses to start with an invalid production configuration, so a bad value usually shows up as a failed deploy rather than a broken site. Platforms with health-checked deploys keep the old instances serving until the new ones are healthy.

## 6. After the rollback

1. Re-enable any features you switched off in step 1.
2. Confirm in Sentry and the logs that the error rate is back to the baseline.
3. Write a short incident note, kept with the release notes:
   - timeline;
   - impact (users, data, duration);
   - cause;
   - what will prevent it happening again.
4. If personal data was exposed, follow [DATABASE-BACKUP.md §6](DATABASE-BACKUP.md#6-personal-data-incidents). Legal deadlines may apply.
5. Fix the problem on a branch. Add a test that would have caught it. Redeploy through the normal [launch checklist](LAUNCH-CHECKLIST.md) section G.

## Rehearse

Once before launch, and then every quarter, roll back on **staging**:

- deploy a release;
- roll back the client and the API;
- run the remote smoke test;
- time it.

Everyone on call should have done it at least once.
