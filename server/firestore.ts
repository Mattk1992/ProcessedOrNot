import { cert, getApps, initializeApp } from "firebase-admin/app";
import { getFirestore, Timestamp, type Firestore } from "firebase-admin/firestore";

let firestore: Firestore | undefined;

/**
 * Gets the server Admin Firestore client. Initialization is deliberately lazy:
 * client builds and PostgreSQL-only commands never need Firebase credentials.
 */
export function getFirestoreDb(): Firestore {
  if (firestore) return firestore;

  const serviceAccountJson = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  if (!serviceAccountJson) {
    throw new Error(
      "Firestore is not configured: set the FIREBASE_SERVICE_ACCOUNT_JSON secret to a Firebase service-account JSON object.",
    );
  }

  let serviceAccount: Record<string, unknown>;
  try {
    serviceAccount = JSON.parse(serviceAccountJson) as Record<string, unknown>;
  } catch {
    throw new Error(
      "Firestore is not configured: FIREBASE_SERVICE_ACCOUNT_JSON must contain valid JSON.",
    );
  }
  if (
    typeof serviceAccount.project_id !== "string" ||
    typeof serviceAccount.client_email !== "string" ||
    typeof serviceAccount.private_key !== "string"
  ) {
    throw new Error(
      "Firestore is not configured: FIREBASE_SERVICE_ACCOUNT_JSON must include project_id, client_email, and private_key.",
    );
  }

  const app = getApps()[0] ?? initializeApp({ credential: cert(serviceAccount) });
  firestore = getFirestore(app);
  return firestore;
}

/** Removes values Firestore cannot store, without mutating the source object. */
export function sanitizeForFirestore<T>(value: T): T {
  if (value === undefined) return undefined as T;
  if (
    value === null ||
    value instanceof Date ||
    value instanceof Timestamp ||
    typeof value !== "object"
  ) {
    return value;
  }
  if (Array.isArray(value)) {
    return value
      .filter((item) => item !== undefined)
      .map((item) => sanitizeForFirestore(item)) as T;
  }

  const sanitized: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
    if (item !== undefined) sanitized[key] = sanitizeForFirestore(item);
  }
  return sanitized as T;
}

/** Converts Admin SDK Timestamp values to Dates throughout a document payload. */
export function firestoreTimestampsToDates<T>(value: T): T {
  if (value instanceof Timestamp) return value.toDate() as T;
  if (value === null || value instanceof Date || typeof value !== "object") return value;
  if (Array.isArray(value)) {
    return value.map((item) => firestoreTimestampsToDates(item)) as T;
  }

  const converted: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
    converted[key] = firestoreTimestampsToDates(item);
  }
  return converted as T;
}