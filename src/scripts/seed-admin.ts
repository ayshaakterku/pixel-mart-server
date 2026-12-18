import { getDb, getMongoClient } from "../config/db.js";
import { env } from "../config/env.js";
import { ensureIndexes } from "../config/indexes.js";
import { getAuth } from "../modules/auth/auth.js";
import { ensureUserProfile } from "../modules/users/user.service.js";
import type { AppUser } from "../modules/users/user.types.js";
import type { ObjectId } from "mongodb";

type AuthUserDoc = {
  _id: string | ObjectId;
  id?: string;
  email?: string;
};

async function seedAdmin() {
  if (!env.ADMIN_EMAIL || !env.ADMIN_PASSWORD) {
    throw new Error(
      "ADMIN_EMAIL and ADMIN_PASSWORD must be set in .env before running the seed script.",
    );
  }

  const email = env.ADMIN_EMAIL.trim().toLowerCase();
  const auth = await getAuth();
  const db = await getDb();
  await ensureIndexes();

  let authUser = await db.collection<AuthUserDoc>("user").findOne({ email });

  if (!authUser) {
    console.log(`Creating Better Auth user for ${email}…`);
    await auth.api.signUpEmail({
      body: {
        name: env.ADMIN_NAME,
        email,
        password: env.ADMIN_PASSWORD,
      },
    });
    authUser = await db.collection<AuthUserDoc>("user").findOne({ email });
  } else {
    console.log(`Better Auth user for ${email} already exists.`);
  }

  if (!authUser) {
    throw new Error("Admin user could not be created.");
  }

  const id = String(authUser._id ?? authUser.id);
  const profile = await ensureUserProfile({
    id,
    name: env.ADMIN_NAME,
    email,
  });

  await db.collection<AppUser>("users").updateOne(
    { _id: profile._id },
    { $set: { role: "admin", status: "active", updatedAt: new Date() } },
  );

  console.log(`✓ ${email} is now an active admin (id: ${id})`);
}

seedAdmin()
  .then(async () => {
    const client = await getMongoClient().catch(() => null);
    await client?.close();
    process.exit(0);
  })
  .catch(async (error) => {
    console.error("✗ Admin seed failed:", error instanceof Error ? error.message : error);
    const client = await getMongoClient().catch(() => null);
    await client?.close();
    process.exit(1);
  });
