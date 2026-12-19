import type { Collection, Document } from "mongodb";
import { ObjectId } from "mongodb";
import { getDb } from "../../config/db.js";
import { ApiError } from "../../lib/apiError.js";
import { toObjectId } from "../../lib/objectId.js";
import type { Order } from "../orders/order.types.js";
import { getPublicProductByIdOrSlug } from "../products/publicProduct.service.js";
import type { Product } from "../products/product.types.js";
import {
  reviewBuyerLookupStages,
  reviewProductLookupStages,
  toMyReview,
  toPublicReview,
  type EligibleReviewProduct,
  type MyReview,
  type MyReviewAggregateDoc,
  type PublicReview,
  type Review,
  type ReviewEligibility,
  type ReviewWithRefs,
} from "./review.types.js";
import type {
  CreateReviewInput,
  MyReviewsQuery,
  UpdateReviewInput,
} from "./review.validation.js";

type ProductReviewRef = {
  _id?: unknown;
  name?: string;
  slug?: string;
  thumbnail?: string;
};

async function reviewsCollection(): Promise<Collection<Review>> {
  const db = await getDb();
  return db.collection<Review>("reviews");
}

async function productsCollection(): Promise<Collection<Product>> {
  const db = await getDb();
  return db.collection<Product>("products");
}

async function ordersCollection(): Promise<Collection<Order>> {
  const db = await getDb();
  return db.collection<Order>("orders");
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

/** Recompute a product's rating from non-deleted reviews. */
export async function recalculateProductRating(productId: ObjectId): Promise<void> {
  const collection = await reviewsCollection();
  const [stats] = await collection
    .aggregate<{ avg: number | null; count: number }>([
      { $match: { productId, isDeleted: { $ne: true } } },
      {
        $group: {
          _id: null,
          avg: { $avg: "$rating" },
          count: { $sum: 1 },
        },
      },
    ])
    .toArray();

  const ratingCount = stats?.count ?? 0;
  const ratingAvg =
    ratingCount > 0 && typeof stats?.avg === "number"
      ? Math.round(stats.avg * 100) / 100
      : 0;

  const products = await productsCollection();
  await products.updateOne({ _id: productId }, { $set: { ratingAvg, ratingCount } });
}

async function findProductSnapshot(productId: ObjectId): Promise<ProductReviewRef | null> {
  const products = await productsCollection();
  return products.findOne(
    { _id: productId },
    { projection: { name: 1, slug: 1, thumbnail: 1 } },
  );
}

/**
 * Review readiness for the current buyer on one product. Used by the product
 * page review panel and by the buyer reviews page.
 */
export async function getReviewEligibility(
  buyerId: string,
  productIdValue: string,
): Promise<ReviewEligibility> {
  const productId = toObjectId(productIdValue, "product id");
  const products = await productsCollection();
  const product = await products.findOne(
    { _id: productId },
    { projection: { name: 1, slug: 1, thumbnail: 1, sellerId: 1, status: 1 } },
  );

  if (!product) {
    throw ApiError.notFound("Product not found");
  }

  if (product.sellerId === buyerId) {
    return {
      canReview: false,
      hasPurchased: false,
      hasReview: false,
      review: null,
      reason: "Sellers cannot review their own products.",
    };
  }

  const collection = await reviewsCollection();
  const existing = await collection.findOne({ productId, buyerId });

  if (existing) {
    if (existing.isDeleted) {
      return {
        canReview: false,
        hasPurchased: false,
        hasReview: false,
        review: null,
        reason: "A review for this product was removed by moderation and cannot be reposted.",
      };
    }

    return {
      canReview: false,
      hasPurchased: true,
      hasReview: true,
      review: toMyReview(existing, {
        _id: product._id,
        name: product.name,
        slug: product.slug,
        thumbnail: product.thumbnail,
      }),
      reason: null,
    };
  }

  if (product.status !== "approved") {
    return {
      canReview: false,
      hasPurchased: false,
      hasReview: false,
      review: null,
      reason: "Reviews are only open for published products.",
    };
  }

  const orders = await ordersCollection();
  const paidOrder = await orders.findOne(
    {
      buyerId,
      orderStatus: "paid",
      "payment.status": "paid",
      "items.productId": productId,
    },
    { projection: { _id: 1 } },
  );

  const hasPurchased = Boolean(paidOrder);
  return {
    canReview: hasPurchased,
    hasPurchased,
    hasReview: false,
    review: null,
    reason: hasPurchased
      ? null
      : "Only buyers with a paid order for this product can leave a review.",
  };
}

/** Create one verified review for a product the buyer paid for. */
export async function createProductReview(
  buyerId: string,
  input: CreateReviewInput,
): Promise<MyReview> {
  const productId = toObjectId(input.productId, "product id");
  const products = await productsCollection();
  const product = await products.findOne({ _id: productId });

  if (!product) {
    throw ApiError.notFound("Product not found");
  }
  if (product.sellerId === buyerId) {
    throw ApiError.forbidden("Sellers cannot review their own products.");
  }
  if (product.status !== "approved") {
    throw ApiError.badRequest("Reviews are only open for published products.");
  }

  const collection = await reviewsCollection();
  const existing = await collection.findOne({ productId, buyerId });
  if (existing) {
    throw ApiError.conflict(
      existing.isDeleted
        ? "A previous review for this product was removed by moderation and cannot be reposted."
        : "You have already reviewed this product. Edit your existing review instead.",
    );
  }

  const orders = await ordersCollection();
  const paidOrder = await orders.findOne(
    {
      buyerId,
      orderStatus: "paid",
      "payment.status": "paid",
      "items.productId": productId,
    },
    { projection: { _id: 1 }, sort: { paidAt: 1 } },
  );

  if (!paidOrder) {
    throw ApiError.forbidden("Only buyers with a paid order can review this product.");
  }

  const now = new Date();
  const review: Review = {
    _id: new ObjectId(),
    productId,
    buyerId,
    orderId: paidOrder._id,
    rating: input.rating,
    comment: input.comment,
    isDeleted: false,
    moderationReason: null,
    moderatedBy: null,
    moderatedAt: null,
    createdAt: now,
    updatedAt: now,
  };

  try {
    await collection.insertOne(review);
  } catch (error) {
    if ((error as { code?: number } | undefined)?.code === 11000) {
      throw ApiError.conflict("You have already reviewed this product.");
    }
    throw error;
  }

  await recalculateProductRating(productId);

  return toMyReview(review, {
    _id: product._id,
    name: product.name,
    slug: product.slug,
    thumbnail: product.thumbnail,
  });
}

/** Edit your own review; rating and comment only. */
export async function updateProductReview(
  buyerId: string,
  reviewIdValue: string,
  input: UpdateReviewInput,
): Promise<MyReview> {
  const reviewId = toObjectId(reviewIdValue, "review id");
  const collection = await reviewsCollection();
  const review = await collection.findOne({ _id: reviewId });

  if (!review || review.isDeleted) {
    throw ApiError.notFound("Review not found");
  }
  if (review.buyerId !== buyerId) {
    throw ApiError.forbidden("You can only edit your own review.");
  }

  const updated = await collection.findOneAndUpdate(
    { _id: reviewId, buyerId, isDeleted: { $ne: true } },
    {
      $set: {
        ...(input.rating !== undefined ? { rating: input.rating } : {}),
        ...(input.comment !== undefined ? { comment: input.comment } : {}),
        updatedAt: new Date(),
      },
    },
    { returnDocument: "after" },
  );

  if (!updated) {
    throw ApiError.notFound("Review not found");
  }

  await recalculateProductRating(review.productId);
  const product = await findProductSnapshot(review.productId);
  return toMyReview(updated, product);
}

/** Delete your own review and recompute the product rating. */
export async function deleteProductReview(
  buyerId: string,
  reviewIdValue: string,
): Promise<{ deleted: true; productId: string }> {
  const reviewId = toObjectId(reviewIdValue, "review id");
  const collection = await reviewsCollection();
  const review = await collection.findOne({ _id: reviewId });

  if (!review || review.isDeleted) {
    throw ApiError.notFound("Review not found");
  }
  if (review.buyerId !== buyerId) {
    throw ApiError.forbidden("You can only delete your own review.");
  }

  await collection.deleteOne({ _id: reviewId, buyerId });
  await recalculateProductRating(review.productId);

  return { deleted: true, productId: review.productId.toHexString() };
}

/** Paginated list of the buyer's own reviews with product info. */
export async function listMyReviews(
  buyerId: string,
  query: MyReviewsQuery,
): Promise<{ items: MyReview[]; total: number }> {
  const collection = await reviewsCollection();

  const [result] = await collection
    .aggregate<{ items: MyReviewAggregateDoc[]; total: Array<{ count: number }> }>([
      { $match: { buyerId, isDeleted: { $ne: true } } },
      {
        $facet: {
          items: [
            { $sort: { createdAt: -1 } },
            { $skip: (query.page - 1) * query.limit },
            { $limit: query.limit },
            {
              $lookup: {
                from: "products",
                localField: "productId",
                foreignField: "_id",
                as: "productDoc",
                pipeline: [{ $project: { name: 1, slug: 1, thumbnail: 1 } }],
              },
            },
            { $unwind: { path: "$productDoc", preserveNullAndEmptyArrays: true } },
          ],
          total: [{ $count: "count" }],
        },
      },
    ])
    .toArray();

  return {
    items: (result?.items ?? []).map((doc) => toMyReview(doc, doc.productDoc)),
    total: result?.total[0]?.count ?? 0,
  };
}

type EligibleAggregateDoc = {
  productId: string;
  orderId: string;
  purchasedAt: Date;
  price: number;
  name?: string;
  slug?: string;
  thumbnail?: string;
};

/** Paid products the buyer can still review (no review document yet). */
export async function listEligibleReviewProducts(
  buyerId: string,
): Promise<EligibleReviewProduct[]> {
  const orders = await ordersCollection();

  const docs = await orders
    .aggregate<EligibleAggregateDoc>([
      {
        $match: {
          buyerId,
          orderStatus: "paid",
          "payment.status": "paid",
        },
      },
      { $sort: { paidAt: -1, createdAt: -1 } },
      { $unwind: "$items" },
      {
        $group: {
          _id: "$items.productId",
          orderId: { $first: "$orderId" },
          purchasedAt: { $first: { $ifNull: ["$paidAt", "$createdAt"] } },
          price: { $first: "$items.finalAmount" },
        },
      },
      {
        $lookup: {
          from: "products",
          localField: "_id",
          foreignField: "_id",
          as: "productDoc",
          pipeline: [{ $project: { name: 1, slug: 1, thumbnail: 1, status: 1, sellerId: 1 } }],
        },
      },
      { $unwind: { path: "$productDoc", preserveNullAndEmptyArrays: true } },
      {
        $match: {
          "productDoc.status": "approved",
          "productDoc.sellerId": { $ne: buyerId },
        },
      },
      {
        $lookup: {
          from: "reviews",
          localField: "_id",
          foreignField: "productId",
          as: "reviewDocs",
          pipeline: [{ $match: { buyerId } }, { $project: { _id: 1 } }],
        },
      },
      { $match: { reviewDocs: { $size: 0 } } },
      { $sort: { purchasedAt: -1 } },
      { $limit: 50 },
      {
        $project: {
          _id: 0,
          productId: { $toString: "$_id" },
          orderId: 1,
          purchasedAt: 1,
          price: 1,
          name: "$productDoc.name",
          slug: "$productDoc.slug",
          thumbnail: "$productDoc.thumbnail",
        },
      },
    ])
    .toArray();

  return docs
    .filter((doc) => doc.name && doc.slug)
    .map((doc) => ({
      productId: doc.productId,
      name: doc.name!,
      slug: doc.slug!,
      thumbnail: doc.thumbnail ?? "",
      price: doc.price,
      orderId: doc.orderId,
      purchasedAt:
        doc.purchasedAt instanceof Date ? doc.purchasedAt.toISOString() : String(doc.purchasedAt),
    }));
}
