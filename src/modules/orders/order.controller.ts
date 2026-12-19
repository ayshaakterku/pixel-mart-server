import type { Request, Response } from "express";
import { buildPaginationMeta, sendSuccess } from "../../lib/apiResponse.js";
import {
  cancelBuyerOrder,
  createOrderCheckout,
  createOrderDownloadUrl,
  getBuyerOrder,
  getBuyerOrders,
  quoteOrder,
} from "./order.service.js";
import type {
  CheckoutOrderInput,
  MyOrdersQuery,
} from "./order.validation.js";

type Validated = {
  body?: unknown;
  query?: unknown;
  params?: unknown;
};

function getValidated(res: Response): Validated {
  return (res.locals.validated ?? {}) as Validated;
}

export async function postOrderQuote(req: Request, res: Response) {
  const input = getValidated(res).body as CheckoutOrderInput;
  const quote = await quoteOrder(req.user!.id, input.productIds);
  sendSuccess(res, { quote });
}

export async function postOrderCheckout(req: Request, res: Response) {
  const input = getValidated(res).body as CheckoutOrderInput;
  const result = await createOrderCheckout(
    { id: req.user!.id, email: req.user!.profile.email },
    input.productIds,
  );
  sendSuccess(res, result, {
    status: 201,
    message: "Stripe Checkout session created",
  });
}

export async function getMyOrders(req: Request, res: Response) {
  const query = getValidated(res).query as MyOrdersQuery;
  const { orders, total } = await getBuyerOrders(req.user!.id, query);
  sendSuccess(res, orders, {
    meta: buildPaginationMeta(total, query.page, query.limit),
  });
}

export async function getMyOrder(req: Request, res: Response) {
  const { params } = getValidated(res) as { params: { orderId: string } };
  const order = await getBuyerOrder(req.user!.id, params.orderId);
  sendSuccess(res, { order });
}

export async function postOrderCancel(req: Request, res: Response) {
  const { params } = getValidated(res) as { params: { orderId: string } };
  const order = await cancelBuyerOrder(req.user!.id, params.orderId);
  sendSuccess(res, { order }, { message: "Checkout cancelled" });
}

export async function postOrderDownloadUrl(req: Request, res: Response) {
  const { params } = getValidated(res) as {
    params: { orderId: string; productId: string };
  };
  const download = await createOrderDownloadUrl(
    req.user!.id,
    params.orderId,
    params.productId,
  );
  sendSuccess(res, {
    ...download,
    orderId: params.orderId,
    productId: params.productId,
  });
}
