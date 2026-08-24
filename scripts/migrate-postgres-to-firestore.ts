import { getTableColumns, getTableName, isTable, type Table } from "drizzle-orm";
import * as schema from "../shared/schema";
import { pool } from "../server/db";
import { getFirestoreDb, sanitizeForFirestore } from "../server/firestore";

const BATCH_LIMIT = 400;
const EXCLUDED_TABLES = new Set(["app_shared_secrets"]);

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
  return sanitizeForFirestore(document);
}

async function readTable(tableName: string): Promise<Row[]> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN READ ONLY");
    const result = await client.query<Row>(`SELECT * FROM ${quoteIdentifier(tableName)}`);
    await client.query("ROLLBACK");
    return result.rows;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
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
  const firestore = getFirestoreDb();

  for (let offset = 0; offset < rows.length; offset += BATCH_LIMIT) {
    const chunk = rows.slice(offset, offset + BATCH_LIMIT);
    try {
      const batch = firestore.batch();
      for (const row of chunk) {
        const id = row.id ?? row.sid;
        if (typeof id !== "string" && typeof id !== "number") {
          throw new Error(`${collectionName} row is missing a string or numeric id`);
        }
        batch.set(firestore.collection(collectionName).doc(encodeURIComponent(String(id))), row);
      }
      await batch.commit();
      counts.written += chunk.length;
    } catch (batchError) {
      // Isolate bad records so one invalid legacy row does not hide other errors.
      for (const row of chunk) {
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
}

async function advanceCounter(collectionName: string, rows: Row[], dryRun: boolean): Promise<void> {
  if (dryRun) return;
  const ids = rows
    .map((row) => row.id)
    .filter((id): id is number => typeof id === "number" && Number.isSafeInteger(id));
  if (!ids.length) return;
  await getFirestoreDb()
    .collection("__counters__")
    .doc(collectionName)
    .set({ value: Math.max(...ids) }, { merge: true });
}

async function verify(collectionName: string, expected: number): Promise<boolean> {
  const actual = (await getFirestoreDb().collection(collectionName).get()).size;
  const matches = actual >= expected;
  console.log(`Verify ${collectionName}: PostgreSQL=${expected}, Firestore=${actual}, ${matches ? "OK" : "MISMATCH"}`);
  return matches;
}

async function main(): Promise<void> {
  const args = new Set(process.argv.slice(2));
  for (const arg of args) {
    if (arg !== "--dry-run" && arg !== "--verify") {
      throw new Error(`Unknown argument: ${arg}. Supported arguments are --dry-run and --verify.`);
    }
  }
  const dryRun = args.has("--dry-run");
  const shouldVerify = args.has("--verify");
  // Fail before reading PostgreSQL if the destination has not been configured.
  getFirestoreDb();

  const counts: MigrationCounts = { read: 0, written: 0, errors: 0 };
  const expected = new Map<string, number>();
  for (const table of applicationTables()) {
    const tableName = getTableName(table);
    const rows = (await readTable(tableName)).map((row) => firestoreRow(table, row));
    expected.set(tableName, rows.length);
    await writeRows(tableName, rows, dryRun, counts);
    await advanceCounter(tableName, rows, dryRun);
  }

  if (await sessionTableExists()) {
    const sessions = await readTable("session");
    const rows: Row[] = [];
    for (const row of sessions) {
      try {
        rows.push(sanitizeForFirestore({
          sid: row.sid,
          session: typeof row.sess === "string" ? JSON.parse(row.sess) : row.sess,
          expiresAt: row.expire,
        }));
      } catch {
        counts.read++;
        counts.errors++;
        console.error(`Migration error in sessions document ${String(row.sid ?? "unknown")}: invalid session JSON`);
      }
    }
    expected.set("sessions", sessions.length);
    await writeRows("sessions", rows, dryRun, counts);
  } else {
    console.log("PostgreSQL session table does not exist; skipping sessions.");
  }

  let verificationFailed = false;
  if (shouldVerify && !dryRun) {
    for (const [collectionName, rowCount] of expected) {
      if (!(await verify(collectionName, rowCount))) verificationFailed = true;
    }
  }
  console.log(`Migration complete: read=${counts.read}, written=${counts.written}, errors=${counts.errors}, dryRun=${dryRun}`);
  if (counts.errors || verificationFailed) process.exitCode = 1;
}

void main().catch((error: unknown) => {
  console.error(`Migration failed: ${error instanceof Error ? error.message : "unknown error"}`);
  process.exitCode = 1;
});