import { ApiError } from "../../lib/apiError.js";
import {
  ORDER_CURRENCY,
  type OrderItem,
  type OrderPricing,
} from "./order.types.js";
import type { Product } from "../products/product.types.js";

type PricingProduct = Pick<
  Product,
  | "_id"
  | "name"
  | "slug"
  | "sellerId"
  | "thumbnail"
  | "fileType"
  | "fileSize"
  | "price"
  | "discountPrice"
>;

/**
 * Build order line items exclusively from database product records.
 * Client-supplied prices or totals are never accepted.
 */
export function buildOrderItems(products: PricingProduct[]): OrderPricing {
  const items: OrderItem[] = products.map((product) => {
    if (!Number.isSafeInteger(product.price) || product.price <= 0) {
      throw new ApiError(409, "A product in your cart has invalid pricing.");
    }

    const discountPrice = product.discountPrice ?? null;
    if (
      discountPrice !== null &&
      (!Number.isSafeInteger(discountPrice) ||
        discountPrice <= 0 ||
        discountPrice > product.price)
    ) {
      throw new ApiError(409, "A product in your cart has invalid pricing.");
    }

    const finalAmount = discountPrice ?? product.price;
    const discount = product.price - finalAmount;

    return {
      productId: product._id,
      sellerId: product.sellerId,
      name: product.name,
      slug: product.slug,
      thumbnail: product.thumbnail,
      fileType: product.fileType,
      fileSize: product.fileSize,
      price: product.price,
      discountPrice,
      quantity: 1,
      subtotal: product.price,
      discount,
      finalAmount,
      lastDownloadedAt: null,
    };
  });

  const subtotal = items.reduce((sum, item) => sum + item.subtotal, 0);
  const discount = items.reduce((sum, item) => sum + item.discount, 0);
  const total = items.reduce((sum, item) => sum + item.finalAmount, 0);

  if (!Number.isSafeInteger(subtotal) || !Number.isSafeInteger(total)) {
    throw ApiError.badRequest("Order total is too large.");
  }

  return { items, subtotal, discount, total, currency: ORDER_CURRENCY };
}

export type StripeSessionLike = {
  id?: string | null;
  mode?: string | null;
  status?: string | null;
  payment_status?: string | null;
  amount_total?: number | null;
  amount_subtotal?: number | null;
  currency?: string | null;
  client_reference_id?: string | null;
  metadata?: Record<string, string> | null;
  payment_intent?: string | { id?: string } | null;
  livemode?: boolean;
};

/**
 * Verify an order's stored totals still add up before trusting it for payment.
 */
export function verifyOrderIntegrity(order: {
  items: Array<Pick<OrderItem, "price" | "finalAmount" | "discount" | "quantity">>;
  subtotal: number;
  discount: number;
  total: number;
  payment?: { amount?: number | null; currency?: string | null };
}): void {
  const subtotal = order.items.reduce((sum, item) => sum + item.price * item.quantity, 0);
  const discount = order.items.reduce((sum, item) => sum + item.discount, 0);
  const total = order.items.reduce((sum, item) => sum + item.finalAmount, 0);

  const valid =
    order.items.length > 0 &&
    subtotal === order.subtotal &&
    discount === order.discount &&
    total === order.total &&
    subtotal - discount === total &&
    (order.payment?.amount == null || order.payment.amount === order.total) &&
    (order.payment?.currency == null || order.payment.currency === ORDER_CURRENCY);

  if (!valid) {
    throw ApiError.conflict("Order totals failed the integrity check.");
  }
}

/**
 * Re-fetched Stripe Checkout Session must match the stored order in every
 * security-relevant field: identity, amount, currency and payment state.
 */
export function verifyStripeSessionForOrder(
  order: {
    orderId: string;
    buyerId: string;
    subtotal: number;
    discount: number;
    total: number;
    currency: string;
    items: Array<Pick<OrderItem, "price" | "finalAmount" | "discount" | "quantity">>;
    payment: {
      transactionId: string;
      amount?: number | null;
      currency?: string | null;
      stripeSessionId?: string | null;
    };
  },
  session: StripeSessionLike,
): void {
  verifyOrderIntegrity(order);

  if (!session.id || typeof session.id !== "string") {
    throw ApiError.badRequest("Stripe Checkout Session is missing its identifier.");
  }

  if (order.payment.stripeSessionId && session.id !== order.payment.stripeSessionId) {
    throw ApiError.badRequest("Stripe Checkout Session does not belong to this order.");
  }

  if (session.mode && session.mode !== "payment") {
    throw ApiError.badRequest("Stripe Checkout Session is not a one-time payment.");
  }

  if (session.payment_status !== "paid") {
    throw ApiError.badRequest("Stripe has not confirmed this payment as paid.");
  }

  if (typeof session.amount_total !== "number" || session.amount_total !== order.total) {
    throw ApiError.badRequest("Stripe payment amount does not match the order total.");
  }

  if (!session.currency || session.currency.toLowerCase() !== order.currency.toLowerCase()) {
    throw ApiError.badRequest("Stripe payment currency does not match the order currency.");
  }

  if (!session.client_reference_id || session.client_reference_id !== order.orderId) {
    throw ApiError.badRequest("Stripe payment reference does not match this order.");
  }

  const metadata = session.metadata ?? {};
  if (
    metadata.orderId !== order.orderId ||
    metadata.transactionId !== order.payment.transactionId ||
    metadata.buyerId !== order.buyerId
  ) {
    throw ApiError.badRequest("Stripe payment metadata does not match this order.");
  }
}

export function extractPaymentIntentId(session: StripeSessionLike): string | null {
  if (typeof session.payment_intent === "string") return session.payment_intent;
  if (
    session.payment_intent &&
    typeof session.payment_intent === "object" &&
    typeof session.payment_intent.id === "string"
  ) {
    return session.payment_intent.id;
  }
  return null;
}

export function buildValidationDetails(session: StripeSessionLike): Record<string, unknown> {
  return {
    sessionId: session.id ?? null,
    mode: session.mode ?? null,
    status: session.status ?? null,
    paymentStatus: session.payment_status ?? null,
    amountTotal: typeof session.amount_total === "number" ? session.amount_total : null,
    currency: session.currency ?? null,
    livemode: typeof session.livemode === "boolean" ? session.livemode : null,
  };
}

export type PaidClaimUpdate = {
  now: Date;
  paymentIntentId: string | null;
  validationDetails: Record<string, unknown>;
};

/**
 * Storage abstraction around orders so the idempotent paid transition can be
 * tested without a live MongoDB deployment.
 */
export type OrderPaymentStore = {
  findOrderByOrderId(orderId: string): Promise<OrderDocLike | null>;
  /**
   * Atomically transition an order to paid only when it is not already paid.
   * Must return the updated order, or null when another caller won the race.
   */
  claimPaid(orderId: string, update: PaidClaimUpdate): Promise<OrderDocLike | null>;
  incrementProductSales(productIds: OrderDocLike["items"][number]["productId"][], now: Date): Promise<void>;
};

export type OrderDocLike = {
  orderId: string;
  buyerId: string;
  items: OrderItem[];
  subtotal: number;
  discount: number;
  total: number;
  currency: string;
  orderStatus: string;
  paidAt: Date | null;
  updatedAt: Date;
  payment: {
    transactionId: string;
    status: string;
    amount: number;
    currency: string;
    stripeSessionId: string | null;
    stripePaymentIntentId: string | null;
    gatewayPageUrl: string | null;
    validatedAt: Date | null;
    validationDetails: Record<string, unknown> | null;
    failureReason: string | null;
  };
};

export type ConfirmPaidResult<T extends OrderDocLike = OrderDocLike> = {
  order: T;
  alreadyPaid: boolean;
};

/**
 * Verify a paid Stripe session and mark the order paid exactly once.
 * Repeated webhooks or confirmation polls see `alreadyPaid: true` and never
 * increment product sales a second time.
 */
export async function confirmPaidOrder<T extends OrderDocLike>(
  store: OrderPaymentStore,
  orderId: string,
  session: StripeSessionLike,
  now = new Date(),
): Promise<ConfirmPaidResult<T>> {
  const existing = await store.findOrderByOrderId(orderId);
  if (!existing) {
    throw ApiError.notFound("Order not found");
  }

  if (existing.orderStatus === "paid" && existing.payment.status === "paid") {
    return { order: existing as T, alreadyPaid: true };
  }

  verifyStripeSessionForOrder(existing, session);

  const updated = await store.claimPaid(orderId, {
    now,
    paymentIntentId: extractPaymentIntentId(session),
    validationDetails: buildValidationDetails(session),
  });

  if (!updated) {
    // Another webhook/confirmation won the atomic transition.
    const latest = await store.findOrderByOrderId(orderId);
    if (latest && latest.orderStatus === "paid" && latest.payment.status === "paid") {
      return { order: latest as T, alreadyPaid: true };
    }
    throw ApiError.conflict("Order could not be marked as paid. Please try again.");
  }

  await store.incrementProductSales(
    updated.items.map((item) => item.productId),
    now,
  );

  return { order: updated as T, alreadyPaid: false };
}
