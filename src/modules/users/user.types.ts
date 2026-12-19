import type { ObjectId } from "mongodb";

export const USER_ROLES = ["admin", "seller", "buyer"] as const;
export type UserRole = (typeof USER_ROLES)[number];

export const USER_STATUSES = ["active", "blocked"] as const;
export type UserStatus = (typeof USER_STATUSES)[number];

/**
 * Application profile document. `_id` equals the Better Auth user id.
 * Better Auth keeps credentials/sessions in its own collections.
 */
export type AppUser = {
  _id: string;
  name: string;
  email: string;
  image: string | null;
  phone: string | null;
  bio: string | null;
  role: UserRole;
  status: UserStatus;
  wishlist: ObjectId[];
  createdAt: Date;
  updatedAt: Date;
};

/** Shape returned to clients (never includes internal-only fields). */
export type PublicUser = {
  id: string;
  name: string;
  email: string;
  image: string | null;
  phone: string | null;
  bio: string | null;
  role: UserRole;
  status: UserStatus;
  /** Saved approved product ids, embedded in the user document. */
  wishlist: string[];
  createdAt: string;
};

export function toPublicUser(user: AppUser): PublicUser {
  return {
    id: user._id,
    name: user.name,
    email: user.email,
    image: user.image ?? null,
    phone: user.phone ?? null,
    bio: user.bio ?? null,
    role: user.role,
    status: user.status,
    wishlist: (user.wishlist ?? []).map((id) => String(id)),
    createdAt: user.createdAt.toISOString(),
  };
}

export type AuthenticatedUser = {
  id: string;
  role: UserRole;
  status: UserStatus;
  profile: AppUser;
};
