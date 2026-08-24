import session from "express-session";
import { type Firestore } from "firebase-admin/firestore";
import {
  firestoreTimestampsToDates,
  getFirestoreDb,
  sanitizeForFirestore,
} from "./firestore";

export interface FirestoreSessionStoreOptions {
  collectionName?: string;
  ttlMs?: number;
  firestore?: Firestore;
}

type StoredSession = {
  session: session.SessionData;
  expiresAt: Date;
};

/** Server-side session store. Expired documents are ignored and removed on read. */
export class FirestoreSessionStore extends session.Store {
  private readonly firestore: Firestore;
  private readonly collectionName: string;
  private readonly ttlMs: number;

  constructor(options: FirestoreSessionStoreOptions = {}) {
    super();
    this.firestore = options.firestore ?? getFirestoreDb();
    this.collectionName = options.collectionName ?? "sessions";
    this.ttlMs = options.ttlMs ?? 24 * 60 * 60 * 1000;
  }

  private document(sid: string) {
    return this.firestore.collection(this.collectionName).doc(encodeURIComponent(sid));
  }

  private expiresAt(data: session.SessionData): Date {
    const expires = data.cookie?.expires;
    if (expires instanceof Date && !Number.isNaN(expires.getTime())) return expires;
    const originalMaxAge = data.cookie?.originalMaxAge;
    if (typeof originalMaxAge === "number" && originalMaxAge > 0) {
      return new Date(Date.now() + originalMaxAge);
    }
    return new Date(Date.now() + this.ttlMs);
  }

  get(
    sid: string,
    callback: (error?: unknown, session?: session.SessionData | null) => void,
  ): void {
    void this.document(sid)
      .get()
      .then(async (snapshot) => {
        if (!snapshot.exists) return callback(null, null);
        const stored = firestoreTimestampsToDates(snapshot.data() as StoredSession);
        if (!(stored.expiresAt instanceof Date) || stored.expiresAt <= new Date()) {
          await snapshot.ref.delete();
          return callback(null, null);
        }
        callback(null, stored.session);
      })
      .catch((error: unknown) => callback(error));
  }

  set(sid: string, data: session.SessionData, callback?: (error?: unknown) => void): void {
    const payload: StoredSession = {
      session: sanitizeForFirestore(data),
      expiresAt: this.expiresAt(data),
    };
    void this.document(sid).set(payload).then(() => callback?.()).catch(callback);
  }

  destroy(sid: string, callback?: (error?: unknown) => void): void {
    void this.document(sid).delete().then(() => callback?.()).catch(callback);
  }

  touch(sid: string, data: session.SessionData, callback?: () => void): void {
    void this.document(sid)
      .update({ expiresAt: this.expiresAt(data), "session.cookie": sanitizeForFirestore(data.cookie) })
      .then(() => callback?.())
      .catch(() => this.set(sid, data, callback));
  }
}