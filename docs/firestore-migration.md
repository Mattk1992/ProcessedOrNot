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
for every PostgreSQL read and imports only Drizzle tables exported by `shared/schema.ts`, plus the
existing `session` table. `app_shared_secrets` is explicitly excluded.

Run a dry run first (it reads and reports counts but performs no writes):

```sh
npx tsx scripts/migrate-postgres-to-firestore.ts --dry-run
```

Run the import, then compare collection counts:

```sh
npx tsx scripts/migrate-postgres-to-firestore.ts --verify
```

Documents use the legacy numeric primary key as their Firestore document ID and retain `id` in the
document. Column names are converted to the schema's TypeScript field names (for example,
`user_id` becomes `userId`). Writes use batches of at most 400 documents. Re-running is safe for
successfully written records because documents are upserted. Review reported errors and rerun after
correcting invalid source data.

## Rollback and security

Do not decommission PostgreSQL or point routes/storage at Firestore until verification and application
acceptance checks are complete. To roll back, continue serving PostgreSQL and remove any Firestore
integration from the deployment; the source database remains unchanged because migration reads are
read-only. If required, delete only the newly imported Firestore collections after confirming the
rollback plan.

`firestore.rules` denies all direct Firebase client SDK reads and writes. The app must access data
through its server, where Firebase Admin credentials and authorization checks remain private. Apply
least-privilege IAM to the service account, rotate credentials through the secret manager, and never
log service-account JSON or session contents.