import { getDb } from "./db.js";

let indexesPromise: Promise<void> | null = null;

/**
 * Create application indexes once per process. Safe to call repeatedly.
 * Collections: users, products, orders, reviews, sellerApplications, categories.
 */
export function ensureIndexes(): Promise<void> {
  if (!indexesPromise) {
    indexesPromise = createIndexes().catch((error) => {
      indexesPromise = null;
      throw error;
    });
  }
  return indexesPromise;
}

async function createIndexes(): Promise<void> {
  const db = await getDb();
  const products = db.collection("products");
  const categories = db.collection("categories");
  const reviews = db.collection("reviews");
  const sellerApplications = db.collection("sellerApplications");
  const orders = db.collection("orders");

  await Promise.all([
    // Users
    db.collection("users").createIndex({ email: 1 }, { unique: true }),
    db.collection("users").createIndex({ role: 1 }),
    db.collection("users").createIndex({ role: 1, status: 1 }),
    db.collection("users").createIndex({ status: 1 }),
    db.collection("users").createIndex({ createdAt: -1 }),

    // Reviews: verified listing per product, one review per buyer per product.
    reviews.createIndex({ productId: 1, isDeleted: 1, createdAt: -1 }),
    reviews.createIndex({ createdAt: -1 }),
    reviews.createIndex({ buyerId: 1, isDeleted: 1, createdAt: -1 }),
    reviews.createIndex({ isDeleted: 1, createdAt: -1 }),
    reviews.createIndex(
      { productId: 1, buyerId: 1 },
      { name: "one_review_per_buyer_product", unique: true },
    ),

    // Orders: buyer history, payment/status lookups and unique identifiers.
    orders.createIndex({ orderId: 1 }, { unique: true }),
    orders.createIndex({ "payment.transactionId": 1 }, { unique: true }),
    orders.createIndex({ "payment.stripeSessionId": 1 }),
    orders.createIndex({ buyerId: 1, createdAt: -1 }),
    orders.createIndex({ buyerId: 1, orderStatus: 1, createdAt: -1 }),
    orders.createIndex({ orderStatus: 1, createdAt: -1 }),
    orders.createIndex({ createdAt: -1 }),
    orders.createIndex({ paidAt: -1 }),
    orders.createIndex({ "items.productId": 1, buyerId: 1, orderStatus: 1 }),
    orders.createIndex({ "items.sellerId": 1, orderStatus: 1, paidAt: -1 }),

    // Categories
    categories.createIndex({ slug: 1 }, { unique: true }),
    categories.createIndex({ isActive: 1, name: 1 }),

    // Seller applications: at most one pending application per buyer.
    sellerApplications.createIndex({ userId: 1, createdAt: -1 }),
    sellerApplications.createIndex({ status: 1, createdAt: -1 }),
    sellerApplications.createIndex(
      { userId: 1 },
      {
        name: "one_pending_application_per_user",
        unique: true,
        partialFilterExpression: { status: "pending" },
      },
    ),

    // Products: storefront filters/sorting, seller lists and admin moderation.
    products.createIndex({ slug: 1 }, { unique: true }),
    products.createIndex({ status: 1, createdAt: -1 }),
    products.createIndex({ status: 1, categoryId: 1, createdAt: -1 }),
    products.createIndex({ status: 1, price: 1 }),
    products.createIndex({ status: 1, discountPrice: 1 }),
    products.createIndex({ status: 1, totalSales: -1 }),
    products.createIndex({ status: 1, ratingAvg: -1, ratingCount: -1 }),
    products.createIndex({ sellerId: 1, status: 1, createdAt: -1 }),
    products.createIndex({ status: 1, sellerId: 1 }),
    products.createIndex({ createdAt: -1 }),
    products.createIndex(
      { name: "text", shortDescription: "text", description: "text", tags: "text" },
      {
        name: "product_search_text",
        weights: { name: 8, tags: 5, shortDescription: 3, description: 1 },
        default_language: "english",
      },
    ),
  ]);
}
