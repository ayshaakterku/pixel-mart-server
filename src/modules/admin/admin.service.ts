import type { Document } from "mongodb";
import { ObjectId } from "mongodb";
import { getDb } from "../../config/db.js";
import { ApiError } from "../../lib/apiError.js";
import { escapeRegex } from "../../lib/slugify.js";
import {
  fillMonthlySeries,
  lastMonthKeys,
  monthLabel,
  monthWindowStart,
} from "../../lib/monthly.js";
import { toObjectId } from "../../lib/objectId.js";
import {
  findUserById,
  isLastActiveAdmin,
  updateUserRole,
  updateUserStatus,
} from "../users/user.service.js";
import type { AppUser, UserRole, UserStatus } from "../users/user.types.js";
import { recalculateProductRating } from "../reviews/review.service.js";
import type { OrderStatus, PaymentStatus } from "../orders/order.types.js";
import type { ProductFileType } from "../products/product.types.js";
import type {
  AdminCategoryPoint,
  AdminDashboard,
  AdminDashboardStats,
  AdminMonthlyRegistrationPoint,
  AdminMonthlySalesPoint,
  AdminOrder,
  AdminOrderItem,
  AdminPayment,
  AdminPaymentValidationDetails,
  AdminReview,
  AdminUser,
  AdminUserRef,
} from "./admin.types.js";
import type {
  AdminOrdersQuery,
  AdminPaymentsQuery,
  AdminReviewsQuery,
  AdminUsersQuery,
} from "./admin.validation.js";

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

function toIsoOrNull(value: unknown): string | null {
  const date = toDate(value);
  return date ? date.toISOString() : null;
}

function toAdminUserFromDoc(doc: AppUser): AdminUser {
  return {
    id: doc._id,
    name: doc.name,
    email: doc.email,
    image: doc.image ?? null,
    phone: doc.phone ?? null,
    bio: doc.bio ?? null,
    role: doc.role,
    status: doc.status,
    createdAt: toIso(doc.createdAt),
  };
}

type AdminUserRaw = {
  id?: string;
  _id?: unknown;
  name?: string;
  email?: string;
  image?: string | null;
  phone?: string | null;
  bio?: string | null;
  role?: UserRole;
  status?: UserStatus;
  createdAt?: Date;
};

function toAdminUserFromAggregate(doc: AdminUserRaw): AdminUser {
  return {
    id: doc.id ?? String(doc._id ?? ""),
    name: doc.name ?? "",
    email: doc.email ?? "",
    image: doc.image ?? null,
    phone: doc.phone ?? null,
    bio: doc.bio ?? null,
    role: doc.role ?? "buyer",
    status: doc.status ?? "active",
    createdAt: toIso(doc.createdAt),
  };
}

// ------------------------------------------------------------------ Dashboard

type AdminDashboardFacets = {
  userFacets: {
    roles: Array<{ _id: UserRole; count: number }>;
    statuses: Array<{ _id: UserStatus; count: number }>;
    monthly: Array<{ _id: string; count: number }>;
  };
  productFacets: {
    statuses: Array<{ _id: string; count: number }>;
    categories: Array<{
      categoryId: string | null;
      name: string;
      slug: string | null;
      count: number;
    }>;
  };
  orderFacets: {
    statuses: Array<{ _id: OrderStatus; count: number }>;
    paid: Array<{ paidOrders: number; revenue: number }>;
    monthly: Array<{ _id: string; orders: number; revenue: number }>;
  };
  pendingApplications: Array<{ count: number }>;
};

/**
 * Admin platform overview. Every statistic, monthly series and category
 * distribution is produced from MongoDB aggregation pipelines.
 */
export async function getAdminDashboard(
  now: Date = new Date(),
): Promise<AdminDashboard> {
  const db = await getDb();
  const months = lastMonthKeys(12, now);
  const windowStart = monthWindowStart(12, now);

  const [userFacets] = await db
    .collection("users")
    .aggregate<AdminDashboardFacets["userFacets"]>([
      {
        $facet: {
          roles: [{ $group: { _id: "$role", count: { $sum: 1 } } }],
          statuses: [{ $group: { _id: "$status", count: { $sum: 1 } } }],
          monthly: [
            { $match: { createdAt: { $gte: windowStart } } },
            {
              $group: {
                _id: { $dateToString: { format: "%Y-%m", date: "$createdAt" } },
                count: { $sum: 1 },
              },
            },
            { $sort: { _id: 1 } },
          ],
        },
      },
    ])
    .toArray();

  const [productFacets] = await db
    .collection("products")
    .aggregate<AdminDashboardFacets["productFacets"]>([
      {
        $facet: {
          statuses: [{ $group: { _id: "$status", count: { $sum: 1 } } }],
          categories: [
            { $group: { _id: "$categoryId", count: { $sum: 1 } } },
            { $sort: { count: -1, _id: 1 } },
            { $limit: 8 },
            {
              $lookup: {
                from: "categories",
                localField: "_id",
                foreignField: "_id",
                as: "categoryDoc",
                pipeline: [{ $project: { name: 1, slug: 1 } }],
              },
            },
            { $unwind: { path: "$categoryDoc", preserveNullAndEmptyArrays: true } },
            {
              $project: {
                _id: 0,
                categoryId: {
                  $convert: { input: "$_id", to: "string", onError: null, onNull: null },
                },
                name: { $ifNull: ["$categoryDoc.name", "Uncategorised"] },
                slug: { $ifNull: ["$categoryDoc.slug", null] },
                count: 1,
              },
            },
          ],
        },
      },
    ])
    .toArray();

  const [orderFacets] = await db
    .collection("orders")
    .aggregate<AdminDashboardFacets["orderFacets"]>([
      {
        $facet: {
          statuses: [{ $group: { _id: "$orderStatus", count: { $sum: 1 } } }],
          paid: [
            { $match: PAID_ORDER_MATCH },
            {
              $group: {
                _id: null,
                paidOrders: { $sum: 1 },
                revenue: { $sum: "$total" },
              },
            },
          ],
          monthly: [
            { $match: PAID_ORDER_MATCH },
            {
              $addFields: {
                saleDate: { $ifNull: ["$paidAt", "$createdAt"] },
              },
            },
            { $match: { saleDate: { $gte: windowStart } } },
            {
              $group: {
                _id: { $dateToString: { format: "%Y-%m", date: "$saleDate" } },
                orders: { $sum: 1 },
                revenue: { $sum: "$total" },
              },
            },
            { $sort: { _id: 1 } },
          ],
        },
      },
    ])
    .toArray();

  const pendingApplications = await db
    .collection("sellerApplications")
    .aggregate<{ count: number }>([
      { $match: { status: "pending" } },
      { $count: "count" },
    ])
    .toArray();

  // Users
  const roleCounts = new Map<string, number>();
  for (const row of userFacets?.roles ?? []) roleCounts.set(row._id, row.count);
  const totalUsers = Array.from(roleCounts.values()).reduce((sum, n) => sum + n, 0);
  const blockedUsers =
    userFacets?.statuses.find((row) => row._id === "blocked")?.count ?? 0;

  // Products
  const productStatusCounts = new Map<string, number>();
  for (const row of productFacets?.statuses ?? []) {
    productStatusCounts.set(row._id, row.count);
  }
  const totalProducts = Array.from(productStatusCounts.values()).reduce(
    (sum, n) => sum + n,
    0,
  );
  const pendingProducts = productStatusCounts.get("pending") ?? 0;
  const pendingSellerApplications = pendingApplications[0]?.count ?? 0;

  // Orders and verified revenue
  const orderStatusCounts = new Map<string, number>();
  for (const row of orderFacets?.statuses ?? []) {
    orderStatusCounts.set(row._id, row.count);
  }
  const totalOrders = Array.from(orderStatusCounts.values()).reduce(
    (sum, n) => sum + n,
    0,
  );
  const paid = orderFacets?.paid[0];

  const stats: AdminDashboardStats = {
    totalUsers,
    sellers: roleCounts.get("seller") ?? 0,
    buyers: roleCounts.get("buyer") ?? 0,
    admins: roleCounts.get("admin") ?? 0,
    blockedUsers,
    totalProducts,
    approvedProducts: productStatusCounts.get("approved") ?? 0,
    pendingProducts,
    pendingSellerApplications,
    pendingApprovals: pendingProducts + pendingSellerApplications,
    totalOrders,
    paidOrders: paid?.paidOrders ?? 0,
    verifiedGrossRevenue: paid?.revenue ?? 0,
  };

  const monthlyRegistrations: AdminMonthlyRegistrationPoint[] = fillMonthlySeries(
    months,
    (userFacets?.monthly ?? []).map((row) => ({ month: row._id, row })),
    (month, entry) => ({
      month,
      label: monthLabel(month),
      count: entry?.row.count ?? 0,
    }),
  );

  const monthlySales: AdminMonthlySalesPoint[] = fillMonthlySeries(
    months,
    (orderFacets?.monthly ?? []).map((row) => ({ month: row._id, row })),
    (month, entry) => ({
      month,
      label: monthLabel(month),
      orders: entry?.row.orders ?? 0,
      revenue: entry?.row.revenue ?? 0,
    }),
  );

  const categoryDistribution: AdminCategoryPoint[] = (productFacets?.categories ?? []).map(
    (row) => ({
      categoryId: row.categoryId,
      name: row.name || "Uncategorised",
      slug: row.slug ?? null,
      count: row.count,
    }),
  );

  return { stats, monthlySales, monthlyRegistrations, categoryDistribution };
}

// ---------------------------------------------------------------------- Users

export async function listAdminUsers(
  query: AdminUsersQuery,
): Promise<{ items: AdminUser[]; total: number }> {
  const db = await getDb();
  const match: Document = {};
  if (query.role) match.role = query.role;
  if (query.status) match.status = query.status;
  if (query.q) {
    const pattern = new RegExp(escapeRegex(query.q), "i");
    match.$or = [{ name: pattern }, { email: pattern }];
  }

  const [result] = await db
    .collection("users")
    .aggregate<{ items: AdminUserRaw[]; total: Array<{ count: number }> }>([
      { $match: match },
      {
        $facet: {
          items: [
            { $sort: { createdAt: -1 } },
            { $skip: (query.page - 1) * query.limit },
            { $limit: query.limit },
            {
              $project: {
                _id: 0,
                id: { $toString: "$_id" },
                name: 1,
                email: 1,
                image: 1,
                phone: 1,
                bio: 1,
                role: 1,
                status: 1,
                createdAt: 1,
              },
            },
          ],
          total: [{ $count: "count" }],
        },
      },
    ])
    .toArray();

  return {
    items: (result?.items ?? []).map(toAdminUserFromAggregate),
    total: result?.total[0]?.count ?? 0,
  };
}

export async function getAdminUser(userId: string): Promise<AdminUser> {
  const user = await findUserById(userId);
  if (!user) throw ApiError.notFound("User not found");
  return toAdminUserFromDoc(user);
}

/** Change a user's role while protecting the last active admin. */
export async function changeAdminUserRole(
  targetId: string,
  role: UserRole,
): Promise<AdminUser> {
  const target = await findUserById(targetId);
  if (!target) throw ApiError.notFound("User not found");

  if (target.role === role) {
    return toAdminUserFromDoc(target);
  }

  if (
    target.role === "admin" &&
    target.status === "active" &&
    (await isLastActiveAdmin(target._id))
  ) {
    throw ApiError.conflict(
      "The last active admin cannot be demoted. Promote another admin first.",
    );
  }

  const updated = await updateUserRole(targetId, role);
  if (!updated) throw ApiError.notFound("User not found");
  return toAdminUserFromDoc(updated);
}

/** Block a user. Blocked accounts lose every authenticated action immediately. */
export async function blockAdminUser(
  targetId: string,
  adminId: string,
): Promise<AdminUser> {
  const target = await findUserById(targetId);
  if (!target) throw ApiError.notFound("User not found");

  if (target._id === adminId) {
    throw ApiError.badRequest("You cannot block your own admin account.");
  }
  if (target.status === "blocked") {
    return toAdminUserFromDoc(target);
  }
  if (
    target.role === "admin" &&
    (await isLastActiveAdmin(target._id))
  ) {
    throw ApiError.conflict(
      "The last active admin cannot be blocked. Promote another admin first.",
    );
  }

  const updated = await updateUserStatus(targetId, "blocked");
  if (!updated) throw ApiError.notFound("User not found");
  return toAdminUserFromDoc(updated);
}

export async function unblockAdminUser(targetId: string): Promise<AdminUser> {
  const target = await findUserById(targetId);
  if (!target) throw ApiError.notFound("User not found");
  if (target.status === "active") {
    return toAdminUserFromDoc(target);
  }

  const updated = await updateUserStatus(targetId, "active");
  if (!updated) throw ApiError.notFound("User not found");
  return toAdminUserFromDoc(updated);
}

// --------------------------------------------------------------------- Orders

const adminBuyerLookupStage: Document = {
  $lookup: {
    from: "users",
    localField: "buyerId",
    foreignField: "_id",
    as: "buyerDoc",
    pipeline: [{ $project: { name: 1, email: 1, image: 1 } }],
  },
};

const adminBuyerUnwindStage: Document = {
  $unwind: { path: "$buyerDoc", preserveNullAndEmptyArrays: true },
};

type AdminOrderRaw = {
  id: string;
  orderId: string;
  items: Array<{
    productId: unknown;
    sellerId: string;
    name: string;
    slug: string;
    thumbnail: string;
    fileType: ProductFileType;
    fileSize: number;
    price: number;
    discountPrice?: number | null;
    quantity: 1;
    subtotal: number;
    discount: number;
    finalAmount: number;
    lastDownloadedAt?: Date | string | null;
  }>;
  subtotal: number;
  discount: number;
  total: number;
  currency: "usd";
  payment: {
    gateway: "stripe";
    transactionId: string;
    status: PaymentStatus;
    amount: number;
    currency: "usd";
    validatedAt: Date | null;
    failureReason: string | null;
  };
  orderStatus: OrderStatus;
  paidAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  buyerDoc?: {
    _id?: unknown;
    name?: string;
    email?: string;
    image?: string | null;
  } | null;
};

const adminOrderProjection: Document = {
  _id: 0,
  id: { $toString: "$_id" },
  orderId: 1,
  items: 1,
  subtotal: 1,
  discount: 1,
  total: 1,
  currency: 1,
  "payment.gateway": 1,
  "payment.transactionId": 1,
  "payment.status": 1,
  "payment.amount": 1,
  "payment.currency": 1,
  "payment.validatedAt": 1,
  "payment.failureReason": 1,
  orderStatus: 1,
  paidAt: 1,
  createdAt: 1,
  updatedAt: 1,
  buyerDoc: { _id: 1, name: 1, email: 1, image: 1 },
};

function mapAdminUserRef(
  doc: { _id?: unknown; name?: string; email?: string; image?: string | null } | null | undefined,
): AdminUserRef | null {
  if (!doc || doc._id == null) return null;
  return {
    id: String(doc._id),
    name: doc.name ?? "PixelMart User",
    email: doc.email ?? "",
    image: doc.image ?? null,
  };
}

function mapAdminOrder(raw: AdminOrderRaw): AdminOrder {
  const items: AdminOrderItem[] = (raw.items ?? []).map((item) => ({
    productId: String(item.productId),
    sellerId: item.sellerId,
    name: item.name,
    slug: item.slug,
    thumbnail: item.thumbnail,
    fileType: item.fileType,
    fileSize: item.fileSize,
    price: item.price,
    discountPrice: item.discountPrice ?? null,
    quantity: 1,
    subtotal: item.subtotal,
    discount: item.discount,
    finalAmount: item.finalAmount,
    lastDownloadedAt: toIsoOrNull(item.lastDownloadedAt),
  }));

  return {
    id: raw.id,
    orderId: raw.orderId,
    buyer: mapAdminUserRef(raw.buyerDoc),
    items,
    subtotal: raw.subtotal,
    discount: raw.discount,
    total: raw.total,
    currency: raw.currency,
    payment: {
      gateway: raw.payment.gateway,
      transactionId: raw.payment.transactionId,
      status: raw.payment.status,
      amount: raw.payment.amount,
      currency: raw.payment.currency,
      validatedAt: toIsoOrNull(raw.payment.validatedAt),
      failureReason: raw.payment.failureReason ?? null,
    },
    orderStatus: raw.orderStatus,
    paidAt: toIsoOrNull(raw.paidAt),
    createdAt: toIso(raw.createdAt),
    updatedAt: toIso(raw.updatedAt),
  };
}

/**
 * Admin order list: search by order ID or buyer email, filter by order status.
 * There is deliberately no mutation endpoint to mark an order paid manually.
 */
export async function listAdminOrders(
  query: AdminOrdersQuery,
): Promise<{ items: AdminOrder[]; total: number }> {
  const db = await getDb();
  const pipeline: Document[] = [adminBuyerLookupStage, adminBuyerUnwindStage];

  if (query.status) {
    pipeline.push({ $match: { orderStatus: query.status } });
  }
  if (query.q) {
    const pattern = new RegExp(escapeRegex(query.q), "i");
    pipeline.push({
      $match: {
        $or: [{ orderId: pattern }, { "buyerDoc.email": pattern }],
      },
    });
  }

  pipeline.push({
    $facet: {
      items: [
        { $sort: { createdAt: -1 } },
        { $skip: (query.page - 1) * query.limit },
        { $limit: query.limit },
        { $project: adminOrderProjection },
      ],
      total: [{ $count: "count" }],
    },
  });

  const [result] = await db
    .collection("orders")
    .aggregate<{ items: AdminOrderRaw[]; total: Array<{ count: number }> }>(pipeline)
    .toArray();

  return {
    items: (result?.items ?? []).map(mapAdminOrder),
    total: result?.total[0]?.count ?? 0,
  };
}

export async function getAdminOrder(orderId: string): Promise<AdminOrder> {
  const db = await getDb();
  const [doc] = await db
    .collection("orders")
    .aggregate<AdminOrderRaw>([
      { $match: { orderId } },
      adminBuyerLookupStage,
      adminBuyerUnwindStage,
      { $project: adminOrderProjection },
    ])
    .toArray();

  if (!doc) throw ApiError.notFound("Order not found");
  return mapAdminOrder(doc);
}

// ------------------------------------------------------------------- Payments

type AdminPaymentRaw = {
  id: string;
  orderId: string;
  orderStatus: OrderStatus;
  createdAt: Date;
  buyerDoc?: {
    _id?: unknown;
    name?: string;
    email?: string;
    image?: string | null;
  } | null;
  gateway: "stripe";
  transactionId: string;
  status: PaymentStatus;
  amount: number;
  currency: "usd";
  validatedAt: Date | null;
  failureReason: string | null;
  validationDetails?: {
    sessionId?: string | null;
    mode?: string | null;
    status?: string | null;
    paymentStatus?: string | null;
    amountTotal?: number | null;
    currency?: string | null;
    livemode?: boolean | null;
  } | null;
};

const adminPaymentProjection: Document = {
  _id: 0,
  id: { $toString: "$_id" },
  orderId: 1,
  orderStatus: 1,
  createdAt: 1,
  buyerDoc: { _id: 1, name: 1, email: 1, image: 1 },
  gateway: "$payment.gateway",
  transactionId: "$payment.transactionId",
  status: "$payment.status",
  amount: "$payment.amount",
  currency: "$payment.currency",
  validatedAt: "$payment.validatedAt",
  failureReason: "$payment.failureReason",
  // Allowlist only non-sensitive Stripe validation facts. Card data, secrets,
  // session URLs and payment intent identifiers are never selected.
  validationDetails: {
    sessionId: { $ifNull: ["$payment.validationDetails.sessionId", null] },
    mode: { $ifNull: ["$payment.validationDetails.mode", null] },
    status: { $ifNull: ["$payment.validationDetails.status", null] },
    paymentStatus: { $ifNull: ["$payment.validationDetails.paymentStatus", null] },
    amountTotal: { $ifNull: ["$payment.validationDetails.amountTotal", null] },
    currency: { $ifNull: ["$payment.validationDetails.currency", null] },
    livemode: { $ifNull: ["$payment.validationDetails.livemode", null] },
  },
};

function mapValidationDetails(
  raw: AdminPaymentRaw["validationDetails"],
): AdminPaymentValidationDetails | null {
  if (!raw) return null;
  const details: AdminPaymentValidationDetails = {
    sessionId: typeof raw.sessionId === "string" ? raw.sessionId : null,
    mode: typeof raw.mode === "string" ? raw.mode : null,
    status: typeof raw.status === "string" ? raw.status : null,
    paymentStatus: typeof raw.paymentStatus === "string" ? raw.paymentStatus : null,
    amountTotal: typeof raw.amountTotal === "number" ? raw.amountTotal : null,
    currency: typeof raw.currency === "string" ? raw.currency : null,
    livemode: typeof raw.livemode === "boolean" ? raw.livemode : null,
  };
  const hasValue = Object.values(details).some((value) => value !== null);
  return hasValue ? details : null;
}

function mapAdminPayment(raw: AdminPaymentRaw): AdminPayment {
  return {
    id: raw.id,
    orderId: raw.orderId,
    orderStatus: raw.orderStatus,
    buyer: mapAdminUserRef(raw.buyerDoc),
    gateway: raw.gateway,
    transactionId: raw.transactionId,
    amount: raw.amount,
    currency: raw.currency,
    status: raw.status,
    validatedAt: toIsoOrNull(raw.validatedAt),
    createdAt: toIso(raw.createdAt),
    failureReason: raw.failureReason ?? null,
    validationDetails: mapValidationDetails(raw.validationDetails),
  };
}

/** Payment records derived from embedded order payment details. */
export async function listAdminPayments(
  query: AdminPaymentsQuery,
): Promise<{ items: AdminPayment[]; total: number }> {
  const db = await getDb();
  const pipeline: Document[] = [adminBuyerLookupStage, adminBuyerUnwindStage];

  if (query.status) {
    pipeline.push({ $match: { "payment.status": query.status } });
  }
  if (query.q) {
    const pattern = new RegExp(escapeRegex(query.q), "i");
    pipeline.push({
      $match: {
        $or: [
          { "payment.transactionId": pattern },
          { orderId: pattern },
          { "buyerDoc.email": pattern },
        ],
      },
    });
  }

  pipeline.push({
    $facet: {
      items: [
        { $sort: { createdAt: -1 } },
        { $skip: (query.page - 1) * query.limit },
        { $limit: query.limit },
        { $project: adminPaymentProjection },
      ],
      total: [{ $count: "count" }],
    },
  });

  const [result] = await db
    .collection("orders")
    .aggregate<{ items: AdminPaymentRaw[]; total: Array<{ count: number }> }>(pipeline)
    .toArray();

  return {
    items: (result?.items ?? []).map(mapAdminPayment),
    total: result?.total[0]?.count ?? 0,
  };
}

// -------------------------------------------------------------------- Reviews

type AdminReviewRaw = {
  id: string;
  productId: string;
  rating: number;
  comment: string;
  isDeleted?: boolean;
  moderationReason?: string | null;
  moderatedBy?: string | null;
  moderatedAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
  buyerDoc?: {
    _id?: unknown;
    name?: string;
    email?: string;
    image?: string | null;
  } | null;
  productDoc?: {
    _id?: unknown;
    name?: string;
    slug?: string;
    thumbnail?: string;
  } | null;
};

const adminReviewProjection: Document = {
  _id: 0,
  id: { $toString: "$_id" },
  productId: { $convert: { input: "$productId", to: "string", onError: null, onNull: null } },
  rating: 1,
  comment: 1,
  isDeleted: { $ifNull: ["$isDeleted", false] },
  moderationReason: { $ifNull: ["$moderationReason", null] },
  moderatedBy: { $ifNull: ["$moderatedBy", null] },
  moderatedAt: { $ifNull: ["$moderatedAt", null] },
  createdAt: 1,
  updatedAt: 1,
  buyerDoc: { _id: 1, name: 1, email: 1, image: 1 },
  productDoc: { _id: 1, name: 1, slug: 1, thumbnail: 1 },
};

function mapAdminReview(raw: AdminReviewRaw): AdminReview {
  const buyer = raw.buyerDoc;
  const product = raw.productDoc;
  return {
    id: raw.id,
    productId: raw.productId ?? "",
    rating: raw.rating,
    comment: raw.comment,
    isDeleted: raw.isDeleted ?? false,
    moderationReason: raw.moderationReason ?? null,
    moderatedBy: raw.moderatedBy ?? null,
    moderatedAt: toIsoOrNull(raw.moderatedAt),
    createdAt: toIso(raw.createdAt),
    updatedAt: toIso(raw.updatedAt),
    buyer:
      buyer && buyer._id != null
        ? {
            id: String(buyer._id),
            name: buyer.name ?? "PixelMart Buyer",
            email: buyer.email ?? "",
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
}

export async function listAdminReviews(
  query: AdminReviewsQuery,
): Promise<{ items: AdminReview[]; total: number }> {
  const db = await getDb();
  const match: Document = {};

  if (query.status === "active") match.isDeleted = { $ne: true };
  else if (query.status === "removed") match.isDeleted = true;
  if (query.productId) match.productId = toObjectId(query.productId, "product id");
  if (query.rating) match.rating = query.rating;

  const pipeline: Document[] = [
    { $match: match },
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
    {
      $lookup: {
        from: "users",
        localField: "buyerId",
        foreignField: "_id",
        as: "buyerDoc",
        pipeline: [{ $project: { name: 1, email: 1, image: 1 } }],
      },
    },
    { $unwind: { path: "$buyerDoc", preserveNullAndEmptyArrays: true } },
  ];

  if (query.q) {
    const pattern = new RegExp(escapeRegex(query.q), "i");
    pipeline.push({
      $match: {
        $or: [
          { "buyerDoc.name": pattern },
          { "buyerDoc.email": pattern },
          { "productDoc.name": pattern },
          { comment: pattern },
          { moderationReason: pattern },
        ],
      },
    });
  }

  pipeline.push({
    $facet: {
      items: [
        { $sort: { createdAt: -1 } },
        { $skip: (query.page - 1) * query.limit },
        { $limit: query.limit },
        { $project: adminReviewProjection },
      ],
      total: [{ $count: "count" }],
    },
  });

  const [result] = await db
    .collection("reviews")
    .aggregate<{ items: AdminReviewRaw[]; total: Array<{ count: number }> }>(pipeline)
    .toArray();

  return {
    items: (result?.items ?? []).map(mapAdminReview),
    total: result?.total[0]?.count ?? 0,
  };
}

/**
 * Soft-delete a review with a required moderation reason and recompute the
 * product rating. The row and its buyer are preserved for the admin audit tab.
 */
export async function removeAdminReview(
  reviewIdValue: string,
  adminId: string,
  reason: string,
): Promise<{ deleted: true; id: string; productId: string }> {
  const reviewId = toObjectId(reviewIdValue, "review id");
  const db = await getDb();
  const reviews = db.collection("reviews");
  const existing = await reviews.findOne<{ _id: ObjectId; productId: ObjectId; isDeleted?: boolean }>({
    _id: reviewId,
  });

  if (!existing) throw ApiError.notFound("Review not found");
  if (existing.isDeleted) {
    throw ApiError.conflict("This review has already been removed.");
  }

  const now = new Date();
  const updated = await reviews.findOneAndUpdate(
    { _id: reviewId, isDeleted: { $ne: true } },
    {
      $set: {
        isDeleted: true,
        moderationReason: reason,
        moderatedBy: adminId,
        moderatedAt: now,
        updatedAt: now,
      },
    },
    { returnDocument: "after" },
  );

  if (!updated) {
    throw ApiError.conflict("This review has already been removed.");
  }

  await recalculateProductRating(existing.productId);

  return {
    deleted: true,
    id: reviewId.toHexString(),
    productId: existing.productId.toHexString(),
  };
}
