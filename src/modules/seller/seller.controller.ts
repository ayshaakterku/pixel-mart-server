import type { Request, Response } from "express";
import { buildPaginationMeta, sendSuccess } from "../../lib/apiResponse.js";
import {
  getSellerDashboard,
  getSellerEarnings,
  listSellerReviews,
  listSellerSales,
} from "./seller.service.js";
import type { SellerReviewsQuery, SellerSalesQuery } from "./seller.validation.js";

type Validated = {
  query?: unknown;
};

function getQuery<T>(res: Response): T {
  return ((res.locals.validated ?? {}) as Validated).query as T;
}

/** GET /api/seller/dashboard — live overview from aggregation pipelines. */
export async function getSellerDashboardOverview(req: Request, res: Response) {
  const dashboard = await getSellerDashboard(req.user!.id);
  sendSuccess(res, dashboard);
}

/** GET /api/seller/sales — paid line items for this seller only. */
export async function getSellerSales(req: Request, res: Response) {
  const query = getQuery<SellerSalesQuery>(res);
  const { items, total, summary } = await listSellerSales(req.user!.id, query);
  sendSuccess(res, { items, summary }, {
    meta: buildPaginationMeta(total, query.page, query.limit),
  });
}

/** GET /api/seller/earnings — gross, 10% commission, 90% net and history. */
export async function getSellerEarningsOverview(req: Request, res: Response) {
  const earnings = await getSellerEarnings(req.user!.id);
  sendSuccess(res, earnings);
}

/** GET /api/seller/reviews — read-only reviews for own products. */
export async function getSellerReviews(req: Request, res: Response) {
  const query = getQuery<SellerReviewsQuery>(res);
  const { items, total, summary, products } = await listSellerReviews(req.user!.id, query);
  sendSuccess(res, { items, summary, products }, {
    meta: buildPaginationMeta(total, query.page, query.limit),
  });
}
