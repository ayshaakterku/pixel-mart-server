import type { Document } from "mongodb";
import { getDb } from "../../config/db.js";
import {
  fillMonthlySeries,
  lastMonthKeys,
  monthLabel,
} from "../../lib/monthly.js";
import { commissionExpression } from "../../lib/earnings.js";
import { toObjectId } from "../../lib/objectId.js";
import { reviewBuyerLookupStages } from "../reviews/review.types.js";
import type { ProductFileType } from "../products/product.types.js";
import type {
  SellerReviewsQuery,
  SellerSalesQuery,
} from "./seller.validation.js";

export type SellerMonthlyPoint = {
  month: string;
  label: string;
  units: number;
  gross: number;
  commission: number;
  earnings: number;
};

export type SellerDashboardStats = {
  totalProducts: number;
  approvedProducts: number;
  pendingProducts: number;
  rejectedProducts: number;
  archivedProducts: number;
  totalSales: number;
  grossRevenue: number;
  commission: number;
  earnings: number;
  averageRating: number;
  ratingCount: number;
};

export type SellerBestProduct = {
  productId: string;
  name: string;
  slug: string;
  thumbnail: string;
  units: number;
  gross: number;
  ratingAvg: number;
  ratingCount: number;
};

export type SellerDashboard = {
  stats: SellerDashboardStats;
  monthlySales: SellerMonthlyPoint[];
  bestSellers: SellerBestProduct[];
};

export type SellerEarningsSummary = {
  units: number;
  gross: number;
  commission: number;
  net: number;
};

export type SellerSale = {
  id: string;
  orderId: string;
  productId: string;
  name: string;
  slug: string;
  thumbnail: string;
  fileType: ProductFileType;
  quantity: number;
  gross: number;
  commission: number;
  net: number;
  date: string;
};

export type SellerEarnings = {
  summary: SellerEarningsSummary;
  history: SellerMonthlyPoint[];
};

export type SellerReviewItem = {
  id: string;
  rating: number;
  comment: string;
  createdAt: string;
  updatedAt: string;
  buyer: { id: string; name: string; image: string | null } | null;
  product: { id: string; name: string; slug: string; thumbnail: string } | null;
};

export type SellerReviewSummary = {
  total: number;
  averageRating: number;
};

export type SellerProductOption = {
  id: string;
  name: string;
};

export type SellerReviewsResult = {
  items: SellerReviewItem[];
  total: number;
  summary: SellerReviewSummary;
  products: SellerProductOption[];
};

const PAID_ORDER_MATCH = {
  orderStatus: "paid",
  "payment.status": "paid",
} as const;

function toDate(value: unknown): Date | null {
  if (value instanceof Date) return value;
  if (typeof value === "string" || typeof value === "number") {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? null : date;
  }
  return null;
}

function toIso(value: unknown, fallback: Date = new Date(0)): string {
  return (toDate(value) ?? fallback).toISOString();
}

type ProductStatsFacet = {
  statuses: Array<{ _id: string; count: number }>;
  ratings: Array<{ weighted: number; count: number }>;
};

type SellerSalesFacet = {
  totals: Array<{ units: number; gross: number; commission: number }>;
  monthly: Array<{ _id: string; units: number; gross: number; commission: number }>;
  bestSellers: Array<{
    _id: unknown;
    units: number;
    gross: number;
    name: string;
    slug: string;
    thumbnail: string;
    currentName?: string | null;
    currentSlug?: string | null;
    currentThumbnail?: string | null;
    ratingAvg?: number | null;
    ratingCount?: number | null;
  }>;
};

function salesBaseStages(sellerId: string): Document[] {
  return [
    {
      $match: {
        ...PAID_ORDER_MATCH,
        "items.sellerId": sellerId,
      },
    },
    { $unwind: "$items" },
    { $match: { "items.sellerId": sellerId } },
    {
      $addFields: {
        itemCommission: commissionExpression("$items.finalAmount"),
        saleDate: { $ifNull: ["$paidAt", "$createdAt"] },
      },
    },
  ];
}

function mapMonthly(
  rows: Array<{ _id: string; units: number; gross: number; commission: number }>,
  now: Date,
): SellerMonthlyPoint[] {
  const months = lastMonthKeys(12, now);
  return fillMonthlySeries(
    months,
    rows.map((row) => ({ month: row._id, row })),
    (month, entry) => {
      const gross = entry?.row.gross ?? 0;
      const commission = entry?.row.commission ?? 0;
      return {
        month,
        label: monthLabel(month),
        units: entry?.row.units ?? 0,
        gross,
        commission,
        earnings: Math.max(0, gross - commission),
      };
    },
  );
}

/**
 * Seller overview built from MongoDB aggregation pipelines:
 * product status counts, weighted rating, paid item sales/earnings, 12-month
 * sales series and best-selling products.
 */
export async function getSellerDashboard(
  sellerId: string,
  now: Date = new Date(),
): Promise<SellerDashboard> {
  const db = await getDb();

  const [productStats] = await db
    .collection("products")
    .aggregate<ProductStatsFacet>([
      { $match: { sellerId } },
      {
        $facet: {
          statuses: [{ $group: { _id: "$status", count: { $sum: 1 } } }],
          ratings: [
            {
              $group: {
                _id: null,
                weighted: {
                  $sum: {
                    $multiply: [
                      { $ifNull: ["$ratingAvg", 0] },
                      { $ifNull: ["$ratingCount", 0] },
                    ],
                  },
                },
                count: { $sum: { $ifNull: ["$ratingCount", 0] } },
              },
            },
          ],
        },
      },
    ])
    .toArray();

  const [sales] = await db
    .collection("orders")
    .aggregate<SellerSalesFacet>([
      ...salesBaseStages(sellerId),
      {
        $facet: {
          totals: [
            {
              $group: {
                _id: null,
                units: { $sum: "$items.quantity" },
                gross: { $sum: "$items.finalAmount" },
                commission: { $sum: "$itemCommission" },
              },
            },
          ],
          monthly: [
            {
              $group: {
                _id: { $dateToString: { format: "%Y-%m", date: "$saleDate" } },
                units: { $sum: "$items.quantity" },
                gross: { $sum: "$items.finalAmount" },
                commission: { $sum: "$itemCommission" },
              },
            },
            { $sort: { _id: 1 } },
          ],
          bestSellers: [
            {
              $group: {
                _id: "$items.productId",
                units: { $sum: "$items.quantity" },
                gross: { $sum: "$items.finalAmount" },
                name: { $first: "$items.name" },
                slug: { $first: "$items.slug" },
                thumbnail: { $first: "$items.thumbnail" },
              },
            },
            { $sort: { units: -1, gross: -1 } },
            { $limit: 5 },
            {
              $lookup: {
                from: "products",
                localField: "_id",
                foreignField: "_id",
                as: "productDoc",
                pipeline: [
                  { $project: { name: 1, slug: 1, thumbnail: 1, ratingAvg: 1, ratingCount: 1 } },
                ],
              },
            },
            { $unwind: { path: "$productDoc", preserveNullAndEmptyArrays: true } },
            {
              $project: {
                units: 1,
                gross: 1,
                name: { $ifNull: ["$productDoc.name", "$name"] },
                slug: { $ifNull: ["$productDoc.slug", "$slug"] },
                thumbnail: { $ifNull: ["$productDoc.thumbnail", "$thumbnail"] },
                ratingAvg: { $ifNull: ["$productDoc.ratingAvg", 0] },
                ratingCount: { $ifNull: ["$productDoc.ratingCount", 0] },
              },
            },
          ],
        },
      },
    ])
    .toArray();

  const statusCounts = new Map<string, number>();
  for (const row of productStats?.statuses ?? []) {
    statusCounts.set(row._id, row.count);
  }
  const totalProducts = Array.from(statusCounts.values()).reduce((sum, n) => sum + n, 0);
  const ratingCount = productStats?.ratings[0]?.count ?? 0;
  const weightedRating = productStats?.ratings[0]?.weighted ?? 0;
  const averageRating =
    ratingCount > 0 ? Math.round((weightedRating / ratingCount) * 100) / 100 : 0;

  const totals = sales?.totals[0] ?? { units: 0, gross: 0, commission: 0 };

  const bestSellers: SellerBestProduct[] = (sales?.bestSellers ?? []).map((row) => ({
    productId: String(row._id),
    name: row.name || "Product",
    slug: row.slug || "",
    thumbnail: row.thumbnail || "",
    units: row.units ?? 0,
    gross: row.gross ?? 0,
    ratingAvg: typeof row.ratingAvg === "number" ? row.ratingAvg : 0,
    ratingCount: typeof row.ratingCount === "number" ? row.ratingCount : 0,
  }));

  return {
    stats: {
      totalProducts,
      approvedProducts: statusCounts.get("approved") ?? 0,
      pendingProducts: statusCounts.get("pending") ?? 0,
      rejectedProducts: statusCounts.get("rejected") ?? 0,
      archivedProducts: statusCounts.get("archived") ?? 0,
      totalSales: totals.units,
      grossRevenue: totals.gross,
      commission: totals.commission,
      earnings: Math.max(0, totals.gross - totals.commission),
      averageRating,
      ratingCount,
    },
    monthlySales: mapMonthly(sales?.monthly ?? [], now),
    bestSellers,
  };
}

type SellerSaleRaw = {
  orderId: string;
  productId: unknown;
  name: string;
  slug: string;
  thumbnail: string;
  fileType: ProductFileType;
  quantity: number;
  gross: number;
  commission: number;
  net: number;
  date: Date | string;
};

type SellerSalesListFacet = {
  items: SellerSaleRaw[];
  total: Array<{ count: number }>;
  summary: Array<{ units: number; gross: number; commission: number }>;
};

/** Paid line items belonging to this seller, newest first, with all-time totals. */
export async function listSellerSales(
  sellerId: string,
  query: SellerSalesQuery,
): Promise<{ items: SellerSale[]; total: number; summary: SellerEarningsSummary }> {
  const db = await getDb();

  const [result] = await db
    .collection("orders")
    .aggregate<SellerSalesListFacet>([
      ...salesBaseStages(sellerId),
      {
        $facet: {
          items: [
            { $sort: { saleDate: -1, orderId: 1, "items.productId": 1 } },
            { $skip: (query.page - 1) * query.limit },
            { $limit: query.limit },
            {
              $project: {
                _id: 0,
                orderId: 1,
                productId: "$items.productId",
                name: "$items.name",
                slug: "$items.slug",
                thumbnail: "$items.thumbnail",
                fileType: "$items.fileType",
                quantity: "$items.quantity",
                gross: "$items.finalAmount",
                commission: "$itemCommission",
                net: { $subtract: ["$items.finalAmount", "$itemCommission"] },
                date: "$saleDate",
              },
            },
          ],
          total: [{ $count: "count" }],
          summary: [
            {
              $group: {
                _id: null,
                units: { $sum: "$items.quantity" },
                gross: { $sum: "$items.finalAmount" },
                commission: { $sum: "$itemCommission" },
              },
            },
          ],
        },
      },
    ])
    .toArray();

  const items: SellerSale[] = (result?.items ?? []).map((row) => ({
    id: `${row.orderId}:${String(row.productId)}`,
    orderId: row.orderId,
    productId: String(row.productId),
    name: row.name,
    slug: row.slug,
    thumbnail: row.thumbnail,
    fileType: row.fileType,
    quantity: row.quantity ?? 1,
    gross: row.gross,
    commission: row.commission,
    net: row.net,
    date: toIso(row.date),
  }));

  const summaryRow = result?.summary[0];
  const gross = summaryRow?.gross ?? 0;
  const commission = summaryRow?.commission ?? 0;

  return {
    items,
    total: result?.total[0]?.count ?? 0,
    summary: {
      units: summaryRow?.units ?? 0,
      gross,
      commission,
      net: Math.max(0, gross - commission),
    },
  };
}

type SellerEarningsFacet = {
  totals: Array<{ units: number; gross: number; commission: number }>;
  history: Array<{ _id: string; units: number; gross: number; commission: number }>;
};

/** All-time gross, 10% platform commission, 90% net and monthly history. */
export async function getSellerEarnings(sellerId: string): Promise<SellerEarnings> {
  const db = await getDb();

  const [result] = await db
    .collection("orders")
    .aggregate<SellerEarningsFacet>([
      ...salesBaseStages(sellerId),
      {
        $facet: {
          totals: [
            {
              $group: {
                _id: null,
                units: { $sum: "$items.quantity" },
                gross: { $sum: "$items.finalAmount" },
                commission: { $sum: "$itemCommission" },
              },
            },
          ],
          history: [
            {
              $group: {
                _id: { $dateToString: { format: "%Y-%m", date: "$saleDate" } },
                units: { $sum: "$items.quantity" },
                gross: { $sum: "$items.finalAmount" },
                commission: { $sum: "$itemCommission" },
              },
            },
            { $sort: { _id: -1 } },
          ],
        },
      },
    ])
    .toArray();

  const totals = result?.totals[0] ?? { units: 0, gross: 0, commission: 0 };

  return {
    summary: {
      units: totals.units,
      gross: totals.gross,
      commission: totals.commission,
      net: Math.max(0, totals.gross - totals.commission),
    },
    history: (result?.history ?? []).map((row) => ({
      month: row._id,
      label: monthLabel(row._id),
      units: row.units,
      gross: row.gross,
      commission: row.commission,
      earnings: Math.max(0, row.gross - row.commission),
    })),
  };
}

type SellerReviewRaw = {
  _id: unknown;
  rating: number;
  comment: string;
  createdAt: Date;
  updatedAt: Date;
  buyerDoc?: { _id?: unknown; name?: string; image?: string | null } | null;
  productDoc?: {
    _id?: unknown;
    name?: string;
    slug?: string;
    thumbnail?: string;
  } | null;
};

type SellerReviewFacet = {
  items: SellerReviewRaw[];
  total: Array<{ count: number }>;
  summary: Array<{ averageRating: number | null; total: number }>;
};

/** Verified reviews for the seller's own products (read-only, non-deleted). */
export async function listSellerReviews(
  sellerId: string,
  query: SellerReviewsQuery,
): Promise<SellerReviewsResult> {
  const db = await getDb();

  const match: Document = { isDeleted: { $ne: true } };
  if (query.productId) match.productId = toObjectId(query.productId, "product id");
  if (query.rating) match.rating = query.rating;

  const productLookup = {
    $lookup: {
      from: "products",
      localField: "productId",
      foreignField: "_id",
      as: "productDoc",
      pipeline: [
        { $match: { sellerId } },
        { $project: { name: 1, slug: 1, thumbnail: 1 } },
      ],
    },
  };

  const [[result], productDocs] = await Promise.all([
    db
      .collection("reviews")
      .aggregate<SellerReviewFacet>([
        { $match: match },
        productLookup,
        { $unwind: "$productDoc" },
        ...reviewBuyerLookupStages,
        {
          $facet: {
            items: [
              { $sort: { createdAt: -1 } },
              { $skip: (query.page - 1) * query.limit },
              { $limit: query.limit },
              {
                $project: {
                  rating: 1,
                  comment: 1,
                  createdAt: 1,
                  updatedAt: 1,
                  buyerDoc: { _id: 1, name: 1, image: 1 },
                  productDoc: { _id: 1, name: 1, slug: 1, thumbnail: 1 },
                },
              },
            ],
            total: [{ $count: "count" }],
            summary: [
              {
                $group: {
                  _id: null,
                  averageRating: { $avg: "$rating" },
                  total: { $sum: 1 },
                },
              },
            ],
          },
        },
      ])
      .toArray(),
    db
      .collection("products")
      .find({ sellerId }, { projection: { name: 1 } })
      .sort({ name: 1 })
      .toArray(),
  ]);

  const items: SellerReviewItem[] = (result?.items ?? [])
    .map((doc) => {
      const buyer = doc.buyerDoc;
      const product = doc.productDoc;
      return {
        id: String(doc._id),
        rating: doc.rating,
        comment: doc.comment,
        createdAt: toIso(doc.createdAt),
        updatedAt: toIso(doc.updatedAt),
        buyer:
          buyer && buyer._id != null
            ? {
                id: String(buyer._id),
                name: buyer.name ?? "PixelMart Buyer",
                image: buyer.image ?? null,
              }
            : null,
        product:
          product && product._id != null
            ? {
                id: String(product._id),
                name: product.name ?? "Product",
                slug: product.slug ?? "",
                thumbnail: product.thumbnail ?? "",
              }
            : null,
      };
    });

  const summaryRow = result?.summary[0];
  const averageRating =
    summaryRow && typeof summaryRow.averageRating === "number"
      ? Math.round(summaryRow.averageRating * 100) / 100
      : 0;

  return {
    items,
    total: result?.total[0]?.count ?? 0,
    summary: {
      total: summaryRow?.total ?? 0,
      averageRating,
    },
    products: productDocs.map((doc) => ({
      id: String(doc._id),
      name: String((doc as { name?: string }).name ?? "Product"),
    })),
  };
}
