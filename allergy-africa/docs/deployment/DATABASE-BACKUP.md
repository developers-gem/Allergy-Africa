# Database backup and restore guide

AllergyAfrica stores everything in one MongoDB database: accounts, allergy profiles, saved AI checks, community posts, vendor listings, reference food data and audit records.

Uploaded images live in Cloudinary, or on the API's volume with local storage. They are covered in [section 5](#5-images).

There are two layers of protection:

1. **Atlas cloud backup.** This is the primary layer: automatic snapshots plus point-in-time restore, managed by Atlas.
2. **Logical off-site copies.** These come from `npm run db:backup`. They are independent of Atlas and your Atlas account, they are portable to any MongoDB, and they are what you use to test restores.

**Backups contain personal and health-related data.** Treat every copy as production data:

- encrypt it at rest;
- restrict access to the people who operate the service;
- delete it when its retention period ends;
- list it in your records of processing.

## 1. Atlas cloud backup (primary)

On a dedicated cluster, under **Backup**:

1. Turn on **Cloud Backup** and **Continuous Cloud Backup** (point-in-time restore).
2. Set a snapshot schedule and retention. Suggested starting point:

   | Snapshot | Keep |
   | --- | --- |
   | Point-in-time window | 7 days |
   | Daily | 7 days |
   | Weekly | 4 weeks |
   | Monthly | 12 months |

   Atlas's current options and prices vary by tier and region. Check them in the console.
3. Optional: enable **Multi-Region Snapshot Distribution**, to keep copies in a second region.
4. **Alerts:** under *Project → Alerts*, alert on backup failure and on a missed snapshot.

**Objectives with this setup**

| Objective | Target |
| --- | --- |
| Recovery point objective (RPO) | Minutes. Point-in-time restore can go back to just before an incident |
| Recovery time objective (RTO) | Under an hour for the current data size, including verification |

## 2. Logical backups (off-site copy)

`server/scripts/db-backup.js` needs nothing but Node and the server's dependencies. It writes one gzip file of Extended JSON:

- every collection, with document types (ObjectIds, dates, decimals) preserved exactly;
- every index definition, including TTL options;
- a manifest with document counts.

The file is created readable by its owner only.

### Run a backup

Use the read-only backup user from [DEPLOYMENT.md](DEPLOYMENT.md#3-database-mongodb-atlas):

```bash
cd server
MONGODB_URI='<backup user connection string>' npm run db:backup                   # → backups/allergy-africa-<db>-<timestamp>.ndjson.gz
MONGODB_URI='…' npm run db:backup -- /secure/path/aa-$(date -u +%F).ndjson.gz     # explicit path
```

In the API container, run `node scripts/db-backup.js /tmp/backup.ndjson.gz`, then copy the file out. The container's own disk is temporary.

The output lists each collection with its document and index counts. Running a backup while the app is live is fine: counts may drift by a few documents, and the restore reports any difference.

### Schedule and storage

Run it **daily** from a scheduled job: the platform's cron job, a CI schedule, or a small VM.

1. Encrypt the file before it leaves the machine, for example `age -r <public key> backup.ndjson.gz > backup.ndjson.gz.age`. The private key stays offline, with two named people.
2. Upload it to object storage in a **different provider or account** from Atlas, for example an S3 or R2 bucket:
   - versioning and object lock (write-once) turned on;
   - a lifecycle rule that deletes copies after 35 days;
   - monthly copies kept for 12 months.
3. Delete the local unencrypted file.
4. Alert if the job fails, or if no new object appears for 2 days.

`backups/` and `*.ndjson.gz` are git-ignored. **Never commit a backup.**

## 3. Restore procedures

### 3a. Point-in-time restore with Atlas (for incidents)

Use this for accidental deletion, a bad data migration, or corruption.

1. **Stop writes.**
   - Turn off registration, community posting and AI in **Administration → Platform settings**.
   - If the damage is still spreading, scale the API to zero or put the site in maintenance.
   - Note the time of the incident (UTC).
2. In Atlas, go to **Backup → Restore → Point in Time**. Choose a time just before the incident.
3. **Restore to a new cluster** (or a staging cluster), **not** over production.
   - This keeps the damaged data available for investigation.
   - It also lets you check the restore before switching.
4. Check the restored data:
   ```bash
   MONGODB_URI='<restored cluster URI>' npm run db:indexes -w server    # all indexes present
   MONGODB_URI='<restored cluster URI>' npm run preflight -w server     # data counts, settings, super admin
   ```
   Then spot-check the affected records.
5. Switch over by choosing one of these:
   - Point the API's `MONGODB_URI` at the restored cluster and redeploy.
   - Use Atlas's restore into the production cluster, during a maintenance window, once you're sure.
6. Re-enable features. Record the incident, and the data lost between the restore point and the cutover. Notify users or authorities if the law requires it (see [section 6](#6-personal-data-incidents)).

### 3b. Restore from a logical backup

`db-restore.js` refuses to write into a database that already has data. It only does so with `--drop --yes`.

```bash
cd server
# 1. Decrypt the copy.
age -d -i key.txt aa-2027-01-15.ndjson.gz.age > /tmp/restore.ndjson.gz
# 2. Restore into a NEW database on the target cluster (safe, never touches existing data):
MONGODB_URI='<target cluster URI>' npm run db:restore -- /tmp/restore.ndjson.gz --to allergy-africa-restored
# 3. Verify:
MONGODB_URI='<target cluster URI with /allergy-africa-restored>' npm run db:indexes
MONGODB_URI='<same>' npm run preflight
# 4. Switch the API's MONGODB_URI to the restored database and redeploy,
#    or, only during a maintenance window, restore over the live database:
MONGODB_URI='<production URI>' npm run db:restore -- /tmp/restore.ndjson.gz --drop --yes
# 5. Delete the decrypted file.
shred -u /tmp/restore.ndjson.gz
```

The restore:

- creates each collection with its original options;
- inserts the documents;
- creates the indexes last, so unique indexes validate the restored data;
- compares the document counts with the backup's manifest.

TTL indexes start expiring old guest checks, sessions and tokens straight away, as they do in production.

### After any restore

- **Sessions:** refresh sessions from the backup become valid again. If the incident involved a compromise, end every session:
  ```js
  db.sessions.deleteMany({}); db.refreshtokens.deleteMany({})
  ```
  Then rotate `JWT_ACCESS_SECRET` ([ENVIRONMENT.md](ENVIRONMENT.md#rotating-secrets)).
- **Account deletions:** accounts deleted after the backup was taken come back. Repeat those deletions from the audit log (Administration → Audit log, filter "Account deleted").
- **Images:** images uploaded after the backup are still in Cloudinary, but no record refers to them.

## 4. Test restores quarterly

A backup that has never been restored is not a backup. Every quarter:

1. Take the latest off-site copy and restore it into a scratch database, using step 3b with `--to allergy-africa-restore-test`.
2. Run `npm run db:indexes` and `npm run preflight` against it.
3. Restore an Atlas snapshot to a temporary cluster and check that it starts.
4. Record the date, the duration and any problems. Drop the scratch database and the temporary cluster.

`npm run test:prod-smoke` and `server/tests/backup.test.js` also run a backup-and-restore round trip on every test run. They check every collection, document, index and TTL option, and that existing data is never overwritten without `--drop`.

## 5. Images

- **Cloudinary.** Images are stored redundantly by Cloudinary. If you need your own copy, use Cloudinary's backup add-on, or export the folder `CLOUDINARY_FOLDER` periodically with Cloudinary's Admin API or CLI.
- **Local storage (`STORAGE_DRIVER=local`).** Include the `UPLOAD_DIR` volume in daily snapshots, on the same schedule as the logical backup.

## 6. Personal-data incidents

If a backup copy is lost or exposed, or production data is accessed without authorisation, treat it as a personal-data breach:

1. Contain it: rotate the affected credentials and revoke access.
2. Assess which data and which people are affected.
3. Notify the regulator and the people affected where the law requires it. Deadlines can be short: under the GDPR and Nigeria's NDPA, regulators must be notified within 72 hours of becoming aware. Check each country you serve with your lawyer.
4. Record what happened, and what changed as a result.
