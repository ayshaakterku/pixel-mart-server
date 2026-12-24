import cookieParser from "cookie-parser";
import cors from "cors";
import express, { type RequestHandler } from "express";
import * as helmetModule from "helmet";
import { clientOrigin } from "./config/auth.js";
import { env } from "./config/env.js";
import { ensureIndexes } from "./config/indexes.js";
import { errorHandler } from "./middlewares/errorHandler.js";
import { notFoundHandler } from "./middlewares/notFound.js";
import { getAuthNodeHandler } from "./modules/auth/auth.js";
import {
  adminCategoriesRouter,
  categoriesRouter,
} from "./modules/categories/category.routes.js";
import { adminRouter } from "./modules/admin/admin.routes.js";
import { aiRouter } from "./modules/ai/ai.routes.js";
import { buyerRouter } from "./modules/buyer/buyer.routes.js";
import { sellerRouter } from "./modules/seller/seller.routes.js";
import { healthRouter } from "./modules/health/health.routes.js";
import { creatorsRouter } from "./modules/creators/creator.routes.js";
import { homeRouter } from "./modules/home/home.routes.js";
import { adminProductsRouter } from "./modules/products/adminProduct.routes.js";
import { publicProductsRouter } from "./modules/products/publicProduct.routes.js";
import { sellerProductsRouter } from "./modules/products/sellerProduct.routes.js";
import { ordersRouter } from "./modules/orders/order.routes.js";
import { stripeWebhook } from "./modules/payments/payment.controller.js";
import { paymentsRouter } from "./modules/payments/payment.routes.js";
import { reviewsRouter } from "./modules/reviews/review.routes.js";
import {
  adminSellerApplicationsRouter,
  sellerApplicationsRouter,
} from "./modules/sellerApplications/sellerApplication.routes.js";
import { uploadsRouter } from "./modules/uploads/uploads.routes.js";
import { usersRouter } from "./modules/users/user.routes.js";
import { wishlistRouter } from "./modules/wishlist/wishlist.routes.js";

type HelmetMiddleware = RequestHandler;
type HelmetFactory = (options?: {
  crossOriginResourcePolicy?: { policy?: string };
}) => HelmetMiddleware;

// Helmet ships ESM/CJS builds with different export shapes. Resolve the
// callable at runtime instead of relying on a default import, so Node ESM and
// Vercel's serverless bundler both get the middleware factory.
const helmetExport = helmetModule as unknown as
  | HelmetFactory
  | { default?: HelmetFactory };
const helmet: HelmetFactory =
  typeof helmetExport === "function"
    ? helmetExport
    : (helmetExport.default ?? (helmetExport as unknown as HelmetFactory));

export function createApp() {
  const app = express();

  // Behind Vercel / proxies so rate limiting and secure cookies work correctly.
  app.set("trust proxy", 1);
  app.disable("x-powered-by");

  app.use(helmet({ crossOriginResourcePolicy: { policy: "cross-origin" } }));

  // Exact client origin with credentials (never wildcard). A trailing slash in
  // CLIENT_URL is stripped so a browser Origin header still matches exactly.
  app.use(
    cors({
      origin: clientOrigin,
      credentials: true,
      methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
      allowedHeaders: ["Content-Type", "Authorization"],
    }),
  );

  // Stripe webhooks require the raw request body for signature verification,
  // so this route must be mounted before express.json().
  app.post(
    "/api/payments/stripe/webhook",
    express.raw({ type: "application/json", limit: "1mb" }),
    stripeWebhook,
  );

  // Better Auth must be mounted before express.json(): it needs the raw body.
  // Express 5 wildcard syntax: /api/auth/*splat
  app.all("/api/auth/*splat", async (req, res, next) => {
    try {
      const handler = await getAuthNodeHandler();
      await handler(req, res);
    } catch (error) {
      next(error);
    }
  });

  app.use(express.json({ limit: "6mb" }));
  app.use(express.urlencoded({ extended: true, limit: "1mb" }));
  app.use(cookieParser());

  app.get("/", (_req, res) => {
    res.json({
      success: true,
      message: "PixelMart API is running",
      data: { docs: "/api/health" },
    });
  });

  app.use("/api/health", healthRouter);
  app.use("/api/users", usersRouter);
  app.use("/api/uploads", uploadsRouter);
  app.use("/api/categories", categoriesRouter);
  app.use("/api/admin/categories", adminCategoriesRouter);
  app.use("/api/seller-applications", sellerApplicationsRouter);
  app.use("/api/admin/seller-applications", adminSellerApplicationsRouter);
  app.use("/api/home", homeRouter);
  app.use("/api/ai", aiRouter);
  app.use("/api/creators", creatorsRouter);
  app.use("/api/products", publicProductsRouter);
  app.use("/api/wishlist", wishlistRouter);
  app.use("/api/seller/products", sellerProductsRouter);
  app.use("/api/admin/products", adminProductsRouter);
  app.use("/api/orders", ordersRouter);
  app.use("/api/payments", paymentsRouter);
  app.use("/api/reviews", reviewsRouter);

  // Role-scoped dashboard APIs (buyer, seller, admin). Mounted after the
  // existing role routers so more specific prefixes keep their own guards.
  app.use("/api/buyer", buyerRouter);
  app.use("/api/seller", sellerRouter);
  app.use("/api/admin", adminRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}

export const app = createApp();

// Vercel's Express integration loads this module as the function entry point
// (the default export below). Warm the indexes in the background once per
// cold start when MongoDB is configured; local bootstrap also calls this and
// shares the same cached promise.
if (env.MONGODB_URI) {
  ensureIndexes().catch((error) => {
    console.error("[indexes] failed to ensure indexes:", error);
  });
}

export default app;

