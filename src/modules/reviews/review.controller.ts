import type { Request, Response } from "express";
import { buildPaginationMeta, sendSuccess } from "../../lib/apiResponse.js";
import {
  createProductReview,
  deleteProductReview,
  getReviewEligibility,
  listEligibleReviewProducts,
  listMyReviews,
  listPublicProductReviews,
  updateProductReview,
} from "./review.service.js";
import type {
  CreateReviewInput,
  MyReviewsQuery,
  PublicReviewsQuery,
  UpdateReviewInput,
} from "./review.validation.js";

type Validated = {
  params?: unknown;
  query?: unknown;
  body?: unknown;
};

function getValidated(res: Response): Validated {
  return (res.locals.validated ?? {}) as Validated;
}

export async function getProductReviews(_req: Request, res: Response) {
  const { params, query } = getValidated(res) as {
    params: { idOrSlug: string };
    query: PublicReviewsQuery;
  };
  const { items, total } = await listPublicProductReviews(
    params.idOrSlug,
    query.page,
    query.limit,
  );
  sendSuccess(res, items, {
    meta: buildPaginationMeta(total, query.page, query.limit),
  });
}

export async function getMyReviews(req: Request, res: Response) {
  const query = getValidated(res).query as MyReviewsQuery;
  const { items, total } = await listMyReviews(req.user!.id, query);
  sendSuccess(res, items, {
    meta: buildPaginationMeta(total, query.page, query.limit),
  });
}

export async function getEligibleReviews(req: Request, res: Response) {
  const items = await listEligibleReviewProducts(req.user!.id);
  sendSuccess(res, { items });
}

export async function getProductReviewEligibility(req: Request, res: Response) {
  const query = getValidated(res).query as { productId: string };
  const eligibility = await getReviewEligibility(req.user!.id, query.productId);
  sendSuccess(res, { eligibility });
}

export async function postReview(req: Request, res: Response) {
  const input = getValidated(res).body as CreateReviewInput;
  const review = await createProductReview(req.user!.id, input);
  sendSuccess(res, { review }, { status: 201, message: "Review published" });
}

export async function patchReview(req: Request, res: Response) {
  const { params, body } = getValidated(res) as {
    params: { id: string };
    body: UpdateReviewInput;
  };
  const review = await updateProductReview(req.user!.id, params.id, body);
  sendSuccess(res, { review }, { message: "Review updated" });
}

export async function deleteReview(req: Request, res: Response) {
  const { params } = getValidated(res) as { params: { id: string } };
  const result = await deleteProductReview(req.user!.id, params.id);
  sendSuccess(res, result, { message: "Review deleted" });
}
