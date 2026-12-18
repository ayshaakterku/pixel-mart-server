import type { Request, Response } from "express";
import { buildPaginationMeta, sendSuccess } from "../../lib/apiResponse.js";
import { toObjectId } from "../../lib/objectId.js";
import {
  approveSellerApplication,
  createSellerApplication,
  getLatestApplicationForUser,
  listApplicationsForAdmin,
  rejectSellerApplication,
} from "./sellerApplication.service.js";
import type {
  CreateSellerApplicationInput,
  ListSellerApplicationsQuery,
  RejectSellerApplicationInput,
} from "./sellerApplication.validation.js";

type Validated = {
  body?: unknown;
  query?: unknown;
  params?: unknown;
};

function getValidated(res: Response): Validated {
  return (res.locals.validated ?? {}) as Validated;
}

export async function submitMyApplication(req: Request, res: Response) {
  const input = getValidated(res).body as CreateSellerApplicationInput;
  const application = await createSellerApplication(req.user!.id, input);
  sendSuccess(
    res,
    { application },
    { status: 201, message: "Seller application submitted for review" },
  );
}

export async function getMyApplication(req: Request, res: Response) {
  const application = await getLatestApplicationForUser(req.user!.id);
  sendSuccess(res, { application });
}

export async function getAdminApplications(_req: Request, res: Response) {
  const query = getValidated(res).query as ListSellerApplicationsQuery;
  const { items, total } = await listApplicationsForAdmin(query);
  sendSuccess(res, items, {
    meta: buildPaginationMeta(total, query.page, query.limit),
  });
}

export async function approveApplication(req: Request, res: Response) {
  const { params } = getValidated(res) as { params: { id: string } };
  const application = await approveSellerApplication(
    toObjectId(params.id, "application id"),
    req.user!.id,
  );
  sendSuccess(res, { application }, { message: "Seller application approved" });
}

export async function rejectApplication(req: Request, res: Response) {
  const { params, body } = getValidated(res) as {
    params: { id: string };
    body: RejectSellerApplicationInput;
  };
  const application = await rejectSellerApplication(
    toObjectId(params.id, "application id"),
    req.user!.id,
    body.reason,
  );
  sendSuccess(res, { application }, { message: "Seller application rejected" });
}
