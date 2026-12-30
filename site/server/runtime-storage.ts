/**
 * The application request path intentionally imports this module rather than
 * ./storage. The latter retains PostgreSQL-only migration and rollback code,
 * while this module must remain safe to load with no DATABASE_URL configured.
 */
import type { IStorage } from "./storage";
import { FirestoreStorage } from "./firestore-storage";

export const storage: IStorage = new FirestoreStorage();