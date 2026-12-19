import type { ObjectId } from "mongodb";
import type { ProductFileType } from "../products/product.types.js";

export const ORDER_STATUSES = ["pending", "paid", "failed", "cancelled"] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const PAYMENT_STATUSES = ["pending", "paid", "failed", "cancelled"] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

export const PAYMENT_GATEWAY = "stripe" as const;
export const ORDER_CURRENCY = "usd" as const;

export type OrderItem = {
  productId: ObjectId;
  sellerId: string;
  /** Snapshot of listing facts at purchase time. */
  name: string;
  slug: string;
  thumbnail: string;
  fileType: ProductFileType;
  fileSize: number;
  /** Unit regular price in integer USD cents. */
  price: number;
  /** Unit discounted price in integer USD cents, or null. */
  discountPrice: number | null;
  /** Digital goods are always quantity 1. */
  quantity: 1;
  /** price * quantity */
  subtotal: number;
  /** subtotal - finalAmount */
  discount: number;
  /** Effective price the buyer pays for this item. */
  finalAmount: number;
  lastDownloadedAt: Date | null;
};

export type OrderPayment = {
  gateway: typeof PAYMENT_GATEWAY;
  /** Unique internal transaction identifier for this order. */
  transactionId: string;
  status: PaymentStatus;
  amount: number;
  currency: typeof ORDER_CURRENCY;
  stripeSessionId: string | null;
  stripePaymentIntentId: string | null;
  gatewayPageUrl: string | null;
  validatedAt: Date | null;
  /** Masked Stripe validation facts (no secrets or card data). */
  validationDetails: Record<string, unknown> | null;
  failureReason: string | null;
};

export type Order = {
  _id: ObjectId;
  /** Human-readable unique order identifier. */
  orderId: string;
  buyerId: string;
  items: OrderItem[];
  subtotal: number;
  discount: number;
  total: number;
  currency: typeof ORDER_CURRENCY;
  payment: OrderPayment;
  orderStatus: OrderStatus;
  paidAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
};

export type OrderPricing = {
  items: OrderItem[];
  subtotal: number;
  discount: number;
  total: number;
  currency: typeof ORDER_CURRENCY;
};

export type BuyerOrderItem = {
  productId: string;
  sellerId: string;
  name: string;
  slug: string;
  thumbnail: string;
  fileType: ProductFileType;
  fileSize: number;
  price: number;
  discountPrice: number | null;
  quantity: 1;
  subtotal: number;
  discount: number;
  finalAmount: number;
  lastDownloadedAt: string | null;
};

export type BuyerOrder = {
  id: string;
  orderId: string;
  items: BuyerOrderItem[];
  subtotal: number;
  discount: number;
  total: number;
  currency: typeof ORDER_CURRENCY;
  payment: {
    gateway: typeof PAYMENT_GATEWAY;
    transactionId: string;
    status: PaymentStatus;
    amount: number;
    currency: typeof ORDER_CURRENCY;
    validatedAt: string | null;
    /** Only present while the order is still waiting for payment. */
    gatewayPageUrl: string | null;
    failureReason: string | null;
  };
  orderStatus: OrderStatus;
  paidAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export function toBuyerOrderItem(item: OrderItem): BuyerOrderItem {
  return {
    productId: item.productId.toHexString(),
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
    lastDownloadedAt: item.lastDownloadedAt ? item.lastDownloadedAt.toISOString() : null,
  };
}

export function toBuyerOrder(doc: Order): BuyerOrder {
  return {
    id: doc._id.toHexString(),
    orderId: doc.orderId,
    items: doc.items.map(toBuyerOrderItem),
    subtotal: doc.subtotal,
    discount: doc.discount,
    total: doc.total,
    currency: doc.currency,
    payment: {
      gateway: doc.payment.gateway,
      transactionId: doc.payment.transactionId,
      status: doc.payment.status,
      amount: doc.payment.amount,
      currency: doc.payment.currency,
      validatedAt: doc.payment.validatedAt ? doc.payment.validatedAt.toISOString() : null,
      gatewayPageUrl:
        doc.orderStatus === "pending" && doc.payment.status === "pending"
          ? doc.payment.gatewayPageUrl
          : null,
      failureReason: doc.payment.failureReason ?? null,
    },
    orderStatus: doc.orderStatus,
    paidAt: doc.paidAt ? doc.paidAt.toISOString() : null,
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
  };
}
