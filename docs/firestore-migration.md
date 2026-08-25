# Firestore migration

## Prerequisites and setup

Create a Firestore database in the Firebase project, then create a service account with the minimum
Firestore access needed by this application. Store the **complete service-account JSON object** in the
deployment secret named `FIREBASE_SERVICE_ACCOUNT_JSON`. Do not put the JSON in source control, shell
history, or command output.

The server initializes Firebase Admin lazily, so PostgreSQL-only development does not require this
secret. Any Firestore operation fails immediately with a clear configuration error when it is missing
or malformed.

Deploy the restrictive rules and indexes before switching application traffic:

```sh
firebase deploy --only firestore:rules,firestore:indexes
```

## Dry run, import, and verification

Keep `DATABASE_URL` pointed at the existing PostgreSQL database. The migration uses `BEGIN READ ONLY`
for every PostgreSQL read and imports application-owned Drizzle tables exported by `shared/schema.ts`.
It explicitly excludes `app_shared_secrets`. Schema exports that are not present in the legacy
database are reported and skipped, which lets the import work across historical schema drift.

Run a dry run first (it reads and reports counts but performs no writes):

```sh
npx tsx scripts/migrate-postgres-to-firestore.ts --dry-run
```

Run the import, then compare collection counts:

```sh
npx tsx scripts/migrate-postgres-to-firestore.ts --verify
```

For a database already imported before search tokens were introduced, run this
one-time migration-only backfill before serving product or recipe search:

```sh
npx tsx scripts/migrate-postgres-to-firestore.ts --backfill-search-tokens
```

For a database already imported before null-safe release ordering was introduced,
backfill the derived release sort field before deploying the updated release indexes
and serving release queries:

```sh
npx tsx scripts/migrate-postgres-to-firestore.ts --backfill-release-date-sort
```

Both one-time backfills are cursor-paged and can safely be requested together:

```sh
npx tsx scripts/migrate-postgres-to-firestore.ts --backfill-search-tokens --backfill-release-date-sort
```

Release documents always retain the original nullable `releaseDate`. The derived
`releaseDateSort` stores that date when present and an earliest valid Firestore
timestamp otherwise, so descending public release queries put undated releases last.

Documents use the legacy numeric primary key as their Firestore document ID and retain `id` in the
document. Column names are converted to the schema's TypeScript field names (for example,
`user_id` becomes `userId`). Writes use batches of at most 400 documents and update per-collection
numeric ID counters. Re-running is safe for successfully written records because documents are
upserted. Once the import completes, the migration records a completion marker and a subsequent
`--verify` run is count-only; a normal rerun is blocked so stale PostgreSQL rows cannot overwrite
newer Firestore traffic. Review reported errors and rerun only before a successful import marker.

## Rollback and security

Do not decommission PostgreSQL until verification and application acceptance checks are complete.
Existing PostgreSQL sessions are deliberately **not** migrated; users must sign in again after the
cutover. To roll back, point the application storage/session integration back to PostgreSQL; the
source database remains unchanged because migration reads are read-only. If required, delete only
the newly imported Firestore collections after confirming the rollback plan.

`firestore.rules` denies all direct Firebase client SDK reads and writes. The app must access data
through its server, where Firebase Admin credentials and authorization checks remain private. Apply
least-privilege IAM to the service account, rotate credentials through the secret manager, and never
log service-account JSON or session contents.