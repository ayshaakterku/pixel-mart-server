import { MongoClient, type Db } from "mongodb";
import { env } from "./env.js";

/**
 * Reuse the MongoClient across invocations. In serverless environments
 * (Vercel) module state survives warm invocations, so caching the promise on
 * globalThis prevents a new connection pool on every request.
 */
type MongoGlobal = typeof globalThis & {
  __pixelmartMongoClient?: Promise<MongoClient>;
};

const globalForMongo = globalThis as MongoGlobal;

export async function getMongoClient(): Promise<MongoClient> {
  if (!env.MONGODB_URI) {
    throw new Error("MONGODB_URI is not configured. Add it to your .env file.");
  }

  if (!globalForMongo.__pixelmartMongoClient) {
    const client = new MongoClient(env.MONGODB_URI, {
      maxPoolSize: 10,
      serverSelectionTimeoutMS: 8000,
    });
    globalForMongo.__pixelmartMongoClient = client.connect().catch((error) => {
      // Clear the cached promise so the next request can retry.
      globalForMongo.__pixelmartMongoClient = undefined;
      throw error;
    });
  }

  return globalForMongo.__pixelmartMongoClient;
}

export async function getDb(): Promise<Db> {
  const client = await getMongoClient();
  return client.db(env.MONGODB_DB_NAME);
}

export async function connectToDatabase(): Promise<Db> {
  const db = await getDb();
  await db.command({ ping: 1 });
  return db;
}
