import type { Collection } from "mongodb";
import { ObjectId } from "mongodb";
import { getDb } from "../../config/db.js";
import { ApiError } from "../../lib/apiError.js";
import { isObjectIdString, toObjectId } from "../../lib/objectId.js";
import {
  categoryLookupStages,
  sellerLookupStages,
  toPublicProduct,
  type ProductWithRefs,
} from "../products/product.helpers.js";
import type { Product, PublicProduct } from "../products/product.types.js";
import type { AppUser } from "../users/user.types.js";

export type WishlistResult = {
  items: PublicProduct[];
  /** Current saved product ids after any stale entries were pruned. */
  wishlist: string[];
};

export type WishlistMutationResult = {
  productId: string;
  added?: boolean;
  removed?: boolean;
  wishlist: string[];
};

async function usersCollection(): Promise<Collection<AppUser>> {
  const db = await getDb();
  return db.collection<AppUser>("users");
}

async function productsCollection(): Promise<Collection<Product>> {
  const db = await getDb();
  return db.collection<Product>("products");
}

function serializeWishlist(user: Pick<AppUser, "wishlist"> | null): string[] {
  return (user?.wishlist ?? []).map((id) => String(id));
}

async function readWishlistIds(userId: string): Promise<string[]> {
  const users = await usersCollection();
  const user = await users.findOne({ _id: userId }, { projection: { wishlist: 1 } });
  if (!user) throw ApiError.unauthorized("Account no longer exists");
  return serializeWishlist(user);
}

/**
 * List the buyer's saved products. Only currently approved products are
 * returned; ids that are no longer available are pruned from the embedded
 * wishlist so the saved list stays accurate.
 */
export async function getWishlist(userId: string): Promise<WishlistResult> {
  const ids = await readWishlistIds(userId);
  if (ids.length === 0) return { items: [], wishlist: [] };

  const validIds = ids.filter((id) => isObjectIdString(id));
  const objectIds = validIds.map((id) => new ObjectId(id));
  const products = await productsCollection();
  const docs = await products
    .aggregate<ProductWithRefs>([
      { $match: { _id: { $in: objectIds }, status: "approved" } },
      ...categoryLookupStages,
      ...sellerLookupStages,
    ])
    .toArray();

  const byId = new Map(docs.map((doc) => [doc._id.toHexString(), toPublicProduct(doc)]));
  const availableIds = validIds.filter((id) => byId.has(id));
  const staleIds = validIds.filter((id) => !byId.has(id));

  if (staleIds.length > 0) {
    const users = await usersCollection();
    await users.updateOne(
      { _id: userId },
      {
        $pullAll: { wishlist: staleIds.map((id) => new ObjectId(id)) },
        $set: { updatedAt: new Date() },
      },
    );
  }

  // Stored oldest-first: return newest saved first for the wishlist page.
  const items: PublicProduct[] = [];
  for (const id of [...availableIds].reverse()) {
    const product = byId.get(id);
    if (product) items.push(product);
  }

  return { items, wishlist: availableIds };
}

/** Save an approved product to the buyer's wishlist (idempotent, no duplicates). */
export async function addToWishlist(
  userId: string,
  productIdValue: string,
): Promise<WishlistMutationResult> {
  const productId = toObjectId(productIdValue, "product id");
  const products = await productsCollection();
  const product = await products.findOne(
    { _id: productId, status: "approved" },
    { projection: { _id: 1 } },
  );
  if (!product) {
    throw ApiError.notFound("Product not found or no longer available.");
  }

  const users = await usersCollection();
  // $addToSet plus the $ne guard makes duplicate prevention atomic.
  const update = await users.updateOne(
    { _id: userId, wishlist: { $ne: productId } },
    {
      $addToSet: { wishlist: productId },
      $set: { updatedAt: new Date() },
    },
  );

  return {
    productId: productIdValue,
    added: update.modifiedCount > 0,
    wishlist: await readWishlistIds(userId),
  };
}

/** Remove a product from the buyer's wishlist (idempotent). */
export async function removeFromWishlist(
  userId: string,
  productIdValue: string,
): Promise<WishlistMutationResult> {
  const productId = toObjectId(productIdValue, "product id");
  const users = await usersCollection();
  const update = await users.updateOne(
    { _id: userId, wishlist: productId },
    {
      $pull: { wishlist: productId },
      $set: { updatedAt: new Date() },
    },
  );

  return {
    productId: productIdValue,
    removed: update.modifiedCount > 0,
    wishlist: await readWishlistIds(userId),
  };
}
