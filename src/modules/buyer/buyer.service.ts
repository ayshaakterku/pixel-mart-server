import { getDb } from "../../config/db.js";
import type { ProductFileType } from "../products/product.types.js";
import {
  toBuyerOrder,
  type BuyerOrder,
  type Order,
} from "../orders/order.types.js";

export type BuyerDashboardStats = {
  totalPurchases: number;
  totalSpent: number;
  downloadableProducts: number;
  totalReviews: number;
};

export type BuyerRecentDownload = {
  orderId: string;
  productId: string;
  name: string;
  slug: string;
  thumbnail: string;
  fileType: ProductFileType;
  fileSize: number;
  amount: number;
  lastDownloadedAt: string;
};

export type BuyerDashboard = {
  stats: BuyerDashboardStats;
  recentPurchases: BuyerOrder[];
  recentDownloads: BuyerRecentDownload[];
};

type RawBuyerDownload = {
  orderId: string;
  productId: unknown;
  name: string;
  slug: string;
  thumbnail: string;
  fileType: ProductFileType;
  fileSize: number;
  amount: number;
  lastDownloadedAt: Date | null;
};

type BuyerOverviewFacet = {
  orderTotals: Array<{ paidOrders: number; totalSpent: number }>;
  productCount: Array<{ count: number }>;
  recentOrders: Order[];
  downloads: RawBuyerDownload[];
};

const PAID_ORDER_MATCH = {
  orderStatus: "paid",
  "payment.status": "paid",
} as const;

/**
 * Buyer dashboard overview built entirely from MongoDB aggregation pipelines
 * scoped to the authenticated buyer's own orders and reviews.
 */
export async function getBuyerDashboard(buyerId: string): Promise<BuyerDashboard> {
  const db = await getDb();

  const [ordersResult] = await db
    .collection<Order>("orders")
    .aggregate<BuyerOverviewFacet>([
      { $match: { buyerId, ...PAID_ORDER_MATCH } },
      {
        $facet: {
          orderTotals: [
            {
              $group: {
                _id: null,
                paidOrders: { $sum: 1 },
                totalSpent: { $sum: "$total" },
              },
            },
            { $project: { _id: 0, paidOrders: 1, totalSpent: 1 } },
          ],
          productCount: [
            { $unwind: "$items" },
            { $group: { _id: "$items.productId" } },
            { $count: "count" },
          ],
          recentOrders: [
            { $sort: { paidAt: -1, createdAt: -1 } },
            { $limit: 5 },
          ],
          downloads: [
            { $unwind: "$items" },
            { $match: { "items.lastDownloadedAt": { $ne: null } } },
            { $sort: { "items.lastDownloadedAt": -1 } },
            { $limit: 5 },
            {
              $project: {
                _id: 0,
                orderId: 1,
                productId: "$items.productId",
                name: "$items.name",
                slug: "$items.slug",
                thumbnail: "$items.thumbnail",
                fileType: "$items.fileType",
                fileSize: "$items.fileSize",
                amount: "$items.finalAmount",
                lastDownloadedAt: "$items.lastDownloadedAt",
              },
            },
          ],
        },
      },
    ])
    .toArray();

  const [reviewResult] = await db
    .collection("reviews")
    .aggregate<{ count: number }>([
      { $match: { buyerId, isDeleted: { $ne: true } } },
      { $count: "count" },
    ])
    .toArray();

  const totals = ordersResult?.orderTotals[0];

  const recentDownloads: BuyerRecentDownload[] = [];
  for (const item of ordersResult?.downloads ?? []) {
    if (!(item.lastDownloadedAt instanceof Date)) continue;
    recentDownloads.push({
      orderId: item.orderId,
      productId: String(item.productId),
      name: item.name,
      slug: item.slug,
      thumbnail: item.thumbnail,
      fileType: item.fileType,
      fileSize: item.fileSize,
      amount: item.amount,
      lastDownloadedAt: item.lastDownloadedAt.toISOString(),
    });
  }

  return {
    stats: {
      totalPurchases: totals?.paidOrders ?? 0,
      totalSpent: totals?.totalSpent ?? 0,
      downloadableProducts: ordersResult?.productCount[0]?.count ?? 0,
      totalReviews: reviewResult?.count ?? 0,
    },
    recentPurchases: (ordersResult?.recentOrders ?? []).map(toBuyerOrder),
    recentDownloads,
  };
}
