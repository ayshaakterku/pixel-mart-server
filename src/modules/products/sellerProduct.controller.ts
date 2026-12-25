import type { Request, Response } from "express";
import { buildPaginationMeta, sendSuccess } from "../../lib/apiResponse.js";
import { toObjectId } from "../../lib/objectId.js";
import {
  archiveSellerProduct,
  createSellerProduct,
  deleteSellerProduct,
  getSellerProductById,
  listSellerProducts,
  restoreSellerProduct,
  updateSellerProduct,
} from "./sellerProduct.service.js";
import type {
  CreateProductInput,
  SellerProductsQuery,
  UpdateProductInput,
} from "./product.validation.js";

type Validated = {
  body?: unknown;
  query?: unknown;
  params?: unknown;
};

function getValidated(res: Response): Validated {
  return (res.locals.validated ?? {}) as Validated;
}

export async function getMyProducts(_req: Request, res: Response) {
  const sellerId = _req.user!.id;
  const query = getValidated(res).query as SellerProductsQuery;
  const { items, total } = await listSellerProducts(sellerId, query);
  sendSuccess(res, items, { meta: buildPaginationMeta(total, query.page, query.limit) });
}

export async function getMyProduct(_req: Request, res: Response) {
  const sellerId = _req.user!.id;
  const { params } = getValidated(res) as { params: { id: string } };
  const product = await getSellerProductById(sellerId, toObjectId(params.id, "product id"));
  sendSuccess(res, { product });
}

export async function postMyProduct(req: Request, res: Response) {
  const sellerId = req.user!.id;
  const input = getValidated(res).body as CreateProductInput;
  const product = await createSellerProduct(sellerId, input);
  sendSuccess(
    res,
    { product },
    { status: 201, message: "Product submitted for admin review" },
  );
}

export async function patchMyProduct(req: Request, res: Response) {
  const sellerId = req.user!.id;
  const { params, body } = getValidated(res) as {
    params: { id: string };
    body: UpdateProductInput;
  };
  const { product, resubmitted } = await updateSellerProduct(
    sellerId,
    toObjectId(params.id, "product id"),
    body,
  );
  sendSuccess(
    res,
    { product, resubmitted },
    {
      message: resubmitted
        ? "Product updated and resubmitted for admin review"
        : "Product updated",
    },
  );
}

export async function archiveMyProduct(req: Request, res: Response) {
  const sellerId = req.user!.id;
  const { params } = getValidated(res) as { params: { id: string } };
  const product = await archiveSellerProduct(sellerId, toObjectId(params.id, "product id"));
  sendSuccess(res, { product }, { message: "Product archived" });
}

export async function restoreMyProduct(req: Request, res: Response) {
  const sellerId = req.user!.id;
  const { params } = getValidated(res) as { params: { id: string } };
  const product = await restoreSellerProduct(sellerId, toObjectId(params.id, "product id"));
  sendSuccess(res, { product }, { message: "Product unarchived" });
}

export async function deleteMyProduct(req: Request, res: Response) {
  const sellerId = req.user!.id;
  const { params } = getValidated(res) as { params: { id: string } };
  const deleted = await deleteSellerProduct(sellerId, toObjectId(params.id, "product id"));
  sendSuccess(res, deleted, { message: "Product deleted" });
}
