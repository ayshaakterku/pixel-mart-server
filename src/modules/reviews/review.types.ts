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
