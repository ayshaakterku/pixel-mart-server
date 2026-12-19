import { Router } from "express";
import { verifySeller, verifyToken } from "../../middlewares/verifyToken.js";
import { validate } from "../../middlewares/validate.js";
import {
  getSellerDashboardOverview,
  getSellerEarningsOverview,
  getSellerReviews,
  getSellerSales,
} from "./seller.controller.js";
import {
  sellerReviewsQuerySchema,
  sellerSalesQuerySchema,
} from "./seller.validation.js";

/** Seller-only dashboard data. Identity always comes from the verified token. */
export const sellerRouter = Router();
sellerRouter.use(verifyToken, verifySeller);

sellerRouter.get("/dashboard", getSellerDashboardOverview);
sellerRouter.get(
  "/sales",
  validate({ query: sellerSalesQuerySchema }),
  getSellerSales,
);
sellerRouter.get("/earnings", getSellerEarningsOverview);
sellerRouter.get(
  "/reviews",
  validate({ query: sellerReviewsQuerySchema }),
  getSellerReviews,
);
