import type { Request, Response } from "express";
import { buildPaginationMeta, sendSuccess } from "../../lib/apiResponse.js";
import { listPublicProductReviews } from "./review.service.js";
import type { PublicReviewsQuery } from "./review.validation.js";

type Validated = {
  params?: unknown;
  query?: unknown;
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
