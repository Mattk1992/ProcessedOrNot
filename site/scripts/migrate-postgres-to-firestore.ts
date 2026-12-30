import { getTableColumns, getTableName, isTable, type Table } from "drizzle-orm";
import { FieldPath } from "firebase-admin/firestore";
import * as schema from "../shared/schema";
import { pool } from "../server/db";
import { getFirestoreDb, sanitizeForFirestore } from "../server/firestore";

const BATCH_LIMIT = 400;
const EXCLUDED_TABLES = new Set(["app_shared_secrets"]);
const RELEASE_DATE_SORT_SENTINEL = new Date("0001-01-01T00:00:00.000Z");
const SEARCHABLE_FIELDS: Record<string, string[]> = {
  products: ["barcode", "productName", "brands", "ingredientsText"],
  fdc_branded_foods: ["brandOwner", "brandName", "description", "gtinUpc"],
  blog_posts: ["title", "excerpt", "content"],
};

type Row = Record<string, unknown>;
type MigrationCounts = { read: number; written: number; errors: number };

function applicationTables(): Table[] {
  const tables: Table[] = [];
  for (const candidate of Object.values(schema)) {
    if (isTable(candidate) && !EXCLUDED_TABLES.has(getTableName(candidate))) {
      tables.push(candidate);
    }
  }
  return tables;
}

function quoteIdentifier(identifier: string): string {
  return `"${identifier.replace(/"/g, "\"\"")}"`;
}

function firestoreRow(table: Table, row: Row): Row {
  const columns = getTableColumns(table);
  const fieldNames = new Map(
    Object.entries(columns).map(([fieldName, column]) => [column.name, fieldName]),
  );
  const document: Row = {};
  for (const [columnName, value] of Object.entries(row)) {
    document[fieldNames.get(columnName) ?? columnName] = value;
  }
  const tableName = getTableName(table);
  if (tableName === "weight_entries" || tableName === "user_weight_entries") {
    document.sourceCollection = tableName;
  }
  if (tableName === "releases") {
    document.releaseDateSort = document.releaseDate ?? RELEASE_DATE_SORT_SENTINEL;
  }
  const fields = SEARCHABLE_FIELDS[tableName];
  if (fields) {
    document.searchTokens = normalizedSearchTokens(fields.map((field) => document[field]).join(" "));
  }
  return sanitizeForFirestore(document);
}

function normalizedSearchTokens(value: unknown): string[] {
  const tokens = new Set<string>();
  String(value ?? "")
    .toLocaleLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .forEach((word) => {
      for (let length = 1; length <= Math.min(word.length, 32); length++) {
        tokens.add(word.slice(0, length));
      }
    });
  return [...tokens];
}

async function readTablePages(
  tableName: string,
  visit: (rows: Row[]) => Promise<void>,
): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN READ ONLY");
    let lastId: string | number | undefined;
    while (true) {
      const result = lastId === undefined
        ? await client.query<Row>(
            `SELECT * FROM ${quoteIdentifier(tableName)} ORDER BY ${quoteIdentifier("id")} ASC LIMIT ${BATCH_LIMIT}`,
          )
        : await client.query<Row>(
            `SELECT * FROM ${quoteIdentifier(tableName)} WHERE ${quoteIdentifier("id")} > $1 ORDER BY ${quoteIdentifier("id")} ASC LIMIT ${BATCH_LIMIT}`,
            [lastId],
          );
      if (!result.rows.length) break;
      await visit(result.rows);
      const nextId = result.rows[result.rows.length - 1].id;
      if (typeof nextId !== "string" && typeof nextId !== "number") {
        throw new Error(`${tableName} row is missing a string or numeric id`);
      }
      lastId = nextId;
      if (result.rows.length < BATCH_LIMIT) break;
    }
    await client.query("ROLLBACK");
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

async function tableExists(tableName: string): Promise<boolean> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN READ ONLY");
    const result = await client.query<{ exists: boolean }>(
      "SELECT to_regclass($1) IS NOT NULL AS exists",
      [`public.${tableName}`],
    );
    await client.query("ROLLBACK");
    return result.rows[0]?.exists === true;
  } finally {
    client.release();
  }
}

async function sessionTableExists(): Promise<boolean> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN READ ONLY");
    const result = await client.query<{ exists: boolean }>(
      "SELECT to_regclass('public.session') IS NOT NULL AS exists",
    );
    await client.query("ROLLBACK");
    return result.rows[0]?.exists === true;
  } finally {
    client.release();
  }
}

async function writeRows(
  collectionName: string,
  rows: Row[],
  dryRun: boolean,
  counts: MigrationCounts,
): Promise<void> {
  counts.read += rows.length;
  if (dryRun) return;
  if (rows.length > BATCH_LIMIT) {
    throw new Error(`Migration write chunk exceeds the ${BATCH_LIMIT}-document limit`);
  }
  const firestore = getFirestoreDb();

  try {
    const batch = firestore.batch();
    for (const row of rows) {
      const id = row.id ?? row.sid;
      if (typeof id !== "string" && typeof id !== "number") {
        throw new Error(`${collectionName} row is missing a string or numeric id`);
      }
      batch.set(firestore.collection(collectionName).doc(encodeURIComponent(String(id))), row);
    }
    await batch.commit();
    counts.written += rows.length;
  } catch (batchError) {
    // This fallback is strictly bounded to one source page.
    for (const row of rows) {
      try {
        const id = row.id ?? row.sid;
        if (typeof id !== "string" && typeof id !== "number") {
          throw new Error("missing string or numeric id");
        }
        await firestore
          .collection(collectionName)
          .doc(encodeURIComponent(String(id)))
          .set(row);
        counts.written++;
      } catch (error) {
        counts.errors++;
        console.error(
          `Migration error in ${collectionName} document ${String(row.id ?? row.sid ?? "unknown")}: ${error instanceof Error ? error.message : "unknown error"}`,
        );
      }
    }
    console.error(
      `Batch retry required for ${collectionName}: ${batchError instanceof Error ? batchError.message : "unknown error"}`,
    );
  }
}

async function advanceCounter(collectionName: string, rows: Row[], dryRun: boolean): Promise<void> {
  if (dryRun) return;
  const ids = rows
    .map((row) => row.id)
    .filter((id): id is number => typeof id === "number" && Number.isSafeInteger(id));
  if (!ids.length) return;
  const counter = getFirestoreDb().collection("system_counters").doc(collectionName);
  const importedMaximum = Math.max(...ids);
  await getFirestoreDb().runTransaction(async (transaction) => {
    const storedValue = Number((await transaction.get(counter)).data()?.value ?? 0);
    transaction.set(counter, { value: Math.max(storedValue, importedMaximum) }, { merge: true });
  });
}

async function backfillSearchTokens(): Promise<void> {
  const firestore = getFirestoreDb();
  for (const [collectionName, fields] of Object.entries(SEARCHABLE_FIELDS)) {
    let updated = 0;
    let cursor: any;
    while (true) {
      let query = firestore.collection(collectionName).orderBy(FieldPath.documentId()).limit(BATCH_LIMIT);
      if (cursor) query = query.startAfter(cursor);
      const snapshot = await query.get();
      if (snapshot.empty) break;

      const batch = firestore.batch();
      for (const document of snapshot.docs) {
        const data = document.data() as Row;
        batch.set(document.ref, {
          searchTokens: normalizedSearchTokens(fields.map((field) => data[field]).join(" ")),
        }, { merge: true });
        updated++;
      }
      await batch.commit();
      cursor = snapshot.docs[snapshot.docs.length - 1];
      if (snapshot.size < BATCH_LIMIT) break;
    }
    console.log(`Backfilled ${updated} ${collectionName} search-token documents.`);
  }
}

async function backfillReleaseDateSort(): Promise<void> {
  const firestore = getFirestoreDb();
  let updated = 0;
  let cursor: any;
  while (true) {
    let query = firestore.collection("releases").orderBy(FieldPath.documentId()).limit(BATCH_LIMIT);
    if (cursor) query = query.startAfter(cursor);
    const snapshot = await query.get();
    if (snapshot.empty) break;

    const batch = firestore.batch();
    for (const document of snapshot.docs) {
      const data = document.data() as Row;
      batch.set(document.ref, {
        releaseDateSort: data.releaseDate ?? RELEASE_DATE_SORT_SENTINEL,
      }, { merge: true });
      updated++;
    }
    await batch.commit();
    cursor = snapshot.docs[snapshot.docs.length - 1];
    if (snapshot.size < BATCH_LIMIT) break;
  }
  console.log(`Backfilled ${updated} release date-sort documents.`);
}

async function verify(collectionName: string, expected: number): Promise<boolean> {
  const actual = Number((await getFirestoreDb().collection(collectionName).count().get()).data().count ?? 0);
  const matches = actual >= expected;
  console.log(`Verify ${collectionName}: PostgreSQL=${expected}, Firestore=${actual}, ${matches ? "OK" : "MISMATCH"}`);
  return matches;
}

async function main(): Promise<void> {
  const args = new Set(process.argv.slice(2));
  for (const arg of args) {
    if (arg !== "--dry-run" && arg !== "--verify" && arg !== "--backfill-search-tokens" && arg !== "--backfill-release-date-sort") {
      throw new Error(`Unknown argument: ${arg}. Supported arguments are --dry-run, --verify, --backfill-search-tokens, and --backfill-release-date-sort.`);
    }
  }
  const dryRun = args.has("--dry-run");
  const shouldVerify = args.has("--verify");
  const shouldBackfillSearchTokens = args.has("--backfill-search-tokens");
  const shouldBackfillReleaseDateSort = args.has("--backfill-release-date-sort");
  // Fail before reading PostgreSQL if the destination has not been configured.
  const firestore = getFirestoreDb();
  const migration = firestore.collection("migration_metadata").doc("postgres_to_firestore");
  const migrationSnapshot = await migration.get();
  if (shouldBackfillSearchTokens || shouldBackfillReleaseDateSort) {
    if (shouldBackfillSearchTokens) await backfillSearchTokens();
    if (shouldBackfillReleaseDateSort) await backfillReleaseDateSort();
    return;
  }
  const verificationOnly = migrationSnapshot.exists && shouldVerify && !dryRun;
  if (migrationSnapshot.exists && !dryRun && !shouldVerify) {
    throw new Error(
      "PostgreSQL import already completed. Run with --verify for a read-only count check; do not overwrite Firestore after traffic begins.",
    );
  }

  const counts: MigrationCounts = { read: 0, written: 0, errors: 0 };
  const expected = new Map<string, number>();
  for (const table of applicationTables()) {
    const tableName = getTableName(table);
    if (!(await tableExists(tableName))) {
      console.warn(`Skipping ${tableName}: table does not exist in the PostgreSQL source.`);
      continue;
    }
    let tableCount = 0;
    await readTablePages(tableName, async (sourceRows) => {
      const rows = sourceRows.map((row) => firestoreRow(table, row));
      tableCount += rows.length;
      await writeRows(tableName, rows, dryRun || verificationOnly, counts);
      await advanceCounter(tableName, rows, dryRun || verificationOnly);
    });
    expected.set(tableName, tableCount);
  }

  if (await sessionTableExists()) {
    console.log("Skipping PostgreSQL sessions: sessions are intentionally invalidated for a secure storage cutover.");
  }

  let verificationFailed = false;
  if (shouldVerify && !dryRun) {
    for (const [collectionName, rowCount] of expected) {
      if (!(await verify(collectionName, rowCount))) verificationFailed = true;
    }
  }
  console.log(`Migration complete: read=${counts.read}, written=${counts.written}, errors=${counts.errors}, dryRun=${dryRun}`);
  if (counts.errors || verificationFailed) process.exitCode = 1;
  if (!dryRun && !verificationOnly && !counts.errors && !verificationFailed) {
    await migration.set({
      completedAt: new Date(),
      sourceRecords: counts.read,
      importedRecords: counts.written,
    });
  }
}

void main().catch((error: unknown) => {
  console.error(`Migration failed: ${error instanceof Error ? error.message : "unknown error"}`);
  process.exitCode = 1;
});