import { randomBytes } from "node:crypto";
import { ObjectId, type Collection } from "mongodb";
import { getDb } from "../../config/db.js";
import { env } from "../../config/env.js";
import { ApiError } from "../../lib/apiError.js";
import { toObjectId } from "../../lib/objectId.js";
import { createProductFileDownloadUrl } from "../../lib/storage.js";
import { getStripe, isStripeConfigured } from "../../lib/stripe.js";
import type { Product } from "../products/product.types.js";
import { assertDownloadAccess } from "./order.access.js";
import {
  buildOrderItems,
  buildValidationDetails,
  confirmPaidOrder,
  type OrderPaymentStore,
  type StripeSessionLike,
} from "./order.payments.js";
import {
  ORDER_CURRENCY,
  PAYMENT_GATEWAY,
  toBuyerOrder,
  toBuyerOrderItem,
  type BuyerOrder,
  type BuyerOrderItem,
  type Order,
} from "./order.types.js";
import type { MyOrdersQuery } from "./order.validation.js";

async function ordersCollection(): Promise<Collection<Order>> {
  const db = await getDb();
  return db.collection<Order>("orders");
}

async function productsCollection(): Promise<Collection<Product>> {
  const db = await getDb();
  return db.collection<Product>("products");
}

export type OrderBuyer = {
  id: string;
  email: string;
};

function generateOrderId(now: Date): string {
  const date = now.toISOString().slice(0, 10).replace(/-/g, "");
  const random = randomBytes(5).toString("hex").toUpperCase();
  return `PM-${date}-${random}`;
}

function generateTransactionId(): string {
  return `TXN-${randomBytes(12).toString("hex").toUpperCase()}`;
}

async function findOwnedProductIds(buyerId: string, productIds: ObjectId[]): Promise<ObjectId[]> {
  if (productIds.length === 0) return [];
  const orders = await ordersCollection();
  const paidOrders = await orders
    .find(
      {
        buyerId,
        orderStatus: "paid",
        "payment.status": "paid",
        "items.productId": { $in: productIds },
      },
      { projection: { "items.productId": 1 } },
    )
    .toArray();

  const owned = new Set<string>();
  for (const order of paidOrders) {
    for (const item of order.items ?? []) {
      if (productIds.some((id) => id.equals(item.productId))) {
        owned.add(item.productId.toHexString());
      }
    }
  }
  return productIds.filter((id) => owned.has(id.toHexString()));
}

/**
 * Load approved products by ordered IDs and build server-side pricing.
 * Rejects unknown/unapproved products, own products and already-purchased items.
 */
async function resolvePricing(buyerId: string, productIds: string[]) {
  const objectIds = productIds.map((id) => toObjectId(id, "product id"));
  const uniqueIds = Array.from(new Map(objectIds.map((id) => [id.toHexString(), id])).values());

  const products = await productsCollection();
  const docs = await products.find({ _id: { $in: uniqueIds } }).toArray();
  const byId = new Map(docs.map((doc) => [doc._id.toHexString(), doc]));

  const ordered: Product[] = [];
  for (const objectId of uniqueIds) {
    const product = byId.get(objectId.toHexString());
    if (!product) {
      throw ApiError.notFound("One or more products are no longer available.");
    }
    if (product.status !== "approved") {
      throw ApiError.badRequest(`"${product.name}" is not available for purchase right now.`);
    }
    if (product.sellerId === buyerId) {
      throw ApiError.forbidden("You cannot purchase your own product.");
    }
    ordered.push(product);
  }

  const ownedIds = await findOwnedProductIds(
    buyerId,
    ordered.map((product) => product._id),
  );
  if (ownedIds.length > 0) {
    const ownedNames = ordered
      .filter((product) => ownedIds.some((id) => id.equals(product._id)))
      .map((product) => `"${product.name}"`);
    throw ApiError.conflict(
      `You already own ${ownedNames.join(", ")}. Remove it from your cart to continue.`,
    );
  }

  return buildOrderItems(ordered);
}

export type OrderQuote = {
  items: BuyerOrderItem[];
  subtotal: number;
  discount: number;
  total: number;
  currency: typeof ORDER_CURRENCY;
};

/** Server-validated order summary for the checkout page (no order created). */
export async function quoteOrder(buyerId: string, productIds: string[]): Promise<OrderQuote> {
  const pricing = await resolvePricing(buyerId, productIds);
  return {
    items: pricing.items.map(toBuyerOrderItem),
    subtotal: pricing.subtotal,
    discount: pricing.discount,
    total: pricing.total,
    currency: pricing.currency,
  };
}

export async function getBuyerOrders(
  buyerId: string,
  query: MyOrdersQuery,
): Promise<{ orders: BuyerOrder[]; total: number }> {
  const orders = await ordersCollection();
  const filter: Record<string, unknown> = { buyerId };
  if (query.status) filter.orderStatus = query.status;

  const [docs, total] = await Promise.all([
    orders
      .find(filter)
      .sort({ createdAt: -1 })
      .skip((query.page - 1) * query.limit)
      .limit(query.limit)
      .toArray(),
    orders.countDocuments(filter),
  ]);

  return { orders: docs.map(toBuyerOrder), total };
}

async function findBuyerOrderOrThrow(buyerId: string, orderId: string): Promise<Order> {
  const orders = await ordersCollection();
  const order = await orders.findOne({ orderId });
  if (!order) {
    throw ApiError.notFound("Order not found");
  }
  if (order.buyerId !== buyerId) {
    throw ApiError.forbidden("You can only access your own orders.");
  }
  return order;
}

export async function getBuyerOrder(buyerId: string, orderId: string): Promise<BuyerOrder> {
  const order = await findBuyerOrderOrThrow(buyerId, orderId);
  return toBuyerOrder(order);
}

/** Mongo-backed idempotent payment store used by both webhooks and confirmation. */
export function getOrderPaymentStore(): OrderPaymentStore {
  return {
    async findOrderByOrderId(orderId) {
      const orders = await ordersCollection();
      return orders.findOne({ orderId });
    },
    async claimPaid(orderId, update) {
      const orders = await ordersCollection();
      return orders.findOneAndUpdate(
        { orderId, orderStatus: { $ne: "paid" } },
        {
          $set: {
            orderStatus: "paid",
            paidAt: update.now,
            updatedAt: update.now,
            "payment.status": "paid",
            "payment.validatedAt": update.now,
            "payment.validationDetails": update.validationDetails,
            "payment.stripePaymentIntentId": update.paymentIntentId,
            "payment.failureReason": null,
            "payment.gatewayPageUrl": null,
          },
        },
        { returnDocument: "after" },
      );
    },
    async incrementProductSales(productIds, _now) {
      if (productIds.length === 0) return;
      const products = await productsCollection();
      await products.bulkWrite(
        productIds.map((productId) => ({
          updateOne: {
            filter: { _id: productId },
            update: { $inc: { totalSales: 1 } },
          },
        })),
      );
    },
  };
}

/** Create a pending order from database prices and a hosted Stripe Checkout Session. */
export async function createOrderCheckout(
  buyer: OrderBuyer,
  productIds: string[],
): Promise<{ order: BuyerOrder; checkoutUrl: string }> {
  if (!isStripeConfigured()) {
    throw new ApiError(
      503,
      "Stripe payments are not configured yet. Add STRIPE_SECRET_KEY to the server environment.",
    );
  }

  const pricing = await resolvePricing(buyer.id, productIds);
  const now = new Date();
  const orders = await ordersCollection();

  let orderDoc: Order | null = null;
  for (let attempt = 0; attempt < 3 && !orderDoc; attempt += 1) {
    const candidate: Order = {
      _id: new ObjectId(),
      orderId: generateOrderId(now),
      buyerId: buyer.id,
      items: pricing.items,
      subtotal: pricing.subtotal,
      discount: pricing.discount,
      total: pricing.total,
      currency: ORDER_CURRENCY,
      payment: {
        gateway: PAYMENT_GATEWAY,
        transactionId: generateTransactionId(),
        status: "pending",
        amount: pricing.total,
        currency: ORDER_CURRENCY,
        stripeSessionId: null,
        stripePaymentIntentId: null,
        gatewayPageUrl: null,
        validatedAt: null,
        validationDetails: null,
        failureReason: null,
      },
      orderStatus: "pending",
      paidAt: null,
      createdAt: now,
      updatedAt: now,
    };

    try {
      await orders.insertOne(candidate);
      orderDoc = candidate;
    } catch (error) {
      const code = (error as { code?: number } | undefined)?.code;
      if (code !== 11000 || attempt === 2) throw error;
    }
  }

  if (!orderDoc) {
    throw new ApiError(500, "Could not create the order. Please try again.");
  }

  const orderId = orderDoc.orderId;
  const transactionId = orderDoc.payment.transactionId;
  const clientBase = env.CLIENT_URL.replace(/\/+$/, "");
  const successUrl = `${clientBase}/payment/success?orderId=${encodeURIComponent(orderId)}&session_id={CHECKOUT_SESSION_ID}`;
  const cancelUrl = `${clientBase}/payment/cancelled?orderId=${encodeURIComponent(orderId)}&session_id={CHECKOUT_SESSION_ID}`;

  try {
    const stripe = getStripe();
    const session = await stripe.checkout.sessions.create(
      {
        mode: "payment",
        line_items: pricing.items.map((item) => ({
          quantity: 1,
          price_data: {
            currency: ORDER_CURRENCY,
            unit_amount: item.finalAmount,
            product_data: { name: item.name.slice(0, 250) },
          },
        })),
        success_url: successUrl,
        cancel_url: cancelUrl,
        client_reference_id: orderId,
        ...(buyer.email ? { customer_email: buyer.email } : {}),
        metadata: {
          orderId,
          transactionId,
          buyerId: buyer.id,
        },
      },
      { idempotencyKey: `checkout-${orderId}` },
    );

    if (!session.url) {
      throw new Error("Stripe did not return a Checkout Session URL.");
    }

    const updated = await orders.findOneAndUpdate(
      { orderId },
      {
        $set: {
          "payment.stripeSessionId": session.id,
          "payment.gatewayPageUrl": session.url,
          updatedAt: new Date(),
        },
      },
      { returnDocument: "after" },
    );

    const saved =
      updated ??
      ({
        ...orderDoc,
        payment: {
          ...orderDoc.payment,
          stripeSessionId: session.id,
          gatewayPageUrl: session.url,
        },
      } as Order);

    return { order: toBuyerOrder(saved), checkoutUrl: session.url };
  } catch (error) {
    const failureReason =
      error instanceof Error && error.message
        ? error.message.slice(0, 300)
        : "Stripe Checkout Session could not be created.";

    await orders
      .updateOne(
        { orderId },
        {
          $set: {
            orderStatus: "failed",
            "payment.status": "failed",
            "payment.failureReason": failureReason,
            updatedAt: new Date(),
          },
        },
      )
      .catch(() => undefined);

    console.error(
      `[orders] failed to start Stripe Checkout for ${orderId}:`,
      error instanceof Error ? error.message : error,
    );

    if (error instanceof ApiError) throw error;
    throw new ApiError(
      502,
      "Stripe Checkout could not be started. Please check the Stripe configuration and try again.",
    );
  }
}

async function markOrderCancelledOnce(
  orderId: string,
  reason: string,
  sessionId?: string | null,
): Promise<Order | null> {
  const orders = await ordersCollection();
  const filter: Record<string, unknown> = {
    orderId,
    orderStatus: "pending",
    "payment.status": "pending",
  };
  if (sessionId) filter["payment.stripeSessionId"] = sessionId;

  return orders.findOneAndUpdate(
    filter,
    {
      $set: {
        orderStatus: "cancelled",
        "payment.status": "cancelled",
        "payment.failureReason": reason,
        "payment.gatewayPageUrl": null,
        updatedAt: new Date(),
      },
    },
    { returnDocument: "after" },
  );
}

export async function markOrderPaymentFailedOnce(
  orderId: string,
  session: StripeSessionLike,
): Promise<Order | null> {
  const orders = await ordersCollection();
  const filter: Record<string, unknown> = {
    orderId,
    orderStatus: "pending",
    "payment.status": "pending",
  };
  if (session.id) filter["payment.stripeSessionId"] = session.id;

  return orders.findOneAndUpdate(
    filter,
    {
      $set: {
        orderStatus: "failed",
        "payment.status": "failed",
        "payment.validationDetails": buildValidationDetails(session),
        "payment.failureReason": "Stripe reported that the payment failed.",
        "payment.gatewayPageUrl": null,
        updatedAt: new Date(),
      },
    },
    { returnDocument: "after" },
  );
}

export async function cancelOrderFromExpiredSession(
  orderId: string,
  session: StripeSessionLike,
): Promise<Order | null> {
  return markOrderCancelledOnce(
    orderId,
    "The Stripe Checkout Session expired before payment was completed.",
    session.id ?? null,
  );
}

/**
 * Confirm a buyer order against Stripe (used by the success page when the
 * webhook is delayed). Repeated calls are idempotent.
 */
export async function confirmBuyerOrderPayment(
  buyerId: string,
  orderId: string,
): Promise<BuyerOrder> {
  const order = await findBuyerOrderOrThrow(buyerId, orderId);

  if (order.orderStatus === "paid") {
    return toBuyerOrder(order);
  }
  if (order.orderStatus !== "pending") {
    return toBuyerOrder(order);
  }
  if (!order.payment.stripeSessionId || !isStripeConfigured()) {
    return toBuyerOrder(order);
  }

  let session: StripeSessionLike;
  try {
    const raw = await getStripe().checkout.sessions.retrieve(order.payment.stripeSessionId);
    session = raw as unknown as StripeSessionLike;
  } catch (error) {
    console.error(
      `[payments] could not retrieve Stripe session for ${orderId}:`,
      error instanceof Error ? error.message : error,
    );
    throw new ApiError(502, "Could not verify the payment with Stripe. Please try again.");
  }

  if (session.payment_status === "paid") {
    const result = await confirmPaidOrder<Order>(getOrderPaymentStore(), orderId, session);
    return toBuyerOrder(result.order);
  }

  if (session.status === "expired") {
    const cancelled = await markOrderCancelledOnce(
      orderId,
      "The Stripe Checkout Session expired before payment was completed.",
      session.id ?? null,
    );
    return toBuyerOrder(cancelled ?? (await findBuyerOrderOrThrow(buyerId, orderId)));
  }

  return toBuyerOrder(order);
}

/** Cancel a pending order when the buyer abandons hosted Checkout. */
export async function cancelBuyerOrder(buyerId: string, orderId: string): Promise<BuyerOrder> {
  const order = await findBuyerOrderOrThrow(buyerId, orderId);

  if (order.orderStatus === "paid") {
    throw ApiError.conflict("Paid orders cannot be cancelled.");
  }
  if (order.orderStatus !== "pending") {
    return toBuyerOrder(order);
  }

  const sessionId = order.payment.stripeSessionId;
  if (sessionId && isStripeConfigured()) {
    try {
      const stripe = getStripe();
      const session = (await stripe.checkout.sessions.retrieve(
        sessionId,
      )) as unknown as StripeSessionLike;

      // If the buyer actually paid before returning, fulfill instead of cancelling.
      if (session.payment_status === "paid") {
        const result = await confirmPaidOrder<Order>(getOrderPaymentStore(), orderId, session);
        return toBuyerOrder(result.order);
      }

      if (session.status === "open") {
        await stripe.checkout.sessions.expire(sessionId);
      }
    } catch (error) {
      if (error instanceof ApiError) throw error;
      console.error(
        `[payments] could not expire Stripe session for ${orderId}:`,
        error instanceof Error ? error.message : error,
      );
    }
  }

  const cancelled = await markOrderCancelledOnce(orderId, "Checkout cancelled by buyer.");
  return toBuyerOrder(cancelled ?? (await findBuyerOrderOrThrow(buyerId, orderId)));
}

function downloadFileName(productName: string, fileType: string): string {
  const safe = productName
    .replace(/[^A-Za-z0-9._-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
  const base = safe || "pixelmart-download";
  return base.toLowerCase().endsWith(`.${fileType.toLowerCase()}`)
    ? base
    : `${base}.${fileType}`;
}

/**
 * Issue a short-lived signed download URL for a paid order item.
 * Ownership, paid state and membership are enforced before touching storage.
 */
export async function createOrderDownloadUrl(
  buyerId: string,
  orderId: string,
  productId: string,
): Promise<{ downloadUrl: string; expiresInSeconds: number; fileName: string }> {
  const orders = await ordersCollection();
  const order = await orders.findOne({ orderId });
  const productObjectId = toObjectId(productId, "product id");

  if (!order) {
    throw ApiError.notFound("Order not found");
  }

  assertDownloadAccess(order, buyerId, productObjectId);

  const products = await productsCollection();
  const product = await products.findOne(
    { _id: productObjectId },
    { projection: { name: 1, fileKey: 1, fileType: 1 } },
  );

  if (!product?.fileKey) {
    throw ApiError.notFound("The product file is no longer available.");
  }

  const fileName = downloadFileName(product.name, product.fileType);
  const { downloadUrl, expiresInSeconds } = await createProductFileDownloadUrl(
    product.fileKey,
    120,
    fileName,
  );

  await orders.updateOne(
    { _id: order._id, "items.productId": productObjectId },
    { $set: { "items.$.lastDownloadedAt": new Date() } },
  );

  return { downloadUrl, expiresInSeconds, fileName };
}

/** Used by payment webhook processing to look up orders that need marking. */
export async function findOrderByOrderId(orderId: string): Promise<Order | null> {
  const orders = await ordersCollection();
  return orders.findOne({ orderId });
}
