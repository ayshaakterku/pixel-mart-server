import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ObjectId } from "mongodb";
import { ApiError } from "../lib/apiError.js";
import type { Product } from "../modules/products/product.types.js";
import { assertDownloadAccess } from "../modules/orders/order.access.js";
import {
  buildOrderItems,
  confirmPaidOrder,
  verifyStripeSessionForOrder,
  type OrderDocLike,
  type OrderPaymentStore,
  type StripeSessionLike,
} from "../modules/orders/order.payments.js";
import { checkoutOrderSchema } from "../modules/orders/order.validation.js";
import type { OrderItem } from "../modules/orders/order.types.js";
import { buildClientPaymentResultPath } from "../modules/payments/payment.service.js";

const BUYER_ID = "buyer-1";
const ORDER_ID = "PM-20260101-ABCDEF0123";
const TRANSACTION_ID = "TXN-0123456789ABCDEF0123456789";

function makeProduct(overrides: Partial<Product> & { _id: ObjectId }): Product {
  const now = new Date("2026-01-01T00:00:00.000Z");
  return {
    name: "Test Product",
    slug: "test-product",
    shortDescription: "Short description for testing",
    description: "A longer description used only for order pricing tests.",
    categoryId: new ObjectId(),
    sellerId: "seller-1",
    thumbnail: "https://example.com/thumb.png",
    previews: ["https://example.com/preview.png"],
    price: 4900,
    discountPrice: null,
    tags: ["test"],
    fileType: "zip",
    fileSize: 1024,
    fileKey: "products/seller-1/file.zip",
    status: "approved",
    archivedFromStatus: null,
    rejectionReason: null,
    reviewedBy: null,
    reviewedAt: null,
    totalSales: 0,
    ratingAvg: 0,
    ratingCount: 0,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

function makeItems(): OrderItem[] {
  const products = [
    makeProduct({ _id: new ObjectId(), name: "Template Pack", price: 4900, discountPrice: 3900 }),
    makeProduct({ _id: new ObjectId(), name: "UI Kit", price: 2000, discountPrice: null }),
  ];
  return buildOrderItems(products).items;
}

function makePendingOrder(): OrderDocLike {
  const items = makeItems();
  const subtotal = items.reduce((sum, item) => sum + item.subtotal, 0);
  const discount = items.reduce((sum, item) => sum + item.discount, 0);
  const total = items.reduce((sum, item) => sum + item.finalAmount, 0);
  return {
    orderId: ORDER_ID,
    buyerId: BUYER_ID,
    items,
    subtotal,
    discount,
    total,
    currency: "usd",
    orderStatus: "pending",
    paidAt: null,
    updatedAt: new Date("2026-01-01T00:00:00.000Z"),
    payment: {
      transactionId: TRANSACTION_ID,
      status: "pending",
      amount: total,
      currency: "usd",
      stripeSessionId: "cs_test_123",
      stripePaymentIntentId: null,
      gatewayPageUrl: "https://checkout.stripe.com/c/pay/cs_test_123",
      validatedAt: null,
      validationDetails: null,
      failureReason: null,
    },
  };
}

function validSessionFor(order: OrderDocLike): StripeSessionLike {
  return {
    id: "cs_test_123",
    mode: "payment",
    status: "complete",
    payment_status: "paid",
    amount_total: order.total,
    currency: "usd",
    client_reference_id: order.orderId,
    payment_intent: "pi_test_123",
    metadata: {
      orderId: order.orderId,
      transactionId: order.payment.transactionId,
      buyerId: order.buyerId,
    },
  };
}

function copyOrder(order: OrderDocLike): OrderDocLike {
  return {
    ...order,
    items: order.items.map((item) => ({ ...item })),
    payment: { ...order.payment },
  };
}

function createFakeStore(initial: OrderDocLike) {
  let order = copyOrder(initial);
  let salesIncrementEvents = 0;
  let salesIncrementQuantity = 0;
  const incrementCalls: string[][] = [];

  const store: OrderPaymentStore = {
    async findOrderByOrderId(orderId) {
      return order && order.orderId === orderId ? copyOrder(order) : null;
    },
    async claimPaid(orderId, update) {
      if (!order || order.orderId !== orderId || order.orderStatus === "paid") {
        return null;
      }
      order = {
        ...order,
        orderStatus: "paid",
        paidAt: update.now,
        updatedAt: update.now,
        payment: {
          ...order.payment,
          status: "paid",
          validatedAt: update.now,
          validationDetails: update.validationDetails,
          stripePaymentIntentId: update.paymentIntentId,
          failureReason: null,
          gatewayPageUrl: null,
        },
      };
      return copyOrder(order);
    },
    async incrementProductSales(productIds) {
      salesIncrementEvents += 1;
      salesIncrementQuantity += productIds.length;
      incrementCalls.push(productIds.map((id) => id.toHexString()));
    },
  };

  return {
    store,
    getOrder: () => order,
    getSalesIncrementEvents: () => salesIncrementEvents,
    getSalesIncrementQuantity: () => salesIncrementQuantity,
    getIncrementCalls: () => incrementCalls,
  };
}

describe("Stripe return redirect paths", () => {
  it("builds safe success/failed client paths with encoded order ids", () => {
    assert.equal(
      buildClientPaymentResultPath("success", ORDER_ID),
      `/payment/success?orderId=${encodeURIComponent(ORDER_ID)}`,
    );
    assert.equal(buildClientPaymentResultPath("failed", ORDER_ID), `/payment/failed?orderId=${encodeURIComponent(ORDER_ID)}`);
    assert.equal(buildClientPaymentResultPath("failed"), "/payment/failed");
    assert.equal(
      buildClientPaymentResultPath("success", "PM-20260101-ABC&next=//evil.example"),
      "/payment/success?orderId=PM-20260101-ABC%26next%3D%2F%2Fevil.example",
    );
  });
});

describe("checkout payload validation", () => {
  it("accepts only productIds and rejects tampered price/total fields", () => {
    const productId = new ObjectId().toHexString();

    assert.equal(checkoutOrderSchema.safeParse({ productIds: [productId] }).success, true);

    for (const tampered of [
      { productIds: [productId], total: 1 },
      { productIds: [productId], price: 50 },
      { productIds: [productId], items: [{ productId, price: 1 }] },
      { productIds: [] },
    ]) {
      assert.equal(checkoutOrderSchema.safeParse(tampered).success, false);
    }
  });

  it("deduplicates repeated product ids", () => {
    const productId = new ObjectId().toHexString();
    const parsed = checkoutOrderSchema.parse({ productIds: [productId, productId] });
    assert.deepEqual(parsed.productIds, [productId]);
  });
});

describe("server-side order pricing", () => {
  it("computes subtotal, discount and total from database prices in integer cents", () => {
    const pricing = buildOrderItems([
      makeProduct({ _id: new ObjectId(), price: 4900, discountPrice: 3900 }),
      makeProduct({ _id: new ObjectId(), price: 2000, discountPrice: null }),
    ]);

    assert.equal(pricing.items.length, 2);
    assert.equal(pricing.subtotal, 6900);
    assert.equal(pricing.discount, 1000);
    assert.equal(pricing.total, 5900);
    assert.equal(pricing.items[0]?.finalAmount, 3900);
    assert.equal(pricing.items[1]?.finalAmount, 2000);
    assert.equal(pricing.items[0]?.quantity, 1);
    assert.equal(pricing.currency, "usd");
  });

  it("rejects invalid stored pricing instead of trusting it", () => {
    assert.throws(
      () =>
        buildOrderItems([
          makeProduct({ _id: new ObjectId(), price: 1000, discountPrice: 1200 }),
        ]),
      (error: unknown) => error instanceof ApiError && error.statusCode === 409,
    );
  });
});

describe("Stripe session verification", () => {
  it("accepts a session that matches order metadata, amount and currency", () => {
    const order = makePendingOrder();
    assert.doesNotThrow(() => verifyStripeSessionForOrder(order, validSessionFor(order)));
  });

  it("rejects a tampered amount", () => {
    const order = makePendingOrder();
    const session = { ...validSessionFor(order), amount_total: 100 };
    assert.throws(
      () => verifyStripeSessionForOrder(order, session),
      (error: unknown) =>
        error instanceof ApiError &&
        error.statusCode === 400 &&
        /amount/i.test(error.message),
    );
  });

  it("rejects tampered currency, metadata, reference and unpaid sessions", () => {
    const order = makePendingOrder();
    const base = validSessionFor(order);

    for (const tampered of [
      { ...base, currency: "eur" },
      { ...base, payment_status: "unpaid" },
      { ...base, client_reference_id: "PM-20260101-0000000000" },
      {
        ...base,
        metadata: {
          orderId: order.orderId,
          transactionId: order.payment.transactionId,
          buyerId: "other-buyer",
        },
      },
      {
        ...base,
        metadata: {
          orderId: "PM-20260101-0000000000",
          transactionId: order.payment.transactionId,
          buyerId: order.buyerId,
        },
      },
      { ...base, id: "cs_test_other" },
    ]) {
      assert.throws(
        () => verifyStripeSessionForOrder(order, tampered),
        (error: unknown) => error instanceof ApiError && error.statusCode === 400,
      );
    }
  });

  it("rejects an order whose stored totals no longer add up", () => {
    const order = makePendingOrder();
    order.total = 1;
    order.payment.amount = 1;
    assert.throws(
      () => verifyStripeSessionForOrder(order, validSessionFor(order)),
      (error: unknown) => error instanceof ApiError && error.statusCode === 409,
    );
  });
});

describe("repeated webhooks are idempotent", () => {
  it("marks paid and increments totalSales once across duplicate webhook deliveries", async () => {
    const order = makePendingOrder();
    const fake = createFakeStore(order);
    const session = validSessionFor(order);

    const first = await confirmPaidOrder(fake.store, order.orderId, session);
    assert.equal(first.alreadyPaid, false);
    assert.equal(first.order.orderStatus, "paid");
    assert.equal(first.order.payment.status, "paid");
    assert.equal(first.order.payment.validatedAt instanceof Date, true);
    assert.equal(fake.getSalesIncrementEvents(), 1);
    assert.equal(fake.getSalesIncrementQuantity(), 2);

    const second = await confirmPaidOrder(fake.store, order.orderId, session);
    const third = await confirmPaidOrder(fake.store, order.orderId, session);
    assert.equal(second.alreadyPaid, true);
    assert.equal(third.alreadyPaid, true);
    assert.equal(fake.getSalesIncrementEvents(), 1);
    assert.equal(fake.getSalesIncrementQuantity(), 2);
    assert.equal(fake.getIncrementCalls().length, 1);
  });

  it("does not mark paid or increment sales when the session is tampered", async () => {
    const order = makePendingOrder();
    const fake = createFakeStore(order);
    const session = { ...validSessionFor(order), amount_total: 50 };

    await assert.rejects(
      () => confirmPaidOrder(fake.store, order.orderId, session),
      (error: unknown) => error instanceof ApiError && error.statusCode === 400,
    );
    assert.equal(fake.getOrder().orderStatus, "pending");
    assert.equal(fake.getOrder().payment.status, "pending");
    assert.equal(fake.getSalesIncrementEvents(), 0);
  });

  it("returns alreadyPaid when another webhook wins the atomic claim", async () => {
    const order = makePendingOrder();
    const fake = createFakeStore(order);
    const session = validSessionFor(order);

    // Simulate a concurrent handler completing the claim right after our initial read.
    let reads = 0;
    const racingStore: OrderPaymentStore = {
      async findOrderByOrderId(orderId) {
        const current = await fake.store.findOrderByOrderId(orderId);
        reads += 1;
        if (reads === 1) {
          await fake.store.claimPaid(orderId, {
            now: new Date(),
            paymentIntentId: "pi_race",
            validationDetails: { sessionId: "cs_test_123" },
          });
        }
        return current;
      },
      claimPaid: (orderId, update) => fake.store.claimPaid(orderId, update),
      incrementProductSales: (ids, now) => fake.store.incrementProductSales(ids, now),
    };

    const result = await confirmPaidOrder(racingStore, order.orderId, session);
    assert.equal(result.alreadyPaid, true);
    assert.equal(result.order.orderStatus, "paid");
    assert.equal(fake.getSalesIncrementEvents(), 0);
  });
});

describe("downloads require a paid purchase", () => {
  const productId = new ObjectId();

  function paidOrder(overrides: Partial<OrderDocLike> = {}): OrderDocLike & { _id: ObjectId } {
    const order = makePendingOrder();
    return {
      ...order,
      _id: new ObjectId(),
      orderStatus: "paid",
      paidAt: new Date(),
      payment: { ...order.payment, status: "paid", validatedAt: new Date() },
      items: order.items.map((item, index) =>
        index === 0 ? { ...item, productId } : item,
      ),
      ...overrides,
    };
  }

  it("allows the owning buyer to download a paid item", () => {
    const order = paidOrder();
    const item = assertDownloadAccess(order, BUYER_ID, productId);
    assert.equal(item.productId.equals(productId), true);
  });

  it("blocks downloading without a paid order", () => {
    const pending = paidOrder({
      orderStatus: "pending",
      payment: { ...makePendingOrder().payment },
    });
    assert.throws(
      () => assertDownloadAccess(pending, BUYER_ID, productId),
      (error: unknown) => error instanceof ApiError && error.statusCode === 403,
    );

    const cancelled = paidOrder({
      orderStatus: "cancelled",
      payment: { ...makePendingOrder().payment, status: "cancelled" },
    });
    assert.throws(
      () => assertDownloadAccess(cancelled, BUYER_ID, productId),
      (error: unknown) => error instanceof ApiError && error.statusCode === 403,
    );
  });

  it("blocks another buyer and products outside the order", () => {
    const order = paidOrder();
    assert.throws(
      () => assertDownloadAccess(order, "buyer-2", productId),
      (error: unknown) => error instanceof ApiError && error.statusCode === 403,
    );
    assert.throws(
      () => assertDownloadAccess(order, BUYER_ID, new ObjectId()),
      (error: unknown) => error instanceof ApiError && error.statusCode === 404,
    );
    assert.throws(
      () => assertDownloadAccess(null, BUYER_ID, productId),
      (error: unknown) => error instanceof ApiError && error.statusCode === 404,
    );
  });
});
