import type { Request, Response } from "express";
import { buildPaginationMeta, sendSuccess } from "../../lib/apiResponse.js";
import {
  blockAdminUser,
  changeAdminUserRole,
  getAdminDashboard,
  getAdminOrder,
  getAdminUser,
  listAdminOrders,
  listAdminPayments,
  listAdminReviews,
  listAdminUsers,
  removeAdminReview,
  unblockAdminUser,
} from "./admin.service.js";
import type {
  AdminOrdersQuery,
  AdminPaymentsQuery,
  AdminReviewsQuery,
  AdminUsersQuery,
  ChangeUserRoleInput,
  ModerateReviewInput,
} from "./admin.validation.js";

type Validated = {
  params?: unknown;
  query?: unknown;
  body?: unknown;
};

function getValidated(res: Response): Validated {
  return (res.locals.validated ?? {}) as Validated;
}

export async function getAdminDashboardOverview(_req: Request, res: Response) {
  const dashboard = await getAdminDashboard();
  sendSuccess(res, dashboard);
}

export async function getAdminUsers(req: Request, res: Response) {
  const query = getValidated(res).query as AdminUsersQuery;
  const { items, total } = await listAdminUsers(query);
  sendSuccess(res, items, {
    meta: buildPaginationMeta(total, query.page, query.limit),
  });
}

export async function getAdminUserDetail(_req: Request, res: Response) {
  const { params } = getValidated(res) as { params: { id: string } };
  const user = await getAdminUser(params.id);
  sendSuccess(res, { user });
}

export async function patchAdminUserRole(_req: Request, res: Response) {
  const { params, body } = getValidated(res) as {
    params: { id: string };
    body: ChangeUserRoleInput;
  };
  const user = await changeAdminUserRole(params.id, body.role);
  sendSuccess(res, { user }, { message: "User role updated" });
}

export async function blockAdminUserAccount(req: Request, res: Response) {
  const { params } = getValidated(res) as { params: { id: string } };
  const user = await blockAdminUser(params.id, req.user!.id);
  sendSuccess(res, { user }, { message: "User blocked" });
}

export async function unblockAdminUserAccount(req: Request, res: Response) {
  const { params } = getValidated(res) as { params: { id: string } };
  const user = await unblockAdminUser(params.id);
  sendSuccess(res, { user }, { message: "User unblocked" });
}

export async function getAdminOrders(req: Request, res: Response) {
  const query = getValidated(res).query as AdminOrdersQuery;
  const { items, total } = await listAdminOrders(query);
  sendSuccess(res, items, {
    meta: buildPaginationMeta(total, query.page, query.limit),
  });
}

export async function getAdminOrderDetail(_req: Request, res: Response) {
  const { params } = getValidated(res) as { params: { orderId: string } };
  const order = await getAdminOrder(params.orderId);
  sendSuccess(res, { order });
}

export async function getAdminPayments(req: Request, res: Response) {
  const query = getValidated(res).query as AdminPaymentsQuery;
  const { items, total } = await listAdminPayments(query);
  sendSuccess(res, items, {
    meta: buildPaginationMeta(total, query.page, query.limit),
  });
}

export async function getAdminReviews(req: Request, res: Response) {
  const query = getValidated(res).query as AdminReviewsQuery;
  const { items, total } = await listAdminReviews(query);
  sendSuccess(res, items, {
    meta: buildPaginationMeta(total, query.page, query.limit),
  });
}

export async function patchAdminReviewRemoval(req: Request, res: Response) {
  const { params, body } = getValidated(res) as {
    params: { id: string };
    body: ModerateReviewInput;
  };
  const result = await removeAdminReview(params.id, req.user!.id, body.reason);
  sendSuccess(res, result, { message: "Review removed" });
}
