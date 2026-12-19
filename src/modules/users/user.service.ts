import type { Collection, ObjectId } from "mongodb";
import { getDb } from "../../config/db.js";
import type { AppUser, UserRole } from "./user.types.js";

const USERS_COLLECTION = "users";

type AuthUserDoc = {
  _id: string | ObjectId;
  id?: string;
  name?: string;
  email?: string;
  image?: string | null;
};

async function usersCollection(): Promise<Collection<AppUser>> {
  const db = await getDb();
  return db.collection<AppUser>(USERS_COLLECTION);
}

type AuthUserLike = {
  id: string;
  name?: string | null;
  email?: string | null;
  image?: string | null;
};

/**
 * Create the application profile for a Better Auth user if it does not exist.
 * Role and status are always initialised here — never from client input.
 */
export async function ensureUserProfile(authUser: AuthUserLike): Promise<AppUser> {
  const users = await usersCollection();
  const now = new Date();

  await users.updateOne(
    { _id: authUser.id },
    {
      $setOnInsert: {
        _id: authUser.id,
        name: authUser.name ?? "PixelMart User",
        email: authUser.email ?? "",
        image: authUser.image ?? null,
        phone: null,
        bio: null,
        role: "buyer",
        status: "active",
        wishlist: [],
        createdAt: now,
      },
      $set: { updatedAt: now },
    },
    { upsert: true },
  );

  const profile = await users.findOne({ _id: authUser.id });
  if (!profile) {
    throw new Error("Failed to create user profile");
  }
  return profile;
}

export async function findUserById(id: string): Promise<AppUser | null> {
  const users = await usersCollection();
  return users.findOne({ _id: id });
}

/**
 * Look up the profile by auth id. If a Better Auth user predates the profile
 * hook (or the hook failed), recreate the profile from the auth document.
 */
export async function findOrCreateUserProfile(authUserId: string): Promise<AppUser | null> {
  const existing = await findUserById(authUserId);
  if (existing) return existing;

  const db = await getDb();
  const authUser = await db.collection<AuthUserDoc>("user").findOne({
    $or: [{ _id: authUserId }, { id: authUserId }],
  });

  if (!authUser) return null;

  return ensureUserProfile({
    id: authUserId,
    name: authUser.name,
    email: authUser.email,
    image: authUser.image ?? null,
  });
}

export async function countActiveAdmins(): Promise<number> {
  const users = await usersCollection();
  return users.countDocuments({ role: "admin", status: "active" });
}

/**
 * The last active admin can never be blocked or demoted. Call this before
 * changing the role or status of an existing admin.
 */
export async function isLastActiveAdmin(userId: string): Promise<boolean> {
  const users = await usersCollection();
  const target = await users.findOne({ _id: userId });
  if (!target || target.role !== "admin" || target.status !== "active") return false;
  return (await countActiveAdmins()) <= 1;
}

/** Change a user's role (used when an admin approves a seller application). */
export async function updateUserRole(id: string, role: UserRole): Promise<AppUser | null> {
  const users = await usersCollection();
  return users.findOneAndUpdate(
    { _id: id },
    { $set: { role, updatedAt: new Date() } },
    { returnDocument: "after" },
  );
}

/** Change a user's account status (admin block/unblock only). */
export async function updateUserStatus(
  id: string,
  status: "active" | "blocked",
): Promise<AppUser | null> {
  const users = await usersCollection();
  return users.findOneAndUpdate(
    { _id: id },
    { $set: { status, updatedAt: new Date() } },
    { returnDocument: "after" },
  );
}

export async function updateUserProfile(
  id: string,
  patch: Partial<Pick<AppUser, "name" | "image" | "phone" | "bio">>,
): Promise<AppUser | null> {
  const users = await usersCollection();
  const update: Record<string, unknown> = { updatedAt: new Date() };
  for (const key of ["name", "image", "phone", "bio"] as const) {
    if (patch[key] !== undefined) update[key] = patch[key];
  }

  const result = await users.findOneAndUpdate(
    { _id: id },
    { $set: update },
    { returnDocument: "after" },
  );

  return result ?? null;
}
