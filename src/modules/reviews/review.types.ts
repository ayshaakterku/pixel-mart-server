import type { ObjectId } from "mongodb";

export type Review = {
  _id: ObjectId;
  productId: ObjectId;
  buyerId: string;
  orderId: ObjectId | string;
  rating: number;
  comment: string;
  isDeleted: boolean;
  moderationReason: string | null;
  moderatedBy: string | null;
  moderatedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
};

export type ReviewBuyerDoc = {
  _id?: unknown;
  name?: string;
  image?: string | null;
};

export type ReviewProductDoc = {
  _id?: unknown;
  name?: string;
  slug?: string;
  status?: string;
  thumbnail?: string;
};

export type ReviewWithRefs = Review & {
  buyerDoc?: ReviewBuyerDoc | null;
  productDoc?: ReviewProductDoc | null;
};

export type PublicReview = {
  id: string;
  rating: number;
  comment: string;
  buyer: { id: string; name: string; image: string | null } | null;
  product: { id: string; name: string; slug: string } | null;
  createdAt: string;
  updatedAt: string;
};

export function toPublicReview(doc: ReviewWithRefs): PublicReview {
  const buyer = doc.buyerDoc;
  const product = doc.productDoc;

  return {
    id: doc._id.toHexString(),
    rating: doc.rating,
    comment: doc.comment,
    buyer:
      buyer && buyer._id != null
        ? {
            id: String(buyer._id),
            name: buyer.name ?? "PixelMart Buyer",
            image: buyer.image ?? null,
          }
        : null,
    product:
      product && product._id != null && product.name && product.slug
        ? {
            id: String(product._id),
            name: product.name,
            slug: product.slug,
          }
        : null,
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
  };
}

export type MyReviewProductRef = {
  id: string;
  name: string;
  slug: string;
  thumbnail: string;
};

export type MyReview = {
  id: string;
  productId: string;
  product: MyReviewProductRef | null;
  orderId: string;
  rating: number;
  comment: string;
  createdAt: string;
  updatedAt: string;
};

export type MyReviewAggregateDoc = Review & {
  productDoc?: {
    _id?: unknown;
    name?: string;
    slug?: string;
    thumbnail?: string;
  } | null;
};

export function toMyReview(
  doc: Review,
  product?: { _id?: unknown; name?: string; slug?: string; thumbnail?: string } | null,
): MyReview {
  const productId = doc.productId.toHexString();
  return {
    id: doc._id.toHexString(),
    productId,
    product:
      product && product.name && product.slug
        ? {
            id: product._id != null ? String(product._id) : productId,
            name: product.name,
            slug: product.slug,
            thumbnail: product.thumbnail ?? "",
          }
        : null,
    orderId: String(doc.orderId),
    rating: doc.rating,
    comment: doc.comment,
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
  };
}

export type EligibleReviewProduct = {
  productId: string;
  name: string;
  slug: string;
  thumbnail: string;
  price: number;
  orderId: string;
  purchasedAt: string;
};

export type ReviewEligibility = {
  canReview: boolean;
  hasPurchased: boolean;
  hasReview: boolean;
  review: MyReview | null;
  reason: string | null;
};

export const reviewBuyerLookupStages = [
  {
    $lookup: {
      from: "users",
      localField: "buyerId",
      foreignField: "_id",
      as: "buyerDoc",
      pipeline: [{ $project: { name: 1, image: 1 } }],
    },
  },
  { $unwind: { path: "$buyerDoc", preserveNullAndEmptyArrays: true } },
];

export const reviewProductLookupStages = [
  {
    $lookup: {
      from: "products",
      localField: "productId",
      foreignField: "_id",
      as: "productDoc",
      pipeline: [{ $project: { name: 1, slug: 1, status: 1 } }],
    },
  },
  { $unwind: { path: "$productDoc", preserveNullAndEmptyArrays: true } },
];
