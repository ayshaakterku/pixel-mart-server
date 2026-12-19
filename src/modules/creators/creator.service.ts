import { getDb } from "../../config/db.js";
import { ApiError } from "../../lib/apiError.js";
import {
  categoryLookupStages,
  sellerLookupStages,
  toPublicProduct,
  type ProductWithRefs,
} from "../products/product.helpers.js";
import type { Product } from "../products/product.types.js";
import type { PublicCreator, PublicCreatorProfile } from "./creator.types.js";

type CreatorUserDoc = {
  _id: string;
  name?: string;
  image?: string | null;
  bio?: string | null;
  role?: string;
  status?: string;
  createdAt?: Date;
};

type CreatorAggregateDoc = {
  _id: string;
  name?: string;
  image?: string | null;
  bio?: string | null;
  createdAt?: Date;
  publishedCount?: number;
};

function toPublicCreator(doc: CreatorAggregateDoc, publishedCount?: number): PublicCreator {
  return {
    id: String(doc._id),
    name: doc.name ?? "PixelMart Creator",
    image: doc.image ?? null,
    bio: doc.bio ?? null,
    publishedCount: publishedCount ?? doc.publishedCount ?? 0,
    joinedAt: (doc.createdAt ?? new Date(0)).toISOString(),
  };
}

/**
 * Featured creators: active sellers ranked by how many approved products they
 * have published. Uses aggregation so the count is never maintained by hand.
 */
export async function listFeaturedCreators(limit = 4): Promise<PublicCreator[]> {
  const db = await getDb();
  const docs = await db
    .collection("users")
    .aggregate<CreatorAggregateDoc>([
      { $match: { role: "seller", status: "active" } },
      {
        $lookup: {
          from: "products",
          localField: "_id",
          foreignField: "sellerId",
          as: "approvedProducts",
          pipeline: [{ $match: { status: "approved" } }, { $project: { _id: 1 } }],
        },
      },
      { $addFields: { publishedCount: { $size: "$approvedProducts" } } },
      { $match: { publishedCount: { $gt: 0 } } },
      { $sort: { publishedCount: -1, createdAt: 1 } },
      { $limit: limit },
      { $project: { name: 1, image: 1, bio: 1, createdAt: 1, publishedCount: 1 } },
    ])
    .toArray();

  return docs.map((doc) => toPublicCreator(doc));
}

/** Public creator profile: active seller plus their approved products. */
export async function getPublicCreatorProfile(id: string): Promise<PublicCreatorProfile> {
  const db = await getDb();
  const user = await db.collection<CreatorUserDoc>("users").findOne(
    { _id: id, role: "seller", status: "active" },
    { projection: { name: 1, image: 1, bio: 1, createdAt: 1 } },
  );

  if (!user) throw ApiError.notFound("Creator not found");

  const products = db.collection<Product>("products");
  const [result] = await products
    .aggregate<{ items: ProductWithRefs[]; total: Array<{ count: number }> }>([
      { $match: { sellerId: id, status: "approved" } },
      {
        $facet: {
          items: [
            { $sort: { createdAt: -1 } },
            { $limit: 48 },
            ...categoryLookupStages,
            ...sellerLookupStages,
          ],
          total: [{ $count: "count" }],
        },
      },
    ])
    .toArray();

  const publishedCount = result?.total[0]?.count ?? 0;

  return {
    creator: toPublicCreator(
      {
        _id: user._id,
        name: user.name,
        image: user.image ?? null,
        bio: user.bio ?? null,
        createdAt: user.createdAt,
      },
      publishedCount,
    ),
    products: (result?.items ?? []).map(toPublicProduct),
  };
}
