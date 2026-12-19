import type { Request, Response } from "express";
import { buildPaginationMeta, sendSuccess } from "../../lib/apiResponse.js";
import {
  getPublicProductByIdOrSlug,
  comparePublicProducts,
  listPublicProducts,
} from "./publicProduct.service.js";
import type {
  CompareProductsQuery,
  PublicProductsQuery,
} from "./product.validation.js";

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

export async function compareProducts(_req: Request, res: Response) {
  const { query } = getValidated(res) as { query: CompareProductsQuery };
  const data = await comparePublicProducts(query.ids);
  sendSuccess(res, data, {
    message:
      data.items.length === 0
        ? "No selected products are available to compare"
        : "Products ready to compare",
  });
}
