import type { Document } from "mongodb";
import { ObjectId } from "mongodb";
import { getDb } from "../../config/db.js";
import { getPublicProductByIdOrSlug } from "../products/publicProduct.service.js";
import {
  reviewBuyerLookupStages,
  reviewProductLookupStages,
  toPublicReview,
  type PublicReview,
  type ReviewWithRefs,
} from "./review.types.js";

async function reviewsCollection() {
  const db = await getDb();
  return db.collection("reviews");
}

function reviewProjectionStage(): Document {
  return {
    $project: {
      rating: 1,
      comment: 1,
      createdAt: 1,
      updatedAt: 1,
      buyerDoc: 1,
      productDoc: 1,
    },
  };
}

/**
 * Verified, non-deleted reviews for one approved product, newest first.
 * The product is resolved through the public catalog so pending or archived
 * products never leak reviews.
 */
export async function listPublicProductReviews(
  identifier: string,
  page: number,
  limit: number,
): Promise<{ items: PublicReview[]; total: number }> {
  const product = await getPublicProductByIdOrSlug(identifier);
  const productId = new ObjectId(product.id);
  const collection = await reviewsCollection();

  const [result] = await collection
    .aggregate<{ items: ReviewWithRefs[]; total: Array<{ count: number }> }>([
      { $match: { productId, isDeleted: { $ne: true } } },
      {
        $facet: {
          items: [
            { $sort: { createdAt: -1 } },
            { $skip: (page - 1) * limit },
            { $limit: limit },
            ...reviewBuyerLookupStages,
            ...reviewProductLookupStages,
            reviewProjectionStage(),
          ],
          total: [{ $count: "count" }],
        },
      },
    ])
    .toArray();

  return {
    items: (result?.items ?? []).map(toPublicReview),
    total: result?.total[0]?.count ?? 0,
  };
}

/** Latest genuine reviews across approved products (used on the Home page). */
export async function listLatestReviews(limit: number): Promise<PublicReview[]> {
  const collection = await reviewsCollection();

  const docs = await collection
    .aggregate<ReviewWithRefs>([
      { $match: { isDeleted: { $ne: true } } },
      ...reviewProductLookupStages,
      { $match: { "productDoc.status": "approved" } },
      { $sort: { createdAt: -1 } },
      { $limit: limit },
      ...reviewBuyerLookupStages,
      reviewProjectionStage(),
    ])
    .toArray();

  return docs.map(toPublicReview);
}
