import type { Request, Response } from "express";
import { buildPaginationMeta, sendSuccess } from "../../lib/apiResponse.js";
import { toObjectId } from "../../lib/objectId.js";
import {
  approveAdminProduct,
  archiveAdminProduct,
  deleteAdminProduct,
  getAdminProductById,
  listAdminProducts,
  rejectAdminProduct,
  restoreAdminProduct,
} from "./adminProduct.service.js";
import type { AdminProductsQuery, RejectProductInput } from "./product.validation.js";

type Validated = {
  body?: unknown;
  query?: unknown;
  params?: unknown;
};

function getValidated(res: Response): Validated {
  return (res.locals.validated ?? {}) as Validated;
}

export async function getAdminProducts(_req: Request, res: Response) {
  const query = getValidated(res).query as AdminProductsQuery;
  const { items, total } = await listAdminProducts(query);
  sendSuccess(res, items, {
    meta: buildPaginationMeta(total, query.page, query.limit),
  });
}

export async function getAdminProduct(_req: Request, res: Response) {
  const { params } = getValidated(res) as { params: { id: string } };
  const product = await getAdminProductById(toObjectId(params.id, "product id"));
  sendSuccess(res, { product });
}

export async function approveProduct(req: Request, res: Response) {
  const { params } = getValidated(res) as { params: { id: string } };
  const product = await approveAdminProduct(
    toObjectId(params.id, "product id"),
    req.user!.id,
  );
  sendSuccess(res, { product }, { message: "Product approved and published" });
}

export async function rejectProduct(req: Request, res: Response) {
  const { params, body } = getValidated(res) as {
    params: { id: string };
    body: RejectProductInput;
  };
  const product = await rejectAdminProduct(
    toObjectId(params.id, "product id"),
    req.user!.id,
    body.reason,
  );
  sendSuccess(res, { product }, { message: "Product rejected" });
}

export async function archiveProduct(req: Request, res: Response) {
  const { params } = getValidated(res) as { params: { id: string } };
  const product = await archiveAdminProduct(
    toObjectId(params.id, "product id"),
    req.user!.id,
  );
  sendSuccess(res, { product }, { message: "Product archived" });
}

export async function restoreProduct(req: Request, res: Response) {
  const { params } = getValidated(res) as { params: { id: string } };
  const product = await restoreAdminProduct(
    toObjectId(params.id, "product id"),
    req.user!.id,
  );
  sendSuccess(res, { product }, { message: "Product unarchived" });
}

export async function removeProduct(req: Request, res: Response) {
  const { params } = getValidated(res) as { params: { id: string } };
  const deleted = await deleteAdminProduct(toObjectId(params.id, "product id"));
  sendSuccess(res, deleted, { message: "Product deleted" });
}
