import { getDb } from "./db.js";

let indexesPromise: Promise<void> | null = null;

/**
 * Create application indexes once per process. Safe to call repeatedly.
 * Collections: users, products, orders, reviews, sellerApplications, categories.
 */
export function ensureIndexes(): Promise<void> {
  if (!indexesPromise) {
    indexesPromise = createIndexes().catch((error) => {
      indexesPromise = null;
      throw error;
    });
  }
  return indexesPromise;
}

async function createIndexes(): Promise<void> {
  const db = await getDb();

  await Promise.all([
    db.collection("users").createIndex({ email: 1 }, { unique: true }),
    db.collection("users").createIndex({ role: 1 }),
    db.collection("users").createIndex({ status: 1 }),
    db.collection("users").createIndex({ createdAt: -1 }),
  ]);
}
