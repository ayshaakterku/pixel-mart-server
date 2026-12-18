import type { Request, Response } from "express";
import { buildPaginationMeta, sendSuccess } from "../../lib/apiResponse.js";
import { getPublicProductByIdOrSlug, listPublicProducts } from "./publicProduct.service.js";
import type { PublicProductsQuery } from "./product.validation.js";

type Validated = {
  query?: unknown;
  params?: unknown;
};

function getValidated(res: Response): Validated {
  return (res.locals.validated ?? {}) as Validated;
}

export async function getProducts(_req: Request, res: Response) {
  const query = getValidated(res).query as PublicProductsQuery;
  const { items, total } = await listPublicProducts(query);
  sendSuccess(res, items, {
    meta: buildPaginationMeta(total, query.page, query.limit),
  });
}

export async function getProduct(_req: Request, res: Response) {
  const { params } = getValidated(res) as { params: { idOrSlug: string } };
  const product = await getPublicProductByIdOrSlug(params.idOrSlug);
  sendSuccess(res, { product });
}
